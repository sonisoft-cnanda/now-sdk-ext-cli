/**
 * The records of a Table API response, or a failure that says what came back instead.
 *
 * Only a response with status 200 and a `result` that is an array of records is a result. A missing `result`,
 * `null`, an object or a failed status used to become an empty list, so a malformed response looked like "no
 * records". The failure names the status and the shape, never the body, which may hold data.
 */
import {Errors} from '@oclif/core'

interface Response {
  bodyObject?: unknown
  data?: unknown
  headers?: unknown
  status?: number
}

/** The shape of a value, in words: "an object", "null", "a string". */
export function shapeOf(value: unknown): string {
  if (value === undefined) return 'missing'
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'an array'
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`
}

/** A failure of the read: exit 1. */
export function malformedResponse(message: string): Errors.CLIError {
  return new Errors.CLIError(message, {code: 'malformed_response', exit: 1})
}

/** The total the instance reported in X-Total-Count, when it did. */
function totalOf(headers: unknown): number | undefined {
  if (!headers || typeof headers !== 'object') return undefined
  const entry = Object.entries(headers).find(([name]) => name.toLowerCase() === 'x-total-count')
  const total = Number(entry?.[1])
  return entry && Number.isInteger(total) && total >= 0 ? total : undefined
}

/** Records, as checked here: every entry an object. */
export function checkedRecords(result: unknown, what: string, status = 200): Array<Record<string, unknown>> {
  if (!Array.isArray(result)) {
    throw malformedResponse(`Reading ${what} returned no list of records: HTTP ${status} with result ${shapeOf(result)}.`)
  }

  const bad = result.findIndex(row => row === null || typeof row !== 'object' || Array.isArray(row))
  if (bad !== -1) {
    throw malformedResponse(`Reading ${what} returned a result that is not a list of records: HTTP ${status} with an entry that is ${shapeOf(result[bad])}.`)
  }

  return result as Array<Record<string, unknown>>
}

export function tableRecords(response: Response | undefined, table: string): {records: Array<Record<string, unknown>>; total?: number} {
  if (!response) throw malformedResponse(`Reading ${table} returned no response.`)
  const {status} = response
  if (status !== 200) throw malformedResponse(`Reading ${table} failed: HTTP ${status ?? 'with no status'}.`)
  const body = response.bodyObject ?? response.data
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw malformedResponse(`Reading ${table} returned no list of records: HTTP 200 with a body that is ${body === undefined ? 'missing' : shapeOf(body)}.`)
  }

  const records = checkedRecords((body as {result?: unknown}).result, table, status)
  const total = totalOf(response.headers)
  return {records, ...(total === undefined ? {} : {total})}
}
