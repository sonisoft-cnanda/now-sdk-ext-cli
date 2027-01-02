import {parse} from 'csv-parse/sync'
import {closeSync, constants, fstatSync, openSync, readFileSync} from 'node:fs'

import type {Rows} from './import-set.js'

import {usageError} from './exit-codes.js'

const reserved = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype'].map(name => name.toLowerCase()))

export function readCsv(file: string): Rows {
  let records: string[][]
  try {
    // eslint-disable-next-line no-bitwise -- do not block on a named pipe before fstat
    const fd = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK)
    try {
      const stat = fstatSync(fd)
      if (!stat.isFile() || stat.size > 5 * 1024 * 1024) throw new Error('Invalid file')
      const text = new TextDecoder('utf8', {fatal: true}).decode(readFileSync(fd))
      if (text.includes('\0')) throw new Error('Binary file')
      records = parse(text, {record_delimiter: ['\r\n', '\n', '\r'], to: 502})
    } finally {
      closeSync(fd)
    }
  } catch {
    // csv-parse diagnostics may contain entire records. Do not forward them.
    throw usageError('Expected --file to be a readable UTF-8 CSV file up to 5 MiB. Check quoting and column counts.')
  }

  const [headers, ...data] = records
  if (data.length === 0 || data.length > 500) throw usageError('Expected a CSV header and 1–500 data rows.')
  const names = headers.map(header => header.trim().toLowerCase())
  if (new Set(names).size !== names.length || names.some(name => !name || reserved.has(name)) || headers.some(header => /[\p{Cc}^]/u.test(header))) {
    throw usageError('Expected unique, nonempty CSV headers without reserved names, control characters or ^.')
  }

  return data.map(row => Object.fromEntries(headers.map((name, index) => [name, row[index]])))
}
