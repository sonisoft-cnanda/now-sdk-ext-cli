/**
 * The fields an encoded query names, checked against the table before the query is sent (NSE-6).
 *
 * The parser and the check are core's QueryFields, which the MCP server's query_table uses too, so the CLI and
 * the MCP server refuse the same fields. What is here is the CLI's part: the error and the stderr lines.
 */
import {Errors} from '@oclif/core'
import {checkFields, type ColumnReader, type FieldCheck, queryFieldReader, queryFields, type ServiceNowInstance} from '@sonisoft/now-sdk-ext-core'

export {checkFields, type ColumnReader, conditions, type FieldCheck, fieldList, nearestColumn, queryFields, type UnknownField} from '@sonisoft/now-sdk-ext-core'

/** One EffectiveSchema for every table the check reads, so a read two tables share is made once. */
export function schemaReader(instance: ServiceNowInstance): ColumnReader {
  return queryFieldReader(instance)
}

export interface FieldValidation {
  /** For the suggestions: the binary's name. */
  bin: string
  /** Field names given in flags other than --query: --fields, --group-by, --avg, keys of --data. */
  fields?: string[]
  /** The encoded query, as it will be sent. */
  query?: string
  /**
   * Bulk changes: anything that could not be checked refuses as well, since a condition the instance ignores
   * changes records the query was not meant to match.
   */
  strict?: {action: string}
  table: string
}

/** The error a field check ends with: exit 1, since whether a field exists depends on the instance. */
function failure(message: string, code: string, suggestions: string[]): Errors.CLIError {
  return new Errors.CLIError(message, {code, exit: 1, suggestions})
}

const quoted = (condition: string): string => `'${condition.length > 60 ? `${condition.slice(0, 57)}...` : condition}'`

/**
 * Check the fields of a query before it is sent. Throws for a field the table does not have. What was not
 * checked is written to stderr, one line each, or refused when the check is strict.
 */
export async function validateFields(read: ColumnReader, request: FieldValidation, write: (line: string) => void = line => {
  process.stderr.write(`${line}\n`)
}): Promise<FieldCheck | undefined> {
  const parsed = queryFields(request.query)
  const names = [...new Set([...(request.fields ?? []), ...parsed.fields])]
  // Nothing to check: no read.
  if (names.length === 0 && parsed.unread.length === 0) return undefined

  const {bin, strict, table} = request
  const why = strict
    ? `The instance ignores a condition on a field the table does not have, so ${strict.action} would reach records the query was not meant to match.`
    : 'The instance ignores a condition on a field the table does not have, and returns the records the rest of the query matches.'
  const check = names.length === 0 ? {notChecked: [], tablesRead: [], unknown: []} as FieldCheck : await checkFields(table, names, read)

  if (check.unknown.length > 0) {
    const message = check.unknown.map(entry => `unknown field '${entry.field}' on ${entry.table}${entry.path === entry.field ? '' : `, in '${entry.path}'`}` +
      (entry.suggestion ? ` (did you mean ${entry.suggestion}?)` : '')).join('; ')
    throw failure(message, 'unknown_field', [
      why,
      `The columns of ${check.unknown[0].table}: ${bin} schema ${check.unknown[0].table}`,
      'To send it without the check, add --no-validate.',
    ])
  }

  const notChecked = [
    ...(check.schemaError ? [`the columns of ${table} could not be read (${check.schemaError})`] : []),
    ...parsed.unread.map(condition => `condition ${quoted(condition)}: its field could not be read from it`),
    ...check.notChecked,
  ]
  if (notChecked.length === 0) return check
  if (strict) {
    throw failure(`The fields of --query were not all checked, so ${strict.action} was not started: ${notChecked.join('; ')}.`, 'fields_not_checked', [
      why,
      'To run it without the check, add --no-validate.',
    ])
  }

  if (check.schemaError) write(`Fields not checked: the columns of ${table} could not be read (${check.schemaError}). The query was sent as given.`)
  for (const line of notChecked.slice(check.schemaError ? 1 : 0)) write(`Not checked: ${line}.`)
  return check
}
