import {Command, Errors, Flags} from '@oclif/core'
import {FieldBehavior, type FieldNameCheck, flushLogs, isPolicyRefusal, type MetadataDeleteOptions, MetadataFormWriter, type MetadataScopeRef, type MetadataWriteOptions,
  type MetadataWriteResult, redactMessage} from '@sonisoft/now-sdk-ext-core'
import {readFile} from 'node:fs/promises'

import {fieldWarnings} from '../services/access-display.service.js'
import {ID, isUsageFailure, MetadataDisplayService, MetadataInputError, NAME, projectMetadataError} from '../services/metadata-display.service.js'
import {AuthenticatedCommand, isRoleElevationError} from './authenticated-command.js'

export const scopeFlags = {
  'acknowledge-upgrade-skip': Flags.boolean({description: 'Required to change a file of an installed Store application. '
    + 'Upgrades of that application then skip the file until the customization is reviewed. Use only after review; requires --update-set.'}),
  scope: Flags.string({description: 'Explicit application scope name, or literal global.', exclusive: ['scope-id']}),
  'scope-id': Flags.string({description: 'Explicit application scope sys_id.', exclusive: ['scope']}),
  'update-set': Flags.string({description: 'In progress update set in the requested scope. Required for a Store application.'}),
}

export const metadataFlags = {
  ...scopeFlags,
  table: Flags.string({description: 'Metadata table name.', required: true}),
  view: Flags.string({description: 'Form view name.'}),
}

export const metadataWriteFlags = {
  fields: Flags.string({description: 'Field values as a JSON object. Prefer --fields-file for scripts.', exclusive: ['fields-file']}),
  'fields-file': Flags.string({description: 'Read field values from a JSON object file.', exclusive: ['fields']}),
  'initial-query': Flags.string({description: 'Literal equality terms separated by ^, with lowercase field identifiers. CLI checks syntax; core checks allowed fields.'}),
  'variable-field': Flags.string({description: 'Variable column name. Requires variables.'}),
  variables: Flags.string({description: 'Variable values as a JSON object.', exclusive: ['variables-file']}),
  'variables-file': Flags.string({description: 'Read variable values from a JSON object file.', exclusive: ['variables']}),
}

export type MetadataAction = MetadataWriteResult['action']
export type MetadataFlags = Record<string, unknown>
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype'])

function reject(message: string): never {
  throw new MetadataInputError(message)
}

export function validateInitialQuery(value: unknown): asserts value is string | undefined {
  if (value === undefined) return
  if (typeof value !== 'string' || /\p{Cc}/u.test(value) || /javascript:/i.test(value)) {
    reject('The initial query must contain literal equality terms with lowercase field identifiers.')
  }

  for (const term of (value as string).split('^')) {
    const equals = term.indexOf('=')
    const field = term.slice(0, equals)
    if (equals < 1 || !/^[a-z][a-z0-9_]*$/.test(field) || field.startsWith('sys_') || UNSAFE.has(field)) {
      reject('The initial query must contain literal equality terms with lowercase field identifiers.')
    }
  }
}

export function identifier(flags: MetadataFlags, name: string, pattern: RegExp, required = false): string | undefined {
  const value = flags[name]
  if (value === undefined && !required) return undefined
  if (typeof value !== 'string' || !pattern.test(value)) reject(`--${name} has an invalid identifier.`)
  return value as string
}

/** Choice text as the platform keeps it: no control characters or surrounding spaces, within the column's length. */
export function choiceText(flags: MetadataFlags, name: string, rule: {allowEmpty?: boolean; max: number; query?: boolean; required?: boolean}): string | undefined {
  const {allowEmpty = false, max, query = false, required = false} = rule
  const value = flags[name]
  if (value === undefined && !required) return undefined
  if (typeof value !== 'string' || value.length > max || value !== value.trim() || /\p{Cc}/u.test(value) || (!allowEmpty && value === '')) {
    reject(`--${name} must be${allowEmpty ? '' : ' non-empty'} text of at most ${max} characters, without control characters or surrounding spaces.`)
  }

  // A choice value is also a query term (the in-use count): no condition separator and no script.
  if (query && ((value as string).includes('^') || /javascript:/i.test(value as string))) reject(`--${name} cannot contain ^ or javascript:.`)

  return value as string
}

