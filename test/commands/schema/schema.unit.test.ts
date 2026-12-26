import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { EffectiveSchemaResult, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core'

const read = jest.fn<(table: string, options?: object) => Promise<EffectiveSchemaResult>>()
const discoverTableSchema = jest.fn<(table: string, options?: object) => Promise<Record<string, unknown>>>()
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  EffectiveSchema: jest.fn().mockImplementation(() => ({ read })),
  isPolicyRefusal: () => false,
  isTableReadError: (value: unknown) => (value as {name?: string} | undefined)?.name === 'TableReadError',
  Logger: jest.fn(),
  NowStringUtil: {},
  SchemaDiscovery: jest.fn().mockImplementation(() => ({ discoverTableSchema })),
}))
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends Command {
    _logger = { error: jest.fn() }
    instance = {} as ServiceNowInstance
    async run(): Promise<void> {}
  },
}))
const { Schema: Schema } = await import('../../../src/commands/schema/index.js')

const effective: EffectiveSchemaResult = {
  ancestors: [{label: 'Task', name: 'task', sysId: 'b'.repeat(32)}],
  columns: [{active: true, definedOn: 'incident', inherited: false, label: 'Caller', mandatory: false, name: 'caller_id', readOnly: false, system: false, type: 'reference'}],
  counts: {byTable: [], mandatory: 0, reference: 1, system: 0, total: 1, withChoices: 0},
  status: 'complete', table: {label: 'Incident', name: 'incident', sysId: 'a'.repeat(32)}, warnings: [],
}
let printed: string[]

beforeEach(() => {
  jest.clearAllMocks()
  printed = []
  jest.spyOn(Schema.prototype, 'log').mockImplementation((line?: string) => { printed.push(line ?? '') })
  read.mockResolvedValue(effective)
  discoverTableSchema.mockResolvedValue({businessRules: [], fields: [], label: 'Incident', table: 'incident'})
})

describe('nex schema', () => {
  it('says how to find the name when the table is not one', async () => {
    // A label typed where a name belongs is the usual cause.
    read.mockRejectedValue(Object.assign(new Error('Table Configuration Item was not found, or this user cannot read its definition.'), {
      name: 'TableReadError', warning: {code: 'not_found', message: 'Table Configuration Item was not found, or this user cannot read its definition.', sourceTable: 'sys_db_object'},
    }))
    const { error } = await captureOutput(async () => Schema.run(['--table', 'Configuration Item']))
    expect(error?.message).toBe('Table Configuration Item was not found, or this user cannot read its definition.')
    expect((error as {suggestions?: string[]}).suggestions?.[0]).toMatch(/^Find a table by its label or part of its name: \S+ table --search "<text>"$/)
    expect((error as {oclif?: {exit?: number}}).oclif?.exit).toBe(1)
  })

  it('says when an optional section could not be read, where an empty list used to mean "none"', async () => {
    discoverTableSchema.mockResolvedValue({
      businessRules: [], fields: [], label: 'Incident', table: 'incident',
      warnings: ['Could not read the business rules of incident (sys_script, HTTP 403). None are listed: that does not mean there are none.'],
    })
    const { error } = await captureOutput(async () => Schema.run(['--table', 'incident', '--include-business-rules']))
    expect(error).toBeUndefined()
    expect(printed.join('\n')).toContain('Incomplete: Could not read the business rules of incident (sys_script, HTTP 403).')
  })

  it('carries that warning in the --json document', async () => {
    discoverTableSchema.mockResolvedValue({businessRules: [], fields: [], label: 'Incident', table: 'incident', warnings: ['Could not read the business rules of incident.']})
    const written: string[] = []
    const log = jest.spyOn(console, 'log').mockImplementation((line?: unknown) => { written.push(String(line)) })
    try {
      await captureOutput(async () => Schema.run(['--table', 'incident', '--include-business-rules', '--json']))
    } finally {
      log.mockRestore()
    }

    const document = JSON.parse(written.join('\n')) as {warnings: Array<{code: string; message: string}>}
    expect(document.warnings).toEqual([{code: 'request_failed', message: 'Could not read the business rules of incident.'}])
  })
})

describe('nex schema field', () => {
  it('says how to find the name when the table is not one', async () => {
    const { Field } = await import('../../../src/commands/schema/field.js')
    read.mockRejectedValue(Object.assign(new Error('Table u_no_table was not found, or this user cannot read its definition.'), {
      name: 'TableReadError', warning: {code: 'not_found', message: 'Table u_no_table was not found, or this user cannot read its definition.', sourceTable: 'sys_db_object'},
    }))
    jest.spyOn(Field.prototype, 'log').mockImplementation(() => {})
    const { error } = await captureOutput(async () => Field.run(['--table', 'u_no_table', '--field', 'state']))
    expect(error?.message).toBe('Table u_no_table was not found, or this user cannot read its definition.')
    expect((error as {suggestions?: string[]}).suggestions?.[0]).toMatch(/table --search "<text>"$/)
    expect((error as {oclif?: {exit?: number}}).oclif?.exit).toBe(1)
  })
})
