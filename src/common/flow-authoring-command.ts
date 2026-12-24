import {Command, Errors, Flags} from '@oclif/core'
import {FlowCaptureVerifier, FlowUpdater, type FlowUpdateTarget, flushLogs, REDACTED} from '@sonisoft/now-sdk-ext-core'
import {readFile} from 'node:fs/promises'

import {FlowAuthoringDisplayService, isFlowAuthoringError, projectFlowAuthoringError} from '../services/flow-authoring-display.service.js'
import {AuthenticatedCommand} from './authenticated-command.js'

/** A ServiceNow sys_id: 32 lowercase hex characters. */
export const SYS_ID = /^[0-9a-f]{32}$/

const FLOW_DESCRIPTION = 'Flow or subflow: its sys_id, or its exact name (a name must match exactly one flow).'

/** `--flow, -f`: a sys_id or an exact flow name (a name must match exactly one flow). Required. */
export const flowFlag = Flags.string({char: 'f', description: FLOW_DESCRIPTION, required: true})

/** `--flow, -f`, optional. */
export const optionalFlowFlag = Flags.string({char: 'f', description: FLOW_DESCRIPTION})

/** `--flow` without a short name, for commands where -f is --file. Required. */
export const longFlowFlag = Flags.string({description: FLOW_DESCRIPTION, required: true})

/** `--update-set`: the set the caller expects the write to be captured in. Never switched by nex. */
export const updateSetFlag = Flags.string({
  description: 'sys_id of the update set you expect the write to be captured in. The write is refused unless it is your '
    + 'current (and effective) update set. nex never switches update sets: select one with nex update-set use.',
})

/** `--full`: keep large payloads (definitions, raw responses, patch documents) in the --json document. */
export const fullFlag = Flags.boolean({
  description: 'With --json, keep large payloads (definition, rawResponse, patch documents, plan internals) in the document.',
})

/** `--file`: a JSON document, or - for stdin. */
export function fileFlag(description: string) {
  return Flags.string({char: 'f', description: `${description} JSON; pass - to read stdin.`, required: true})
}

/** Read a JSON object from a file (or stdin for `-`), with a byte-order mark stripped. */
export async function readJsonObject(path: string, label = '--file'): Promise<Record<string, unknown>> {
  let text: string
  try {
    text = path === '-' ? await readStdin() : await readFile(path, 'utf8')
  } catch {
    throw new Errors.CLIError(`Cannot read the ${label} input ${path}.`)
  }

  let value: unknown
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Errors.CLIError(`The ${label} input is not valid JSON.`, {suggestions: ['Pass a JSON object. YAML is not read.']})
  }

  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Errors.CLIError(`The ${label} input must be a JSON object.`)
  }

  return value as Record<string, unknown>
}

/** A field map saved as one string (`user_password=[redacted]^name=...`) with a masked field. */
const MASKED_FIELD = /(?:^|\^)[A-Za-z_][\w.]*=\[redacted](?=\^|$)/

/**
 * Refuse a document that still holds a `[redacted]` placeholder (nex flow export and the MCP tools write them for
 * values that may be credentials): it would be saved in place of the real value. Other text that merely mentions
 * the word, such as a script, is the flow's own content and is accepted.
 */
export function assertNoPlaceholders(document: unknown, label = '--file'): void {
  const pending: Array<{path: string; value: unknown}> = [{path: '', value: document}]
  while (pending.length > 0) {
    const {path, value} = pending.pop()!
    if (value === REDACTED || (typeof value === 'string' && MASKED_FIELD.test(value))) {
      throw new Errors.CLIError(`The ${label} document still has the placeholder ${REDACTED} at ${path.slice(1)}; nothing was sent.`, {
        code: 'redacted_placeholder', exit: 1, suggestions: ['Put the real value there, or remove the entry (an update keeps what the manifest leaves out).'],
      })
    }

    if (value !== null && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) pending.push({path: `${path}.${key}`, value: item})
    }
  }
}

/**
 * oclif's parse errors quote argv and, with --json, serialize the parse input. When --inputs was given, a
 * CLIError of the same exit status that holds none of it.
 */
export function parseErrorHidingInputs(error: unknown, message = 'The flags could not be parsed. Details are not shown because they would include the --inputs value.',
  help = 'nex flow test-record --help'): Errors.CLIError {
  const exit = (error as {oclif?: {exit?: number}}).oclif?.exit ?? 2
  return new Errors.CLIError(message, {exit, suggestions: [`See ${help}.`]})
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk as Buffer))
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * `nex flow export --json` wraps the manifest in its result. Accept either: a document with a `manifest`
 * object and the export's `unsupported` or `success` keys is an export result.
 */