async function objectInput(flags: MetadataFlags, name: string): Promise<MetadataWriteOptions['fields']> {
  if (flags[name] !== undefined && flags[`${name}-file`] !== undefined) reject(`Use one ${name} source.`)
  let text = flags[name]
  if (flags[`${name}-file`] !== undefined) {
    try {
      text = await readFile(flags[`${name}-file`] as string, 'utf8')
    } catch {
      reject(`Cannot read the ${name} file.`)
    }
  }

  if (text === undefined) return undefined
  let value: unknown
  try {
    value = JSON.parse(text as string)
  } catch {
    reject(`The ${name} input must be valid JSON.`)
  }

  if (!value || Array.isArray(value) || typeof value !== 'object') reject(`The ${name} input must be a JSON object.`)
  for (const [key, field] of Object.entries(value as object)) {
    if (UNSAFE.has(key)) reject(`The ${name} input contains a prohibited key.`)
    if (field === null || typeof field === 'string' || typeof field === 'boolean') continue
    if (typeof field === 'number' && Number.isFinite(field)) continue
    if (Array.isArray(field) && field.every(item => typeof item === 'string')) continue
    // A duration with no parts would post 0 00:00:00 and silently zero the field.
    if (field && typeof field === 'object' && !Array.isArray(field) && Object.keys(field).length > 0 &&
      Object.entries(field).every(([part, amount]) =>
        ['days', 'hours', 'minutes', 'seconds'].includes(part) && typeof amount === 'number' && Number.isFinite(amount) && amount >= 0)) continue
    reject(`The ${name} input contains an unsupported value.`)
  }

  return value as MetadataWriteOptions['fields']
}

/** The explicit scope, update set and Store acknowledgement shared by every write. */
export function scopeOptions(flags: MetadataFlags): Pick<MetadataWriteOptions, 'scope' | 'storeCustomization' | 'updateSet'> {
  const updateSet = identifier(flags, 'update-set', ID)
  const scopeName = identifier(flags, 'scope', NAME)
  const scopeId = identifier(flags, 'scope-id', ID)
  if (Boolean(scopeName) === Boolean(scopeId)) reject('Supply exactly one of --scope and --scope-id.')
  const scope: MetadataScopeRef = scopeId ? {sysId: scopeId} : scopeName === 'global' ? 'global' : {scope: scopeName!}
  return {scope, ...(updateSet === undefined ? {} : {updateSet}),
    ...(flags['acknowledge-upgrade-skip'] === true ? {storeCustomization: {acknowledgeUpgradeSkip: true}} : {})}
}

export async function metadataOptions(flags: MetadataFlags, action: MetadataAction): Promise<MetadataDeleteOptions | MetadataWriteOptions> {
  identifier(flags, 'table', NAME, true)
  if (action !== 'insert') identifier(flags, 'sys-id', ID, true)
  const common: MetadataWriteOptions = {...scopeOptions(flags), ...(flags.view === undefined ? {} : {view: flags.view as string})}
  if (action === 'delete') {
    if (flags['confirm-table'] !== flags.table || flags['confirm-sys-id'] !== flags['sys-id']) {
      reject('Delete confirmation must match --table and --sys-id exactly.')
    }

    return {...common, confirm: {sysId: flags['sys-id'] as string, table: flags.table as string}}
  }

  validateInitialQuery(flags['initial-query'])
  const fields = await objectInput(flags, 'fields')
  const variables = await objectInput(flags, 'variables')
  const variableField = identifier(flags, 'variable-field', NAME)
  if (variableField && variables === undefined) reject('--variable-field requires variables.')
  if (Object.keys(fields ?? {}).length === 0 && Object.keys(variables ?? {}).length === 0 && !flags['initial-query']) {
    reject('Supply fields, variables, or an initial query for the write.')
  }

  return {...common, ...(fields === undefined ? {} : {fields}), ...(variables === undefined ? {} : {variables}),
    ...(variableField === undefined ? {} : {variableField}),
    ...(flags['initial-query'] === undefined ? {} : {initialQuery: flags['initial-query'] as string})}
}

