import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {ChoiceWriter, EffectiveSchema, type EffectiveSchemaResult, FieldBehavior, SchemaDiscovery} from '@sonisoft/now-sdk-ext-core'

import CheckFields from '../../../src/commands/behavior/check-fields.js'
import ChoiceGet from '../../../src/commands/metadata/choice/get.js'
import {Field} from '../../../src/commands/schema/field.js'
import {cli} from '../../test_utils/authenticated-cli.js'

const id = 'a'.repeat(32)
const values = [{label: 'New', value: '1'}, {label: 'Resolved', value: '6'}]
const schema: EffectiveSchemaResult = {
  ancestors: [{name: 'task', label: 'Task', sysId: 'b'.repeat(32)}],
  columns: [{active: true, definedOn: 'task', inherited: true, label: 'State', mandatory: false, name: 'state', readOnly: false, system: false, type: 'integer',
    choices: {count: 2, table: 'incident', values, kind: 'dropdown', allowsNone: true}, overriddenOn: 'incident', hint: 'Select a state',
    default: {dynamic: false, from: 'incident', source: 'override', value: '1'}}],
  counts: {byTable: [], mandatory: 0, reference: 0, system: 0, total: 1, withChoices: 1},
  status: 'complete', table: {label: 'Incident', name: 'incident', sysId: id}, warnings: [],
}

beforeEach(() => { process.exitCode = undefined })
afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
})

describe('schema field legacy output', () => {
  const args = ['--table', 'incident', '--field', 'state']
  beforeEach(() => {
    jest.spyOn(EffectiveSchema.prototype, 'read').mockResolvedValue(schema)
    jest.spyOn(SchemaDiscovery.prototype, 'explainField').mockResolvedValue({comments: 'From task', help: 'Not projected'} as Awaited<ReturnType<SchemaDiscovery['explainField']>>)
  })

  it('prints one flat JSON document with the inherited definition and local choices', async () => {
    const {stdout, error} = await cli(Field, [...args, '--json'])
    expect(error).toBeUndefined()
    expect(process.exitCode ?? 0).toBe(0)
    expect(EffectiveSchema.prototype.read).toHaveBeenCalledWith('incident', {inlineChoices: 5000})
    expect(SchemaDiscovery.prototype.explainField).toHaveBeenCalledWith('task', 'state')
    expect(JSON.parse(stdout)).toStrictEqual({field: 'state', table: 'incident', definedOn: 'task', inherited: true, label: 'State', type: 'integer',
      maxLength: 0, mandatory: false, readOnly: false, default: {dynamic: false, from: 'incident', source: 'override', value: '1'},
      overriddenOn: 'incident', hint: 'Select a state', comments: 'From task', choiceCount: 2, choices: values, choicesFrom: 'incident'})
  })

  it('keeps the progress line and choice table in text only', async () => {
    const {stdout, error} = await cli(Field, args)
    expect(error).toBeUndefined()
    expect(process.exitCode ?? 0).toBe(0)
    const rule = '  ' + '─'.repeat(50)
    expect(stdout).toBe(['Explaining field "state" on table "incident"', '', 'Field Details: State', '  Field:        state', '  Table:        incident',
      '  Defined on:   task (inherited)', '  Label:        State', '  Type:         integer', '  Max Length:   0', '  Mandatory:    false', '  Read Only:    false',
      '', "  Choices (2), incident's own list:", rule, '  Label                    Value', rule, '  New                      1', '  Resolved                 6', rule, ''].join('\n'))
  })

  it('fails rather than returning an empty definition for an unknown field', async () => {
    const {error} = await cli(Field, ['--table', 'incident', '--field', 'stat'])
    expect(error).toMatchObject({message: 'Table incident has no column "stat", on itself or on the tables it extends.', oclif: {exit: 1}})
    expect(SchemaDiscovery.prototype.explainField).not.toHaveBeenCalled()
  })
})

describe('behavior check-fields legacy output', () => {
  const table = 'sys_ui_policy'
  it.each([
    {data: {active: false}, unknown: [], displayConditions: [], exit: 0, text: 'All fields exist.\n'},
    {data: {activ: false}, unknown: [{name: 'activ', suggestions: ['active']}], displayConditions: [], exit: 1, text: 'activ: sys_ui_policy has no such field; did you mean active?\n'},
    {data: {conditions: 'Active is true'}, unknown: [], displayConditions: ['conditions'], exit: 1, text: 'conditions: this is the text of a condition, not an encoded query\n'},
  ])('returns findings, not an error envelope, for $data (exit $exit)', async ({data, unknown, displayConditions, exit, text}) => {
    const check = jest.spyOn(FieldBehavior.prototype, 'checkFields').mockResolvedValue({table, unknown, displayConditions})
    for (const json of [false, true]) {
      process.exitCode = undefined
      const {stdout, stderr, error} = await cli(CheckFields, [table, '--data', JSON.stringify(data), ...(json ? ['--json'] : [])])
      expect(error).toBeUndefined()
      expect(stderr).toBe('')
      expect(process.exitCode ?? 0).toBe(exit)
      expect(check).toHaveBeenLastCalledWith(table, data)
      if (json) expect(JSON.parse(stdout)).toStrictEqual({table, unknown, displayConditions})
      else expect(stdout).toBe(text)
    }
  })
})

describe('metadata choice get legacy output', () => {
  const list = {table: 'incident', element: 'state', language: 'fr', column: {table: 'task', type: 'integer', choice: '1', scope: 'global'},
    choiceSet: {sysId: id, scope: 'global', updateName: 'sys_choice_incident_state'}, choices: [
      {value: '0', label: 'Nouveau', sequence: 0, inactive: false, hint: 'Premier', dependentValue: '', language: 'fr', sysId: 'b'.repeat(32)},
      {value: '6', label: 'Résolu', inactive: true, hint: '', dependentValue: 'parent', language: 'fr', sysId: 'c'.repeat(32)},
    ]}
  it.each([false, true])('preserves list order, inactive and dependent values (json: %s)', async json => {
    const raw = {...list, choices: list.choices.map(choice => ({...choice, extra: 'not projected'}))}
    const get = jest.spyOn(ChoiceWriter.prototype, 'getChoices').mockResolvedValue(raw)
    const {stdout, stderr, error} = await cli(ChoiceGet, ['--table', 'incident', '--column', 'state', '--language', 'fr', ...(json ? ['--json'] : [])])
    expect(error).toBeUndefined()
    expect(stderr).toBe('')
    expect(process.exitCode ?? 0).toBe(0)
    expect(get).toHaveBeenCalledWith('incident', 'state', {language: 'fr'})
    if (json) expect(JSON.parse(stdout)).toStrictEqual(list)
    else expect(stdout).toBe(['Choice list: incident.state (fr), 2 choice(s)', 'Column: task.state (integer); Choice: dropdown with -- None --; column scope: global',
      `Choice set: ${id}; scope: global (change it with --scope global); update name: sys_choice_incident_state`,
      '      0  "0" "Nouveau"', '      -  "6" "Résolu" (inactive) [depends on "parent"]', ''].join('\n'))
  })
})
