/**
 * The fields of an encoded query, and the check of each against the columns a record of the table has (NSE-6).
 *
 * The schemas are core's EffectiveSchemaResult (TableModels.d.ts). The request count is measured on core's real
 * EffectiveSchema, with TableAPIRequest.get answered here: nothing contacts an instance.
 */
import {afterEach, describe, expect, it, jest} from '@jest/globals'
import {EffectiveSchema, type EffectiveColumn, type EffectiveSchemaResult, type IHttpResponse, type ServiceNowInstance, TableAPIRequest} from '@sonisoft/now-sdk-ext-core'

import {checkFields, conditions, fieldList, nearestColumn, queryFields, referenceText, schemaReader, validateFields} from '../../src/common/query-fields.js'

type Failure = Error & {code?: string; oclif?: {exit?: number}; suggestions?: string[]}

const column = (name: string, definedOn: string, reference?: string): EffectiveColumn => ({
  active: true, definedOn, inherited: definedOn !== 'incident', label: name, mandatory: false, name, readOnly: false,
  ...(reference ? {reference} : {}), system: name.startsWith('sys_'), type: reference ? 'reference' : 'string',
})

function schema(table: string, columns: EffectiveColumn[], warnings: EffectiveSchemaResult['warnings'] = []): EffectiveSchemaResult {
  return {
    ancestors: [],
    columns,
    counts: {byTable: [{count: columns.length, inherited: false, table}], mandatory: 0, reference: columns.filter(c => c.reference).length, system: 0, total: columns.length, withChoices: 0},
    status: warnings.length ? 'partial' : 'complete',
    table: {label: table, name: table, sysId: 'a'.repeat(32)},
    warnings,
  }
}

const schemas: Record<string, EffectiveSchemaResult> = {
  cmn_department: schema('cmn_department', [column('name', 'cmn_department'), column('sys_id', 'cmn_department')]),
  incident: schema('incident', [
    column('caller_id', 'incident', 'sys_user'), column('active', 'task'), column('number', 'task'), column('priority', 'task'),
    column('short_description', 'task'), column('sys_created_on', 'task'), column('sys_id', 'task'), column('work_notes', 'task'),
  ]),
  sys_decision_question: schema('sys_decision_question', [column('decision_table', 'sys_decision_question', 'sys_decision'), column('sys_id', 'sys_decision_question')]),
  sys_user: schema('sys_user', [column('department', 'sys_user', 'cmn_department'), column('email', 'sys_user'), column('sys_id', 'sys_user')]),
}

const reader = (): jest.Mock<(table: string) => Promise<EffectiveSchemaResult>> =>
  jest.fn(async (table: string) => {
    if (schemas[table]) return schemas[table]
    throw new Error(`Table ${table} was not found, or this user cannot read its definition.`)
  })

describe('queryFields', () => {
  it.each([
    ['active=true', ['active']],
    ['active=true^priority=1^ORpriority=2', ['active', 'priority']],
    ['active=true^NQnumberSTARTSWITHINC^EQ', ['active', 'number']],
    ['short_descriptionLIKEemail^ORDERBYDESCsys_created_on', ['short_description', 'sys_created_on']],
    ['ORDERBYnumber^GROUPBYpriority', ['number', 'priority']],
    ['priorityIN1,2^stateNOT IN6,7^caller_idISEMPTY^work_notesISNOTEMPTY^numberNOT LIKEx', ['priority', 'state', 'caller_id', 'work_notes', 'number']],
    ['priority>=2^priority!=4^sys_created_on<2024-01-01', ['priority', 'sys_created_on']],
    ['sys_created_onBETWEENjavascript:gs.daysAgoStart(3)@javascript:gs.daysAgoEnd(0)', ['sys_created_on']],
    ['sys_created_onRELATIVEGT@hour@ago@3^priorityVALCHANGES', ['sys_created_on', 'priority']],
    ['caller_id.department.name=IT^caller_id.email=a@b.c', ['caller_id.department.name', 'caller_id.email']],
    ['sys_created_on>=javascript:gs.minutesAgo(15)', ['sys_created_on']],
    // What nex query syslog sends: the window, the level, the caller's query and the order.
    ['sys_created_on>=2026-12-21 02:45:00^level=2^sourceLIKEincident^ORDERBYDESCsys_created_on', ['sys_created_on', 'level', 'source']],
    ['', []],
  ])('%j names %j', (query, fields) => {
    expect(queryFields(query)).toEqual({fields, unread: []})
  })

  it('reads ^^ as a caret in a value, not as the start of a condition', () => {
    expect(conditions('short_description=a^^b^active=true')).toEqual(['short_description=a^b', 'active=true'])
    expect(queryFields('short_description=a^^decision=1^active=true')).toEqual({fields: ['short_description', 'active'], unread: []})
  })

  it.each([
    '123TEXTQUERY321=email',
    'IR_AND_OR_QUERY=email',
    'Active=true',
    'u_myField=1',
    'justtext',
    'ORDERBY',
  ])('does not take a field out of %j, and says it could not read it', query => {
    expect(queryFields(query)).toEqual({fields: [], unread: [query]})
  })

  it('splits the field flags on commas, across repeated flags', () => {
    expect(fieldList(['number, state', 'priority'])).toEqual(['number', 'state', 'priority'])
    expect(fieldList('number,,caller_id.email ')).toEqual(['number', 'caller_id.email'])
    expect(fieldList(undefined)).toEqual([])
  })
})