/** Projects failures during execution into public codes; usage, credential and policy errors keep their own handling. */
export abstract class MetadataBaseCommand<T extends typeof Command> extends AuthenticatedCommand<T> {
  protected abstract metadataAction: string
  protected metadataTable?: string
  private executing = false

  protected async catch(error: Error & {exitCode?: number}): Promise<void> {
    // Parse errors, missing flags and failAuth are raised in init(): oclif and failAuth already say what is wrong.
    // An elevation failure (--elevate, at login) keeps its own code and remediation.
    // An error the command raised itself (a table that is not found) already says what is wrong, as for the ACL commands.
    if (!this.executing || error instanceof Errors.CLIError || isRoleElevationError(error)) return super.catch(error)
    const refused = isPolicyRefusal(error)
    // A refusal is a decision, not a crash: log it at warn, as every other command does.
    if (refused) this.authLogger?.info('Refused by policy.', {message: error.message})
    const flags = this.flags as MetadataFlags | undefined
    const failure = projectMetadataError(error, {action: this.metadataAction,
      sysId: flags?.['sys-id'] ?? flags?.section, table: flags?.table ?? this.metadataTable})
    // The original is logged redacted, at debug: thrown network, TLS and core errors are otherwise undiagnosable.
    this._logger?.debug('Metadata command error before projection.', {code: (error as {code?: unknown}).code,
      message: redactMessage(String(error?.message ?? '')), name: error?.name})
    // Only the projected error can reach the shared catch handler and its error-level logger.
    await flushLogs()
    const message = this.jsonEnabled() ? failure.message : new MetadataDisplayService().failure(failure).join('\n')
    // A code core raises only for a command line that cannot work is a usage error (exit 2). The mark is what
    // counts: the exit code is worked out again, from the error, when it is printed.
    const usage = isUsageFailure(failure)
    const safe = new Errors.CLIError(message, {code: failure.code, exit: usage ? 2 : 1, suggestions: failure.remediation})
    Object.assign(safe, {metadata: failure}, usage ? {nexUsage: true} : {})
    // Past AuthenticatedCommand's handling for a refusal; its --json shape (error.metadata) stays the same.
    if (refused) {
      this.prepareError(safe)
      return (Command.prototype as unknown as {catch(error: Error): Promise<void>}).catch.call(this, safe)
    }

    return super.catch(safe)
  }

  public async init(): Promise<void> {
    await super.init()
    this.executing = true
  }
}

export abstract class MetadataCommand<T extends typeof Command> extends MetadataBaseCommand<T> {
  protected abstract metadataAction: MetadataAction

  public async run(): Promise<MetadataWriteResult> {
    const flags = this.flags as MetadataFlags
    const options = await metadataOptions(flags, this.metadataAction)
    const table = flags.table as string
    if ('fields' in options && options.fields && Object.keys(options.fields).length > 0) {
      await this.checkFields(table, options.fields)
    }

    const writer = new MetadataFormWriter(this.instance)
    const sysId = flags['sys-id'] as string
    const result = this.metadataAction === 'insert' ? await writer.insert(table, options) :
      this.metadataAction === 'update' ? await writer.update(table, sysId, options) :
        await writer.delete(table, sysId, options as MetadataDeleteOptions)
    const display = new MetadataDisplayService()
    const safe = display.result(result)
    if (!this.jsonEnabled()) for (const line of display.success(safe)) this.log(line)
    return safe
  }

  private async checkFields(table: string, fields: NonNullable<MetadataWriteOptions['fields']>): Promise<void> {
    let result: FieldNameCheck
    try {
      result = await new FieldBehavior(this.instance).checkFields(table, fields)
    } catch (error) {
      if (isPolicyRefusal(error) || isRoleElevationError(error)) throw error
      // Dictionary access is not required for a form write. Never echo remote errors or input values.
      console.error('Warning: could not verify metadata fields against the dictionary. Continuing without validation.')
      return
    }

    for (const warning of fieldWarnings(result)) console.error(`Warning: ${warning}`)
    if (result.displayConditions.length > 0) reject('Use an encoded query instead of condition display text.')
    if (result.unknown.length === Object.keys(fields).length) reject('None of the supplied fields exist on this table.')
  }
}
