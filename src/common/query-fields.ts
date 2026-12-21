/**
 * The fields an encoded query names, and a check of each one against the columns a record of the table has.
 *
 * The Table API and the Stats API ignore a condition on a field the table does not have, and answer with the
 * records the rest of the query matches: `nex query sys_decision_question -q "decision=<id>"` (the column is
 * `decision_table`) returned unrelated rows without a word. So the field names are taken out of the query and
 * looked up in core's EffectiveSchema, which returns inherited columns too, before the query is sent.
 *
 * The parser does not try to understand every operator. A field is the leading `[a-z0-9_.]+` of a condition,
 * followed by an operator. A condition it cannot read is never a reason to refuse: it is reported as not checked.
 */
import {Errors} from '@oclif/core'
import {type EffectiveColumn, EffectiveSchema, type EffectiveSchemaResult, isPolicyRefusal, type ServiceNowInstance} from '@sonisoft/now-sdk-ext-core'

/** A path of column names, dot-walked or not: `caller_id.department.name`. */
const PATH = /^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)*$/
const LEADING = /^[a-z0-9_.]+/
/**
 * What may follow the field name of a condition. The comparison characters, and the operator words, which are in
 * capitals. A capital that starts no operator is more likely a column name with a capital in it, so it is not read.
 */
const OPERATOR = new RegExp('^(?:[=!<>]|NOT ?LIKE|NOT ?IN|NOTON|NSAMEAS|LIKE|STARTSWITH|ENDSWITH|IN|ISEMPTY|ISNOTEMPTY|' +
  'ANYTHING|EMPTYSTRING|BETWEEN|SAMEAS|GT_FIELD|LT_FIELD|GT_OR_EQUALS_FIELD|LT_OR_EQUALS_FIELD|DATEPART|RELATIVE|' +
  'VALCHANGES|CHANGESFROM|CHANGESTO|MORETHAN|LESSTHAN|DYNAMIC|ON|INSTANCEOF|SINCE)')
const SORT = /^(?:ORDERBYDESC|ORDERBY|GROUPBY)(.*)$/s

/** The conditions of an encoded query, split on `^`. `^^` is a caret inside a value. */
export function conditions(query: string): string[] {
  const parts: string[] = []
  let current = ''
  for (let index = 0; index < query.length; index++) {
    const character = query[index]
    if (character !== '^') {
      current += character
      continue
    }

    if (query[index + 1] === '^') {
      current += '^'
      index++
      continue
    }

    parts.push(current)
    current = ''
  }

  parts.push(current)
  return parts
}

/** The field each condition of the query names, once each, and the conditions whose field could not be read. */
export function queryFields(query: string | undefined): {fields: string[]; unread: string[]} {
  const fields: string[] = []
  const unread: string[] = []
  const add = (field: string): void => {
    if (!fields.includes(field)) fields.push(field)
  }

  for (const raw of conditions(query ?? '')) {
    const condition = raw.trim()
    if (condition === '' || condition === 'EQ') continue
    const sort = SORT.exec(condition)
    if (sort) {
      const field = sort[1].trim()
      if (PATH.test(field)) add(field)
      else unread.push(condition)
      continue
    }

    // ^OR and ^NQ join the condition that follows to the one before.
    const body = /^(?:OR|NQ)/.test(condition) ? condition.slice(2) : condition
    const field = LEADING.exec(body)?.[0] ?? ''
    if (PATH.test(field) && OPERATOR.test(body.slice(field.length))) add(field)
    else unread.push(condition)
  }

  return {fields, unread}
}

/** A comma-separated list of fields, as --fields and the aggregate flags take them. */
export function fieldList(values: Array<string | undefined> | string | undefined): string[] {
  const list = Array.isArray(values) ? values : [values]
  return list.flatMap(value => (value ?? '').split(',')).map(field => field.trim()).filter(Boolean)
}

export interface UnknownField {
  /** The segment the table does not have. */
  field: string
  /** The whole name as given: `caller_id.departmnt`. */
  path: string
  suggestion?: string
  /** The table that has no such column. */
  table: string
}

