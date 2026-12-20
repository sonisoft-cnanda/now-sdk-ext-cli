import {describe, expect, it} from '@jest/globals'
import type {EffectiveSchemaResult} from '@sonisoft/now-sdk-ext-core'

import {toSchemaDocument} from '../../src/common/effective-schema.js'

const result: EffectiveSchemaResult = {
  ancestors: [{label: 'Task', name: 'task', sysId: 'b'.repeat(32)}],
  columns: [
    {active: true, definedOn: 'incident', inherited: false, label: 'Caller', mandatory: true, maxLength: 32, name: 'caller_id', readOnly: false, reference: 'sys_user', system: false, type: 'reference'},
    {active: true, choices: {allowsNone: true, count: 2, kind: 'dropdown', table: 'incident', values: [{label: 'New', value: '1'}, {label: 'Resolved', value: '6'}]}, default: {dynamic: false, from: 'incident', source: 'override', value: '1'},
      definedOn: 'task', inherited: true, label: 'State', mandatory: false, name: 'state', overriddenOn: 'incident', readOnly: false, system: false, type: 'integer'},
    {active: true, default: {dynamic: true, from: 'task', source: 'dictionary', value: 'javascript:getNextObjNumberPadded();'}, definedOn: 'task', inherited: true, label: 'Number', mandatory: false, name: 'number', readOnly: true, system: false, type: 'string'},
  ],
  counts: {byTable: [{count: 1, inherited: false, table: 'incident'}, {count: 2, inherited: true, table: 'task'}], mandatory: 1, reference: 1, system: 0, total: 3, withChoices: 1},
  status: 'complete',
  table: {label: 'Incident', name: 'incident', sysId: 'a'.repeat(32)},
  warnings: [],
}

describe('toSchemaDocument', () => {
  it('keeps the keys nex schema --json always had', () => {
    const document = toSchemaDocument(result)
    expect(document).toMatchObject({label: 'Incident', table: 'incident'})
    expect(document.fields[0]).toMatchObject({internalType: 'reference', label: 'Caller', mandatory: true, maxLength: 32, name: 'caller_id', readOnly: false, referenceTable: 'sys_user'})
  })

  it('names the parent table, not its sys_id', () => {
    expect(toSchemaDocument(result).superClass).toBe('task')
    expect(toSchemaDocument({...result, ancestors: []}).superClass).toBeUndefined()
  })

  it('adds where each column is defined, its choices and what overrode it', () => {
    const state = toSchemaDocument(result).fields[1]
    expect(state).toMatchObject({choices: {count: 2, table: 'incident'}, defaultValue: '1', definedOn: 'task', inherited: true, overriddenOn: 'incident'})
  })

  it('does not present a script default as a value', () => {
    const number = toSchemaDocument(result).fields[2]
    expect(number.defaultValue).toBeUndefined()
    expect(number.default).toMatchObject({dynamic: true})
  })

  it('gives a length of 0 where the instance has none, as before', () => {
    expect(toSchemaDocument(result).fields[1].maxLength).toBe(0)
  })
})
