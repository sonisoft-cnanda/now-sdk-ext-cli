import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'
import * as core from '@sonisoft/now-sdk-ext-core'
import {EffectiveSchema, FieldBehavior, SchemaDiscovery} from '@sonisoft/now-sdk-ext-core'

import CheckFields from '../../../src/commands/behavior/check-fields.js'
import {Field} from '../../../src/commands/schema/field.js'
import {cli} from '../../test_utils/authenticated-cli.js'

import type {ColumnReport as ColumnDiagnostic, KeysReport as KeysDiagnostic} from '../../../src/common/schema-evidence.js'

const {SchemaDiagnostics} = core as unknown as {SchemaDiagnostics: {prototype: {
  explainColumn(table: string, field: string): Promise<ColumnDiagnostic>
  inspectKeys(table: string, fields: string[]): Promise<KeysDiagnostic>
}}}
const args = ['--table', 'incident', '--field', 'state', '--evidence']
const check = ['incident', '--evidence', '--data', '{"state":"VALUE_CANARY"}']
const hierarchy = {id: 'h', relation: 'sys_db_object', seen: 1, coverage: 'complete'} as const
const inventory = {coverage: 'complete' as const, seen: 2, total: 2, stop: 'count' as const, pages: 1, gaps: [], unavailableFields: []}
const dictionary = {...inventory, id: 'd', relation: 'sys_dictionary'} as const
const column = (): ColumnDiagnostic => ({
  result: {
    selected: {basis: 'derived', from: 'dr1', rule: 'nearest-active', dependsOn: ['h', 'd']},
    origin: {basis: 'derived', from: 'dr1', rule: 'furthest-active', dependsOn: ['h', 'd']},
    settings: {
      mandatory: {basis: 'observed', from: 'or1', value: true}, readOnly: {basis: 'unknown', reason: 'flag-unknown'},
      default: {basis: 'observed', from: 'dr1', value: 'configured'}, reference: {basis: 'observed', from: 'dr1', value: null},
    },
  },
  evidence: {
    version: 1, kind: 'field', delivery: {state: 'full'}, scope: {table: 'incident', visibility: 'caller', field: 'state', includeInactive: false},
    hierarchy: {names: ['incident', 'task'], root: 'task', edges: [{child: 'incident', parent: 'task', parentRef: 't2', rowRef: 't2'}]},
    definitions: [{row: 'dr1', table: 'task', active: true}],
    overrides: [{row: 'or1', table: 'incident', mandatory: true, default: false, readOnly: 'unknown'}],
    sources: [{...hierarchy, seen: 2}, {...dictionary, seen: 1, total: 1}, {...inventory, seen: 1, total: 1, id: 'o', relation: 'sys_dictionary_override', coverage: 'partial', gaps: ['field-unavailable'], unavailableFields: ['override_read_only']}],
  },
})
const keys = (): KeysDiagnostic => ({
  result: {decisions: [{field: 'state', membership: 'present', basis: 'observed', from: 'r1'}], omitted: {budget: 0, unsafe: 0}},
  evidence: {
    version: 1, kind: 'keys', delivery: {state: 'full'}, scope: {table: 'incident', visibility: 'caller', tables: ['incident']},
    decisions: [{field: 'state', dependsOn: ['h', 'd'], observations: [{row: 'r1', owner: 'incident', active: true}]}],
    sources: [hierarchy, dictionary], eligibleNames: 2, gaps: [],
  },
})

beforeEach(() => {
  process.exitCode = undefined
  jest.spyOn(EffectiveSchema.prototype, 'read').mockRejectedValue(new Error('legacy'))
  jest.spyOn(SchemaDiscovery.prototype, 'explainField').mockRejectedValue(new Error('legacy'))
  jest.spyOn(FieldBehavior.prototype, 'checkFields').mockRejectedValue(new Error('legacy'))
})
afterEach(() => {
  expect(EffectiveSchema.prototype.read).not.toHaveBeenCalled()
  expect(SchemaDiscovery.prototype.explainField).not.toHaveBeenCalled()
  expect(FieldBehavior.prototype.checkFields).not.toHaveBeenCalled()
  jest.restoreAllMocks()
  process.exitCode = undefined
})