export interface FieldCheck {
  /** Names that were not checked, each with the reason. */
  notChecked: string[]
  /** Set when the columns of the table itself could not be read: nothing was checked. */
  schemaError?: string
  /** The tables whose columns were read, the table first. */
  tablesRead: string[]
  unknown: UnknownField[]
}

/** The columns a record of a table has. */
export type ColumnReader = (table: string) => Promise<EffectiveSchemaResult>

/** One EffectiveSchema for every table the check reads, so a read two tables share is made once. */
export function schemaReader(instance: ServiceNowInstance): ColumnReader {
  const schema = new EffectiveSchema(instance)
  // Inactive columns too: refusing a column the database still has would be a false refusal.
  return table => schema.read(table, {includeInactive: true, inlineChoices: 0})
}

/** The edit distance of two names, a swap of two neighbouring letters counted as one edit. */
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({length: a.length + 1}, (_, i) => Array.from({length: b.length + 1}, (_, j) => (i === 0 ? j : j === 0 ? i : 0)))
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }

  return d[a.length][b.length]
}

/** The column the caller most likely meant: one that starts with the name or that it starts with, or one a typo away. */
export function nearestColumn(name: string, columns: string[]): string | undefined {
  let best: undefined | {column: string; score: number}
  for (const column of columns) {
    const prefix = name.length >= 3 && (column.startsWith(name) || name.startsWith(column)) && column.length >= 3
    const typo = distance(name, column)
    const score = prefix ? Math.abs(column.length - name.length) / 100 : typo <= Math.max(1, Math.floor(name.length / 3)) ? typo : Number.POSITIVE_INFINITY
    if (score !== Number.POSITIVE_INFINITY && (best === undefined || score < best.score)) best = {column, score}
  }

  return best?.column
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error)).replace(/\.$/, '')

/** Each name looked up on the table, a dot-walk segment by segment along the reference of each column. */
export async function checkFields(table: string, names: string[], read: ColumnReader): Promise<FieldCheck> {
  const loaded = new Map<string, Promise<Map<string, EffectiveColumn>>>()
  const tablesRead: string[] = []
  const columnsOf = (name: string): Promise<Map<string, EffectiveColumn>> => {
    let pending = loaded.get(name)
    if (pending === undefined) {
      tablesRead.push(name)
      pending = read(name).then(result => {
        // Without the whole dictionary a column that is missing may only be unread.
        if (result.warnings.some(warning => warning.sourceTable === 'sys_dictionary')) {
          throw new Error(`the column list of ${name} is incomplete`)
        }

        return new Map(result.columns.map(column => [column.name, column]))
      })
      loaded.set(name, pending)
    }

    return pending
  }

  const check: FieldCheck = {notChecked: [], tablesRead, unknown: []}
  try {
    await columnsOf(table)
  } catch (error) {
    if (isPolicyRefusal(error)) throw error
    check.schemaError = reason(error)
    return check
  }

  for (const path of names) {
    const segments = path.split('.')
    let current = table
    for (const [index, segment] of segments.entries()) {
      let columns: Map<string, EffectiveColumn>
      try {
        // eslint-disable-next-line no-await-in-loop
        columns = await columnsOf(current)
      } catch (error) {
        if (isPolicyRefusal(error)) throw error
        check.notChecked.push(`${path}: the columns of ${current} could not be read (${reason(error)})`)
        break
      }

      const column = columns.get(segment)
      if (column === undefined) {
        // Not dictionary columns, but names a query can use: the variables of a catalog item, and ref_<table>,
        // which reads a field of a table that extends the reference.
        if ((index === 0 && segment === 'variables') || segment.startsWith('ref_')) {
          check.notChecked.push(`${path}: ${segment} is not a column of ${current}, and may be a name the instance accepts in a query`)
        } else {
          const suggestion = nearestColumn(segment, [...columns.keys()])
          check.unknown.push({field: segment, path, table: current, ...(suggestion ? {suggestion} : {})})
        }

        break
      }

      if (index === segments.length - 1) break
      if (!column.reference) {
        check.notChecked.push(`${path}: ${segment} on ${current} is not a reference column, so what follows it was not checked`)
        break
      }

      current = column.reference
    }
  }

  return check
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
