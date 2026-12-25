import type {Command} from '@oclif/core'
import type {EvaluatedAcl, OperationAccess, RoleChangePlan, RoleChangeResult} from '@sonisoft/now-sdk-ext-core'

import {Args, Errors} from '@oclif/core'
import {flushLogs, ImpersonationError, isAccessAnalyzerError, RoleGrantError, RoleGrants} from '@sonisoft/now-sdk-ext-core'

import {clean, RecordCommand} from './record-command.js'
import {cancelOnInterrupt} from './script-run.js'

export const userArg = Args.string({description: 'User name or sys_id of the user.', required: true})

/** Base of the `nex access` commands: core's reason becomes the error code. */
export abstract class AccessCommand<T extends typeof Command> extends RecordCommand<T> {
  /** Run something that acts as another user. Ctrl-C waits until that session has been ended; a second one does not. */
  protected asUser<R>(operation: () => Promise<R>): Promise<R> {
    return cancelOnInterrupt(line => this.note(line), async signal => {
      const result = await operation()
      if (signal.aborted) throw new Errors.CLIError('Interrupted. The impersonated session has been ended.', {exit: 130})
      return result
    }, 'ending the impersonated session first')
  }

  protected async catch(error: Error & {exitCode?: number}): Promise<void> {
    const code = isAccessAnalyzerError(error) ? error.reason : error instanceof RoleGrantError ? error.reason : error instanceof ImpersonationError ? error.code : undefined
    if (code === undefined) return super.catch(error)
    await flushLogs()
    return super.catch(new Errors.CLIError(error.message, {code, exit: 1}))
  }

  /** Show a role change, and make it with --yes. */
  protected async roleChange(action: 'grant' | 'revoke', role: string, flags: {group?: string[]; 'in-role'?: string[]; 'update-set'?: string; user?: string[]; yes: boolean}): Promise<RoleChangePlan | RoleChangeResult> {
    const kind = flags.user ? 'user' : flags.group ? 'group' : 'role'
    const grants = new RoleGrants(this.instance); const plan = await grants.plan({action, kind, recipients: (flags.user ?? flags.group ?? flags['in-role'])!, role})
    this.print(...planLines(plan))
    for (const warning of plan.warnings) this.note(`Note: ${clean(warning)}`)
    if (plan.changes.length === 0 || !flags.yes) {
      this.print(plan.changes.length === 0 ? 'There is nothing to change.' : `Nothing was changed. Add --yes to ${action}.`)
      return plan
    }

    const result = await grants.apply(plan, flags['update-set'] ? {updateSet: flags['update-set']} : {})
    this.print(`${action === 'grant' ? 'Granted to' : 'Revoked from'} ${result.changed.length} ${kind}(s); read back.`)
    for (const {name, reason, sysId} of result.failed) this.note(`FAILED for ${clean(name)} (${sysId}): ${clean(reason)}`)
    if (result.failed.length > 0) process.exitCode = 1
    return result
  }
}

const REASONS = {already_granted: 'has it already', inherited_only: 'has it only through a group or another role', not_granted: 'does not have it'} as const  

function planLines({action, changes, kind, reaches, role, skipped}: RoleChangePlan): string[] {
  return [
    `${action === 'grant' ? 'Grant' : 'Revoke'} ${clean(role.name)} (${role.sysId})`,
    ...changes.map(entry => `  ${action === 'grant' ? 'to' : 'from'} ${kind} ${clean(entry.name)} (${entry.sysId})`),
    ...skipped.map(entry => `  not ${kind} ${clean(entry.name)}: ${REASONS[entry.reason]}`),
    ...(kind === 'user' || changes.length === 0 ? [] : [`It reaches ${reaches ?? 'an unknown number of'} active user(s).`]),
  ]
}

const DECISIONS = {allowed: 'allowed', depends_on_record: 'depends on the record', not_evaluated: 'NOT EVALUATED', refused: 'REFUSED'} as const  
const needs = (acl: EvaluatedAcl): string => `${acl.sysId}  ${acl.roles.length > 0 ? `roles ${acl.roles.map(role => clean(role)).join(', ')}` : 'no roles'}; failed: ${acl.failedChecks.join(', ') || '-'}`

/** Each operation, and for a refusal which rules have to pass. */
export const operationLines = (operations: OperationAccess[]): string[] => operations.flatMap(({blocks, decision, operation}) => [
  `${operation}: ${DECISIONS[decision]}`,
  ...blocks.flatMap(block => [`  ${clean(block.path)}: ${block.reason === 'deny_unless' ? 'every one of these rules has to pass' : 'one of these rules has to pass'}`, ...block.acls.map(acl => `    ${needs(acl)}`)]),
])