const withDiagnostics = SchemaDiagnostics ? describe : describe.skip
withDiagnostics('read-only schema evidence', () => {
  it.each([true, false])('renders the single verified explanation (JSON: %s)', async json => {
    const read = jest.spyOn(SchemaDiagnostics.prototype, 'explainColumn').mockResolvedValue(column())
    const {stdout, error} = await cli(Field, [...args, ...(json ? ['--json'] : [])])
    expect(error).toBeUndefined()
    expect(read.mock.calls).toEqual([['incident', 'state']])
    expect(process.exitCode ?? 0).toBe(0)
    if (json) expect(JSON.parse(stdout)).toStrictEqual(column())
    else {
      expect(stdout).toContain('mandatory: true from incident (or1)')
      expect(stdout).toContain('readOnly: unknown (flag-unknown)')
      expect(stdout).toContain('sys_dictionary_override: partial')
    }
  })

  it.each(['present', 'absent-in-scope', 'unknown', 'budget', 'unsafe'])('retains the pair and exit in both modes: %s', async outcome => {
    const report = keys()
    const argv = [...check]
    if (outcome === 'unsafe' || outcome === 'budget') {
      argv[3] = outcome === 'unsafe' ? '{"state":null,"RAW CANARY":1}' : '{"state":null,"other":1}'
      report.result.omitted[outcome] = 1
      report.evidence.delivery = {state: 'reduced', omitted: [{section: 'decisions', count: 1, reason: outcome === 'unsafe' ? 'redaction' : 'budget'}]}
    } else if (outcome !== 'present') {
      report.evidence.decisions[0].observations = []
      if (outcome === 'unknown') report.evidence.gaps = ['conflict']
      report.result.decisions[0] = outcome === 'unknown' ? {field: 'state', membership: 'unknown', basis: 'unknown', reason: 'unverified-inventory'} :
        {field: 'state', membership: 'absent-in-scope', basis: 'derived', rule: 'no-eligible-name'}
    }

    const read = jest.spyOn(SchemaDiagnostics.prototype, 'inspectKeys').mockResolvedValue(report)
    for (const json of [true, false]) {
      process.exitCode = undefined
      read.mockClear()
      const {stdout, stderr, error} = await cli(CheckFields, [...argv, ...(json ? ['--json'] : [])])
      expect(error).toBeUndefined()
      expect(read.mock.calls).toEqual([['incident', Object.keys(JSON.parse(argv[3]))]])
      expect(process.exitCode ?? 0).toBe(outcome === 'present' ? 0 : 1)
      expect(stdout + stderr).not.toMatch(/CANARY|All fields exist/)
      if (json) expect(JSON.parse(stdout)).toStrictEqual(report)
      else {
        expect(stdout).toContain('Names only')
        expect(stdout).toContain(({unsafe: 'Omitted:', budget: 'Omitted:', 'absent-in-scope': 'absent in scope'} as Record<string, string>)[outcome] ?? outcome)
      }
    }
  })

  it.each(['{}', '{"private_key":"CANARY"}'])('does not pass unchecked input %s', async data => {
    const {stdout} = await cli(CheckFields, ['incident', '--evidence', '--json', '--data', data])
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(stdout).result.decisions).toEqual([])
    expect(stdout).not.toMatch(/private_key|CANARY/)
  })

  it('uses Core omission counts for unsafe-only input without a dictionary scan', async () => {
    const {stdout} = await cli(CheckFields, ['incident', '--evidence', '--json', '--data', '{"__proto__":1,"password":"CANARY"}'])
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(stdout).result).toEqual({decisions: [], omitted: {budget: 0, unsafe: 2}})
    expect(stdout).not.toMatch(/password|proto|CANARY/)
  })

  it.each(['version', 'scope', 'witness', 'extra', 'nearer definition', 'unknown definition', 'ignored override', 'unknown switch', 'origin override', 'tied override'])('rejects malformed %s without exposing the report', async defect => {
    const report = column()
    const e = report.evidence
    if (defect.endsWith('definition')) {
      Object.assign(e.sources[1], {seen: 2, total: 2})
      e.definitions.push({row: 'dr2', table: 'incident', active: defect === 'nearer definition' ? true : 'unknown'})
    }
    if (defect === 'ignored override') e.overrides[0].default = true
    if (defect === 'unknown switch') e.overrides[0].default = 'unknown'
    if (defect === 'origin override') e.overrides[0].table = 'task'
    if (defect === 'tied override') {
      Object.assign(e.sources[2], {seen: 2, total: 2})
      e.overrides.push({...e.overrides[0], row: 'or2'})
    }
    if (defect === 'version') Object.assign(report.evidence, {version: 2})
    if (defect === 'scope') report.evidence.scope.table = 'task'
    if (defect === 'witness') report.evidence.overrides[0].mandatory = false
    if (defect === 'extra') Object.assign(report.result.settings.default, {contents: 'CANARY'})
    jest.spyOn(SchemaDiagnostics.prototype, 'explainColumn').mockResolvedValue(report)
    const {stdout, stderr} = await cli(Field, [...args, '--json'])
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(stdout).error.message).toContain('verify schema evidence')
    expect(stdout + stderr).not.toMatch(/CANARY|configured/)
  })

  it.each(['name', 'owner', 'ref', 'error'])('fails closed on a key read with a bad %s', async defect => {
    const report = keys()
    if (defect === 'name') report.evidence.decisions[0].field = 'other'
    if (defect === 'owner') report.evidence.decisions[0].observations[0].owner = 'task'
    if (defect === 'ref') report.evidence.decisions[0].observations[0].row = 'r2'
    const read = jest.spyOn(SchemaDiagnostics.prototype, 'inspectKeys').mockResolvedValue(report)
    if (defect === 'error') read.mockRejectedValue(new Error('CANARY'))
    const {stdout, stderr} = await cli(CheckFields, [...check, '--json', '--log-level', 'debug'])
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(stdout).error.message).toContain('verify schema evidence')
    expect(stdout + stderr).not.toMatch(/CANARY|observations/)
  })

})

describe('mixed installs', () => {
  it('refuses missing Core capability before dispatch', async () => {
    const proto = SchemaDiagnostics?.prototype ?? {}
    const method = proto.inspectKeys
    try {
      Object.assign(proto, {inspectKeys: undefined})
      const {stdout} = await cli(CheckFields, [...check, '--json'])
      expect(process.exitCode).toBe(1)
      expect(JSON.parse(stdout).error.message).toContain('Upgrade Core')
    } finally {
      proto.inspectKeys = method
    }
  })
})
