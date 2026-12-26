import type {Command} from '@oclif/core'
import type {RoleChangePlan, RoleChangeResult} from '@sonisoft/now-sdk-ext-core'

import {Args, Errors} from '@oclif/core'
import {flushLogs, ImpersonationError, isAccessAnalyzerError, RoleGrantError, RoleGrants} from '@sonisoft/now-sdk-ext-core'

import {analyzerHelp, planLines, rerun} from '../services/access-display.service.js'
import {usageError} from './exit-codes.js'
import {clean, RecordCommand, SYS_ID} from './record-command.js'
import {cancelOnInterrupt} from './script-run.js'

export const userArg = Args.string({description: 'User name or sys_id of the user.', required: true})

/** Base of the `nex access` commands: core's reason becomes the error code. */
export abstract class AccessCommand<T extends typeof Command> extends RecordCommand<T> {
  // oclif stops collecting inherited flags at a class with no static properties of its own.
  static enableJsonFlag = true

  /** Run something that acts as another user. Ctrl-C waits until that session has been ended; a second one does not. */
  protected asUser<R>(operation: () => Promise<R>): Promise<R> {
    return cancelOnInterrupt(line => this.note(line), async signal => {
      let result: R
      try {
        result = await operation()
      } catch (error) {
        if (signal.aborted) throw new Errors.CLIError('Interrupted. Check the session and any requested save before retrying.', {exit: 130})
        throw error
      }

      if (signal.aborted) throw new Errors.CLIError('Interrupted. The impersonated session has been ended.', {exit: 130})
      return result
    }, 'ending the impersonated session first')
  }

  protected async catch(error: Error & {exitCode?: number}): Promise<void> {
    const code = isAccessAnalyzerError(error) ? error.reason : error instanceof RoleGrantError ? error.reason : error instanceof ImpersonationError ? error.code : undefined
    if (code === undefined) return super.catch(error)
    if (code === 'analyzer_unavailable') {
      const url = (this.instance.credential as undefined | {instanceUrl?: string})?.instanceUrl
      for (const line of analyzerHelp(url, {...this.args, ...this.flags})) this.note(line)
    }

    await flushLogs()
    return super.catch(new Errors.CLIError(error.message, {code, exit: 1}))
  }

  /** Show a role change, and make it with --yes. */
  protected async roleChange(action: 'grant' | 'revoke', role: string, flags: {'expect-count'?: number; group?: string[]; 'in-role'?: string[]; 'update-set'?: string; user?: string[]; yes: boolean}): Promise<RoleChangePlan | RoleChangeResult> {
    // oclif can miss conflicts when the flag declaring exactlyOne is absent.
    const targets = {group: flags.group, role: flags['in-role'], user: flags.user}
    const kinds = (['group', 'role', 'user'] as const).filter(kind => targets[kind] !== undefined)
    if (kinds.length !== 1) {
      throw usageError('Specify exactly one of --user, --group or --in-role.')
    }

    const updateSet = flags['update-set']
    if (updateSet !== undefined && !SYS_ID.test(updateSet)) throw usageError('--update-set must be a 32-character sys_id. Nothing was sent.')
    const expected = flags['expect-count']
    if (action === 'revoke' && flags.yes && expected === undefined) throw usageError('Revoke requires --expect-count with --yes. Preview first.')
    const [kind] = kinds
    const grants = new RoleGrants(this.instance); const plan = await grants.plan({action, kind, recipients: targets[kind]!, role})
    this.print(...planLines(plan))
    for (const warning of plan.warnings) this.note(`Note: ${clean(warning)}`)
    if (expected !== undefined && expected !== plan.changes.length) {
      this.error(`Expected ${expected} direct revocation(s), found ${plan.changes.length}. Nothing was changed. Preview again.`, {exit: 1})
    }

    if (plan.changes.length === 0 || !flags.yes) {
      this.print(plan.changes.length === 0 ? 'There is nothing to change.' : `Nothing was changed. To apply: ${rerun(action, this.argv, plan.changes.length)}`)
      return plan
    }

    const result = await grants.apply(plan, updateSet === undefined ? {} : {updateSet})
    this.print(`${action === 'grant' ? 'Granted to' : 'Revoked from'} ${result.changed.length} ${kind}(s); read back.`)
    for (const {name, reason, sysId} of result.failed) this.note(`FAILED for ${clean(name)} (${sysId}): ${clean(reason)}`)
    if (result.failed.length > 0) process.exitCode = 1
    return result
  }
}