describe('nearestColumn', () => {
  it('finds the column a name starts, and one a typo away', () => {
    expect(nearestColumn('decision', ['decision_table', 'sys_id'])).toBe('decision_table')
    expect(nearestColumn('priorty', ['priority', 'state'])).toBe('priority')
    expect(nearestColumn('zzz', ['priority', 'state'])).toBeUndefined()
  })
})

describe('checkFields', () => {
  it('finds a field the table does not have, with the column meant', async () => {
    const check = await checkFields('sys_decision_question', ['decision'], reader())
    expect(check.unknown).toEqual([{field: 'decision', path: 'decision', suggestion: 'decision_table', table: 'sys_decision_question'}])
  })

  it('accepts inherited and sys_ columns, which come from the schema', async () => {
    const check = await checkFields('incident', ['number', 'sys_created_on', 'sys_id', 'caller_id'], reader())
    expect(check).toEqual({notChecked: [], tablesRead: ['incident'], unknown: []})
  })

  it('follows a dot-walk along the reference of each column, reading each table once', async () => {
    const read = reader()
    const check = await checkFields('incident', ['caller_id.department.name', 'caller_id.email', 'caller_id.departmnt'], read)
    expect(check.unknown).toEqual([{field: 'departmnt', path: 'caller_id.departmnt', suggestion: 'department', table: 'sys_user'}])
    expect(read.mock.calls.map(call => call[0])).toEqual(['incident', 'sys_user', 'cmn_department'])
  })

  it('does not refuse a walk through a column that is not a reference, or a table it cannot read', async () => {
    const check = await checkFields('incident', ['number.length', 'variables.abc', 'ref_incident.priority'], reader())
    expect(check.unknown).toEqual([])
    expect(check.notChecked).toHaveLength(3)
    expect(check.notChecked[0]).toContain('number on incident is not a reference column')

    const missing = await checkFields('sys_decision_question', ['decision_table.name'], reader())
    expect(missing.unknown).toEqual([])
    expect(missing.notChecked[0]).toContain('the columns of sys_decision could not be read')
  })

  it('reports the table as not checked when its columns cannot be read, and leaves a missing one open when they are incomplete', async () => {
    expect((await checkFields('u_missing', ['a'], reader())).schemaError).toContain('Table u_missing was not found')
    const partial = jest.fn(async () => schema('incident', [], [{code: 'truncated', message: 'More than 20000 dictionary entries', sourceTable: 'sys_dictionary'}]))
    const check = await checkFields('incident', ['a'], partial)
    expect(check.unknown).toEqual([])
    expect(check.notChecked[0]).toContain('not among the columns of incident that could be read')
  })
})

describe('validateFields', () => {
  const lines: string[] = []
  const write = (line: string): void => { lines.push(line) }
  afterEach(() => { lines.length = 0 })

  it('fails with exit 1 and the message the story asks for', async () => {
    const error = await validateFields(reader(), {bin: 'nex', query: 'decision=abc', table: 'sys_decision_question'}, write).catch(error_ => error_ as Failure)
    expect((error as Failure).message).toBe("unknown field 'decision' on sys_decision_question (did you mean decision_table?)")
    expect((error as Failure).oclif?.exit).toBe(1)
    expect((error as Failure).code).toBe('unknown_field')
    expect((error as Failure).suggestions?.join('\n')).toContain('--no-validate')
  })

  it('reads nothing when there is nothing to check', async () => {
    const read = reader()
    expect(await validateFields(read, {bin: 'nex', table: 'incident'}, write)).toBeUndefined()
    expect(read).not.toHaveBeenCalled()
  })

  it('says on stderr what it did not check, and lets the query go', async () => {
    await validateFields(reader(), {bin: 'nex', query: '123TEXTQUERY321=email^active=true', table: 'incident'}, write)
    expect(lines).toEqual(["Not checked: condition '123TEXTQUERY321=email': its field could not be read from it."])
    lines.length = 0
    await validateFields(reader(), {bin: 'nex', query: 'active=true', table: 'u_missing'}, write)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^Fields not checked: the columns of u_missing could not be read \(.*\)\. The query was sent as given\.$/)
  })

  it('refuses what it could not check when the check is strict, and says why', async () => {
    for (const request of [{query: 'active=true', table: 'u_missing'}, {query: '123TEXTQUERY321=x', table: 'incident'}]) {
      // eslint-disable-next-line no-await-in-loop
      const error = await validateFields(reader(), {bin: 'nex', ...request, strict: {action: 'bulk delete'}}, write).catch(error_ => error_ as Failure)
      expect((error as Failure).message).toMatch(/^The fields of --query were not all checked, so bulk delete was not started: /)
      expect((error as Failure).oclif?.exit).toBe(1)
      expect((error as Failure).suggestions?.[0]).toContain('bulk delete would reach records the query was not meant to match')
    }

    expect(lines).toEqual([])
  })
})