export function isExportResult(value: Record<string, unknown>): boolean {
  return value.manifest !== null && typeof value.manifest === 'object' && !Array.isArray(value.manifest)
    && ('unsupported' in value || 'success' in value)
}

/** `incident:INC0010001` → {table: 'incident', record: 'INC0010001'}. */
export function parseRecordRef(value: string): {record: string; table: string} {
  const at = value.indexOf(':')
  const table = value.slice(0, at)
  const record = value.slice(at + 1)
  if (at < 1 || !record || !/^[a-z][a-z0-9_]*$/.test(table)) {
    throw new Errors.CLIError(`--record ${value}: expected <table>:<sys_id|number>, for example incident:INC0010001.`)
  }

  return {record, table}
}

/** Refuse a destructive call unless --confirm repeats the resolved sys_id exactly. */
export function assertConfirmed(confirm: string | undefined, sysId: string, what: string): void {
  if (confirm !== sysId) {
    throw new Errors.CLIError(`--confirm must equal the ${what} sys_id ${sysId}; nothing was changed.`, {
      code: 'confirmation_mismatch', exit: 1, suggestions: [`Re-run with --confirm ${sysId} once you are sure.`],
    })
  }
}

const LARGE = ['definition', 'rawResponse', 'patchDocument']
const PLAN_LARGE = ['contentPatch', 'stagePatch', 'patch', 'changeSet', 'properties', 'manifest', 'reduced']

/** The result without its large payloads, unless --full. The result object itself is not changed. */
export function slim<T>(result: T, full: boolean): T {
  if (full || result === null || typeof result !== 'object') return result
  const copy: Record<string, unknown> = {...(result as Record<string, unknown>)}
  for (const key of LARGE) delete copy[key]
  if (copy.plan && typeof copy.plan === 'object') {
    const plan: Record<string, unknown> = {...(copy.plan as Record<string, unknown>)}
    for (const key of PLAN_LARGE) delete plan[key]
    if (plan.trigger && typeof plan.trigger === 'object') {
      const {condition, isTemplate} = plan.trigger as {condition?: string; isTemplate?: boolean}
      plan.trigger = {condition, isTemplate}
    }

    copy.plan = plan
  }

  return copy as T
}

/**
 * Shared base of the flow authoring and lifecycle commands: a typed core flow error becomes the CLI's
 * own error with its code, detail and remediation; everything else (policy refusals, usage errors,
 * credentials) keeps AuthenticatedCommand's handling.
 */
export abstract class FlowAuthoringCommand<T extends typeof Command> extends AuthenticatedCommand<T> {
  protected async catch(error: Error & {exitCode?: number}): Promise<void> {
    if (!isFlowAuthoringError(error)) return super.catch(error)
    const failure = projectFlowAuthoringError(error)
    this._logger?.debug('Flow authoring error before projection.', {code: failure.code, type: failure.type})
    await flushLogs()
    const message = this.jsonEnabled() ? failure.message : new FlowAuthoringDisplayService().failure(failure).join('\n')
    const safe = new Errors.CLIError(message, {code: failure.code, exit: 1, suggestions: failure.remediation})
    Object.assign(safe, {flowAuthoring: failure})
    return super.catch(safe)
  }

  /**
   * Refuse before any write unless the expected update set is the caller's current one, both as stored and
   * as the session resolves it. Reads only; never switches the update set.
   */
  protected async expectUpdateSet(expected: string | undefined): Promise<void> {
    if (expected === undefined) return
    if (!SYS_ID.test(expected)) throw new Errors.CLIError('--update-set must be a 32-character sys_id.')
    const context = await new FlowCaptureVerifier(this.instance).resolveContext()
    if (context.intended.sysId !== expected || context.effective.sysId !== expected) {
      throw new Errors.CLIError(`Your current update set is ${context.intended.name} (${context.intended.sysId}), not ${expected}; nothing was written.`, {
        code: 'update_set_mismatch', exit: 1,
        suggestions: [`Select it first with: nex update-set use ${expected}`, 'nex never switches the update set for you.'],
      })
    }
  }

  /** Print lines unless --json is on. */
  protected print(lines: string[]): void {
    if (!this.jsonEnabled()) for (const line of lines) this.log(line)
  }

  /** A flow's sys_id: given as one, or resolved from an exact name (read-only). */
  protected async resolveFlowSysId(identifier: string): Promise<string> {
    return SYS_ID.test(identifier) ? identifier : (await this.resolveFlowTarget(identifier)).sysId
  }

  /** The flow's `sys_hub_flow` row, by exact sys_id or exact name (read-only; two matches are refused). */
  protected async resolveFlowTarget(identifier: string): Promise<FlowUpdateTarget> {
    return new FlowUpdater(this.instance).resolveTarget(identifier)
  }
}
