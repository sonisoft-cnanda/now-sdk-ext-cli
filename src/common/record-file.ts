/**
 * Records written to a file a page at a time, so that a large result goes to disk and not into the reader's context.
 *
 * Three formats:
 * - jsonl: one JSON record per line. The default, and the one to append to: every line stands alone.
 * - json: one array. Not appendable across runs.
 * - csv: a header line, then one line per record. A reference is written as its stored value.
 */
import * as fs from 'node:fs'
import path from 'node:path'

import {usageError} from './exit-codes.js'
import {referenceText} from './reference-value.js'

export const RECORD_FILE_FORMATS = ['jsonl', 'json', 'csv'] as const
export type RecordFileFormat = typeof RECORD_FILE_FORMATS[number]

const FORMAT_NAME: Record<RecordFileFormat, string> = {csv: 'CSV', json: 'a JSON array', jsonl: 'JSON Lines'}

/** The format a path names by its extension: .csv, .json, and anything else JSON Lines. */
export function formatOf(file: string, given?: string): RecordFileFormat {
  if (given) return given as RecordFileFormat
  const extension = path.extname(file).toLowerCase()
  if (extension === '.csv') return 'csv'
  if (extension === '.json') return 'json'
  return 'jsonl'
}

export function describeFormat(format: RecordFileFormat): string {
  return FORMAT_NAME[format]
}

/**
 * What can be refused before anything is read: a file that exists when --append was not given, a directory that
 * does not exist, and --append to a JSON array. Thrown as usage errors (exit 2).
 */
export function checkRecordFile(file: string, format: RecordFileFormat, append: boolean, bin: string): void {
  // --output=json was taken for a format and wrote a file called "json": a bare format name is refused.
  if ((RECORD_FILE_FORMATS as readonly string[]).includes(file.toLowerCase())) {
    throw usageError(`--output names the file to write, and "${file}" looks like a format.`, [
      `A file in that format: --output records.${file.toLowerCase()}`,
      `The format of a file whose name does not say it: --output-format ${file.toLowerCase()}`,
    ])
  }

  const resolved = path.resolve(file)
  const directory = path.dirname(resolved)
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) {
    throw usageError(`The directory of --output does not exist: ${directory}.`, ['Create it first, or write to a directory that exists.'])
  }

  const exists = fs.existsSync(resolved)
  if (exists && fs.statSync(resolved).isDirectory()) {
    throw usageError(`--output names a directory: ${resolved}. Give a file name.`, [])
  }

  if (append && format === 'json') {
    throw usageError('A JSON array cannot be added to: --append works with JSON Lines (.jsonl) and CSV.', [
      `${bin} query <table> --all --output records.jsonl`,
    ])
  }

  if (exists && !append) {
    throw usageError(`${resolved} already exists, and is not overwritten.`, [
      'Add these records to it: --append',
      'Or write to another file.',
    ])
  }
}

/** A file that records are added to a page at a time. Open it once, write every page, then close it. */
export class RecordFile {
  readonly format: RecordFileFormat
  readonly path: string
  private columns?: string[]
  private written = 0

  constructor(file: string, format: RecordFileFormat, private readonly append: boolean) {
    this.path = path.resolve(file)
    this.format = format
  }

  /** The number of records written so far. */
  get count(): number {
    return this.written
  }

  close(): void {
    if (this.format === 'json') {
      if (this.written === 0) fs.appendFileSync(this.path, '[')
      fs.appendFileSync(this.path, '\n]\n')
    }

    // Nothing was written and nothing was there: leave an empty file, so that "no records" is a file too.
    if (!fs.existsSync(this.path)) fs.writeFileSync(this.path, '')
  }

  /** Adds one page. `fields` are the columns asked for, in that order; without them, the columns of the first record. */
  write(records: Array<Record<string, unknown>>, fields?: string[]): void {
    if (records.length === 0) return
    let text = ''
    switch (this.format) {
      case 'csv': {
        if (!this.columns) {
          this.columns = fields?.length ? fields : Object.keys(records[0])
          const header = this.columns.map(column => csvCell(column)).join(',')
          const existing = this.append && fs.existsSync(this.path) ? firstLine(this.path) : ''
          if (existing && existing !== header) {
            throw new Error(`${this.path} has other columns (${existing}) than these records (${header}); nothing was added to it.`)
          }

          if (!existing) text += `${header}\n`
        }

        for (const record of records) text += `${this.columns.map(column => csvCell(referenceText(record[column]))).join(',')}\n`
        break
      }

      case 'json': {
        for (const record of records) text += `${this.written === 0 && text === '' ? '[\n' : ',\n'}${JSON.stringify(record)}`
        break
      }

      case 'jsonl': {
        for (const record of records) text += `${JSON.stringify(record)}\n`
        break
      }
    }

    fs.appendFileSync(this.path, text)
    this.written += records.length
  }
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function firstLine(file: string): string {
  const text = fs.readFileSync(file, 'utf8')
  return text.slice(0, text.includes('\n') ? text.indexOf('\n') : undefined).replace(/\r$/, '')
}