describe('the cost of the check, in requests', () => {
  const I = '1'.repeat(32)
  const T = '2'.repeat(32)
  const U = '3'.repeat(32)
  const rows: Record<string, Array<Record<string, string>>> = {
    'sys_db_object name=incident': [{label: 'Incident', name: 'incident', super_class: T, sys_id: I}],
    'sys_db_object name=sys_user': [{label: 'User', name: 'sys_user', super_class: '', sys_id: U}],
    [`sys_db_object sys_id=${T}`]: [{label: 'Task', name: 'task', super_class: '', sys_id: T}],
    'sys_dictionary incident,task': [
      {active: 'true', element: 'caller_id', internal_type: 'reference', name: 'incident', reference: 'sys_user', sys_id: '4'.repeat(32)},
      {active: 'true', element: 'number', internal_type: 'string', name: 'task', sys_id: '5'.repeat(32)},
      {active: 'true', element: 'sys_id', internal_type: 'GUID', name: 'task', sys_id: '6'.repeat(32)},
    ],
    'sys_dictionary sys_user': [{active: 'true', element: 'email', internal_type: 'email', name: 'sys_user', sys_id: '7'.repeat(32)}],
  }

  function answer(): jest.SpiedFunction<TableAPIRequest['get']> {
    return jest.spyOn(TableAPIRequest.prototype, 'get').mockImplementation(async (table: string, query: unknown) => {
      const encoded = String((query as {sysparm_query?: string}).sysparm_query ?? '')
      const key = table === 'sys_dictionary' ? `sys_dictionary ${/^nameIN([^^]*)/.exec(encoded)?.[1]}` : `${table} ${encoded}`
      const result = rows[key] ?? []
      return {bodyObject: {result}, config: {}, data: {result}, headers: {}, status: 200, statusText: 'OK'} as IHttpResponse<never>
    })
  }

  afterEach(() => { jest.restoreAllMocks() })

  it('makes exactly the requests one EffectiveSchema read makes, and one more set per table a dot-walk reaches', async () => {
    const get = answer()
    await new EffectiveSchema({} as ServiceNowInstance).read('incident')
    const schemaRead = get.mock.calls.length
    // The hierarchy (incident, task), the dictionary, overrides, labels and choices.
    expect(schemaRead).toBe(6)

    get.mockClear()
    const check = await validateFields(schemaReader({} as ServiceNowInstance), {bin: 'nex', fields: ['number'], query: 'caller_id=x^sys_id!=y', table: 'incident'})
    expect(check?.unknown).toEqual([])
    expect(get.mock.calls.length).toBe(schemaRead)

    get.mockClear()
    await validateFields(schemaReader({} as ServiceNowInstance), {bin: 'nex', fields: ['caller_id.email'], query: 'number=x', table: 'incident'})
    // sys_user has no parent: one hierarchy read, the dictionary, overrides, labels, choices.
    expect(get.mock.calls.length).toBe(schemaRead + 5)
  })
})

describe('referenceText', () => {
  it('notes a reference compared with = or != and text, and names the dot-walk', async () => {
    const lines = await referenceText('incident', 'active=true^caller_id=Fred Luddy^ORcaller_id!=Abel', reader())
    expect(lines).toHaveLength(2)
    expect(lines[0]).toBe('Note: caller_id is a reference to sys_user, so \'caller_id=Fred Luddy\' compares the sys_id it stores with "Fred Luddy". ' +
      'To compare a column of the sys_user record instead, walk to it: caller_id.name=Fred Luddy (or another column of sys_user).')
  })

  it('says nothing for a sys_id, a list of them, a script, STARTSWITH or LIKE (which match the name shown), or a column that is not a reference', async () => {
    const read = reader()
    expect(await referenceText('incident', `caller_id=${'a'.repeat(32)}^caller_idIN${'a'.repeat(32)},${'b'.repeat(32)}^caller_id=javascript:gs.getUserID()^caller_idSTARTSWITHFred^caller_idLIKEFred^number=INC1`, read)).toEqual([])
    expect(await referenceText('incident', '', read)).toEqual([])
  })
})
