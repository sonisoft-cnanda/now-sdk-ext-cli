import {Command, Errors, Flags} from '@oclif/core'
import {FlowCaptureVerifier, FlowUpdater, type FlowUpdateTarget, flushLogs, REDACTED} from '@sonisoft/now-sdk-ext-core'
import {readFileSync} from 'node:fs'
import {readFile} from 'node:fs/promises'

import {FlowAuthoringDisplayService, isFlowAuthoringError, projectFlowAuthoringError} from '../services/flow-authoring-display.service.js'
import {AuthenticatedCommand} from './authenticated-command.js'
import {usageError} from './exit-codes.js'
import {firstExample, usageLine, type UsageSource} from './usage-errors.js'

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
    throw cannotRead(path, label)
  }

  return parseJsonObject(text, label)
}

/** The same for a file, without waiting: for a check of the command line, which comes before the credential. */
function readJsonFile(path: string, label = '--file'): Record<string, unknown> {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    throw cannotRead(path, label)
  }

  return parseJsonObject(text, label)
}

const cannotRead = (path: string, label: string): Errors.CLIError =>
  usageError(`Cannot read the ${label} input ${path}.`, ['Pass the path of a JSON file, or - to read stdin.'])

function parseJsonObject(text: string, label: string): Record<string, unknown> {
  let value: unknown
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw usageError(`The ${label} input is not valid JSON.`, ['Pass a JSON object. YAML is not read.'])
  }

  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw usageError(`The ${label} input must be a JSON object.`)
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
      throw Object.assign(usageError(`The ${label} document still has the placeholder ${REDACTED} at ${path.slice(1)}; nothing was sent.`,
        ['Put the real value there, or remove the entry (an update keeps what the manifest leaves out).']), {code: 'redacted_placeholder'})
    }

    if (value !== null && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) pending.push({path: `${path}.${key}`, value: item})
    }
  }
}

/**
 * Whether a command line may hold test inputs, so that a parse error could quote them: --inputs in any spelling
 * (`--input` is a likely typing error, and its value then comes back as an unexpected argument), or a bare JSON object.
 */
export function mayHoldInputs(argv: string[]): boolean {
  return argv.some(token => token.startsWith('--in') || token.includes('{'))
}

/**
 * oclif's parse errors quote argv and, with --json, serialize the parse input. When inputs may have been given, a
 * usage error that holds none of it. The usage line and the example come from the command's own metadata. The error
 * is not one of oclif's, so explainUsageError, which quotes unknown flags and stray arguments, leaves it alone.
 */
export function parseErrorHidingInputs(command: UsageSource, message = 'The command line could not be parsed. Details are not shown because they would include the --inputs value.'): Errors.CLIError {
  const example = firstExample('nex', command)
  return usageError(message, [`Usage: ${usageLine('nex', command)}`, ...(example ? [`Example: ${example}`] : []),
    `All flags: nex ${(command.id ?? '').replaceAll(':', ' ')} --help`])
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
    throw usageError(`--record ${value}: expected <table>:<sys_id|number>, for example incident:INC0010001.`)
  }

  return {record, table}
}

/** Refuse a destructive call unless --confirm repeats the resolved sys_id exactly. */
export function assertConfirmed(confirm: string | undefined, sysId: string, what: string): void {
  if (confirm !== sysId) {
    throw Object.assign(usageError(`--confirm must equal the ${what} sys_id ${sysId}; nothing was changed.`,
      [`Re-run with --confirm ${sysId} once you are sure.`]), {code: 'confirmation_mismatch'})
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

/** Refuse a flag value that must be a sys_id. */
export function requireSysIdFlag(name: string, value: string | undefined, hint?: string): void {
  if (value !== undefined && !SYS_ID.test(value)) throw usageError(`--${name} must be a 32-character sys_id: ${value}. Nothing was sent.`, hint ? [hint] : undefined)
}

/** The flags these commands share, as far as checkInput looks at them. */
type SharedFlags = {'context-id'?: string; file?: string; scope?: string; 'sys-id'?: string; 'target-scope'?: string; 'update-set'?: string}

/**
 * Shared base of the flow authoring and lifecycle commands: a typed core flow error becomes the CLI's
 * own error with its code, detail and remediation; everything else (policy refusals, usage errors,
 * credentials) keeps AuthenticatedCommand's handling.
 */
export abstract class FlowAuthoringCommand<T extends typeof Command> extends AuthenticatedCommand<T> {
  /** --file as checkInput() read it. Kept: a pipe (<(jq …)) has nothing left for a second read. */
  private document?: Record<string, unknown>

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

  /** What is wrong with the --file document. Called before the credential for a file, and after it for stdin. */
  protected checkDocument(document: Record<string, unknown>): void {
    assertNoPlaceholders(document)
  }

  /** The values these commands share. A subclass with checks of its own calls this first. */
  protected checkInput(): void {
    const flags = this.flags as SharedFlags
    requireSysIdFlag('sys-id', flags['sys-id'], 'Custom actions with their sys_ids: nex query --table sys_hub_action_type_definition --fields sys_id,name')
    requireSysIdFlag('context-id', flags['context-id'], 'nex flow runs lists runs with their context ids.')
    requireSysIdFlag('update-set', flags['update-set'], 'nex update-set lists update sets with their sys_ids.')
    for (const name of ['scope', 'target-scope'] as const) {
      const value = flags[name]
      if (value !== undefined && value !== 'global' && !SYS_ID.test(value)) {
        throw usageError(`--${name} takes global or the sys_id of an application, not its name: ${value}. Nothing was sent.`, ['nex scope --list shows applications with their sys_ids.'])
      }
    }

    if (flags.file === '-' && process.stdin.isTTY) throw usageError('--file - reads stdin, and nothing is piped to it.', ['Pass the path of a JSON file.'])
    if (flags.file !== undefined && flags.file !== '-') {
      this.document = readJsonFile(flags.file)
      this.checkDocument(this.document)
    }
  }

  /** The connection flags to repeat in a suggested command. */
  protected connection(): string {
    const flags = this.flags as {auth?: string; 'cred-store'?: boolean}
    return [flags.auth ? ` --auth ${flags.auth}` : '', flags['cred-store'] ? ' --cred-store' : ''].join('')
  }

  /**
   * Refuse before any write unless the expected update set is the caller's current one, both as stored and
   * as the session resolves it. Reads only; never switches the update set.
   */
  protected async expectUpdateSet(expected: string | undefined): Promise<void> {
    if (expected === undefined) return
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

  /** The --file document, read and checked. */
  protected async readDocument(): Promise<Record<string, unknown>> {
    if (this.document) return this.document
    const document = await readJsonObject((this.flags as {file: string}).file)
    this.checkDocument(document)
    return document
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
