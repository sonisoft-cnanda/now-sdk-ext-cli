import type {Command} from '@oclif/core'
import type {PayloadRecordChange, RecordVersion} from '@sonisoft/now-sdk-ext-core'

import {Errors, Flags} from '@oclif/core'

import {AuthenticatedCommand} from './authenticated-command.js'
import {usageError} from './exit-codes.js'
import {isRollbackUnknown, isScriptStopped, stoppedError} from './script-run.js'

export const SYS_ID = /^[0-9a-f]{32}$/
export const clean = (text: unknown): string => String(text ?? '').replaceAll(/\p{Cc}/gu, ' ')

/** The record a command is about. */
export const recordFlags = {
  'sys-id': Flags.string({char: 's', description: 'sys_id of the record.', required: true}),
  table: Flags.string({char: 't', description: 'Table of the record.', required: true}),
}

export const limitFlag = (max = 200) => Flags.integer({char: 'l', default: 20, description: `How many to show, 1 to ${max}.`, max, min: 1})
export const yesFlag = (what: string) => Flags.boolean({char: 'y', description: `${what} Without it only the plan is shown.`})
export const sinceFlag = Flags.string({description: 'Only since then: 30m, 2h, 7d, or a UTC date (YYYY-MM-DD, optionally "YYYY-MM-DD HH:MM:SS").'})

/** Base of the `nex record` commands: text output unless --json, and errors that keep core's advice. */
export abstract class RecordCommand<T extends typeof Command> extends AuthenticatedCommand<T> {
  // Keep the inherited flags in oclif's manifest for commands derived through AccessCommand.
  static enableJsonFlag = true

  /** Run a change; an outcome that is not known never looks like a plain failure. */
  protected async change<R>(operation: () => Promise<R>): Promise<R> {
    try {
      return await operation()
    } catch (error) {
      if (isScriptStopped(error)) throw stoppedError(error, this.connection())
      if (isRollbackUnknown(error)) throw new Errors.CLIError(error.message, {code: 'outcome_unknown', exit: 1})
      throw error
    }
  }

  /** The connection flags to repeat in a suggested command. */
  protected connection(): string {
    const flags = this.flags as {auth?: string; 'cred-store'?: boolean}
    return [flags.auth ? ` --auth ${flags.auth}` : '', flags['cred-store'] ? ' --cred-store' : ''].join('')
  }

  /** To stderr, also with --json, which silences warn and logToStderr: what the caller has to know about a change. */
  protected note(line: string): void {
    console.error(line)
  }

  protected print(...lines: string[]): void {
    if (!this.jsonEnabled()) for (const line of lines) this.log(line)
  }

  /** Refused before the first request. */
  protected requireSysId(value: string): void {
    if (!SYS_ID.test(value)) {
      const {table} = this.flags as {table?: string}
      // A number is what people have: say how to get from it to the sys_id.
      const number = /^[A-Z]{2,}\d+$/i.test(value) ? value.toUpperCase() : '<number>'
      throw usageError('--sys-id must be a 32-character sys_id. Nothing was sent.', [
        `From a number: nex query ${table ?? '<table>'} --query "number=${number}" --fields sys_id,number`,
        `A deleted record is no longer in its table: nex record deleted --table ${table ?? '<table>'} lists its sys_id.`,
      ])
    }
  }
}

export function versionLine(version: RecordVersion): string {
  const reverted = version.revertedFrom ? `, reverted from ${version.revertedFrom}` : ''
  return `${version.number || '-'}  ${clean(version.createdOn)}  ${clean(version.createdBy)}  ${clean(version.state)}  ${clean(version.source.name || version.source.table)}${reverted}  (${version.sysId})`
}

const VALUE_MAX = 160
const short = (value: null | string): string => {
  const text = clean(value ?? '')
  return text.length > VALUE_MAX ? `${text.slice(0, VALUE_MAX)}… (${text.length} chars)` : text
}

/** Payload changes as lines: `-` before, `+` after. */
export function changeLines(changes: PayloadRecordChange[]): string[] {
  return changes.flatMap(change => {
    const head = `${change.status === 'changed' ? '~' : change.status === 'added' ? '+' : '-'} ${clean(change.table)} ${clean(change.label)}${change.label === change.sysId ? '' : ` (${change.sysId})`}`
    return [head, ...change.fields.flatMap(field => {
      if (field.status !== 'changed') return [`    ${clean(field.field)}: only in the ${field.status === 'added' ? 'second' : 'first'} (${short(field.after ?? field.before)})`]
      if (field.lines) return [`    ${clean(field.field)}:`, ...field.lines.changes.map(line => `      ${line.op}${String(line.line).padStart(4)} ${line.text.replaceAll(/[^\P{Cc}\t]/gu, ' ')}`)]
      return [`    ${clean(field.field)}: ${short(field.before)} -> ${short(field.after)}`]
    })]
  })
}
