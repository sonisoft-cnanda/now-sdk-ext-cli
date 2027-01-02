import {afterEach, describe, expect, it, jest} from '@jest/globals'
import {type Config} from '@oclif/core'
import * as core from '@sonisoft/now-sdk-ext-core'
import {mkdtempSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

import {searchCatalogue, type CatalogueEntry} from '../../../src/help/catalogue.js'

const methods = {
  checkRows: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  listMaps: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  listRuns: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  readImportSet: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
}
const instance = {}
class FakeReader {
  constructor(arg: unknown) {expect(arg).toBe(instance)}
}
Object.assign(FakeReader.prototype, methods)
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({...core, ImportSetManager: FakeReader}))
const {default: Check} = await import('../../../src/commands/import-set/check.js')
const {default: Maps} = await import('../../../src/commands/import-set/maps.js')
const {default: Runs} = await import('../../../src/commands/import-set/runs.js')
const {default: Show} = await import('../../../src/commands/import-set/show.js')
const {readCsv} = await import('../../../src/common/import-csv.js')
const file = join(mkdtempSync(join(tmpdir(), 'nex-csv-')), 'input.csv')
const config = {bin: 'nex'} as Config
const id = 'a'.repeat(32)
const map = {name: 'Asset feed', sys_id: id, target_table: 'alm_asset'}

afterEach(() => jest.clearAllMocks())

function prepare(Command: typeof Check | typeof Maps | typeof Runs | typeof Show, target: string, flags = {}, json = false) {
  const cmd = new Command(json ? ['--json'] : [], config)
  const log = jest.fn()
  Object.assign(cmd, {args: {target}, flags, instance, log})
  cmd['checkInput']()
  return {cmd, log}
}

describe('import-set read commands', () => {
  it('routes import dates and headers to read-only commands with auth and policy flags', () => {
    const entries = Object.entries({check: Check, maps: Maps, runs: Runs, show: Show}).map(([name, command]) => {
      expect(command.guide.effect).toBe('read')
      expect(command.baseFlags).toHaveProperty('auth')
      expect(command.baseFlags).toHaveProperty('read-only')
      return {id: `import-set ${name}`, ...command.guide, summary: command.summary} as CatalogueEntry
    })
    expect(searchCatalogue(entries, 'import dates')[0].id).toBe('import-set maps')
    expect(searchCatalogue(entries, 'import headers')[0].id).toBe('import-set check')
  })

  describe.each([false, true])('follow-up hints (json=%s)', json => {
    async function hints(flags: Record<string, unknown>, setId = id) {
      writeFileSync(file, 'Serial\n123\n')
      const check = {mapping: {Serial: 'u_serial'}, maps: []}
      const runs = {target: {type: 'set', name: 'ISET1001'}, runs: [{set: setId}], errorRows: null}
      const show = {set: {sys_id: setId}, rows: []}
      methods.checkRows.mockResolvedValueOnce(check)
      methods.listRuns.mockResolvedValueOnce(runs)
      methods.readImportSet.mockResolvedValueOnce(show)
      const env = jest.replaceProperty(process, 'env', {...process.env, NEX_HINTS: '1'})
      const stderr = jest.spyOn(process.stderr, 'write').mockReturnValue(true)
      try {
        expect(await prepare(Check, '', {file, table: 'u_stage', ...flags}, json).cmd.run()).toBe(check)
        expect(await prepare(Runs, 'ISET1001', flags, json).cmd.run()).toBe(runs)
        expect(await prepare(Show, 'ISET1001', flags, json).cmd.run()).toBe(show)
        return stderr.mock.calls.map(([text]) => String(text)).join('')
      } finally {
        stderr.mockRestore()
        env.restore()
      }
    }

    it.each([{auth: 'staging'}, {'cred-store': true}, {'read-only': true}, {'deny-write': true}, {'deny-execute': true}])('omits commands that would drop %j', async flags => {
      expect(await hints(flags)).toBe('')
    })

    it('keeps default hints but never interpolates unsafe set identifiers', async () => {
      const output = await hints({})
      expect(output).toContain('nex import-set maps u_stage')
      expect(output).toContain(`nex import-set show ${id}`)
      expect(output).toContain(`nex import-set runs ${id}`)
      expect(await hints({}, `${id}; echo unsafe`)).toBe('hint: field mappings and date formats: nex import-set maps u_stage\n')
    })
  })

  it('reads maps without opting into script bodies and prints dates safely', async () => {
    const result = {matchedBy: 'source_table', maps: [{...map, active: 'true', order: '1', source_table: 'u_stage', scripts: [], entries: [{source_field: 'u_when', target_field: 'due', coalesce: 'false', date_format: 'yyyy-MM-dd\u001b', use_source_script: 'false'}]}]}
    methods.listMaps.mockResolvedValueOnce(result)
    const {cmd, log} = prepare(Maps, 'u_stage')
    expect(await cmd.run()).toBe(result)
    expect(methods.listMaps).toHaveBeenCalledWith('u_stage')
    expect(log).toHaveBeenCalledWith(expect.stringContaining('date_format=yyyy-MM-dd'))
    expect(log).not.toHaveBeenCalledWith(expect.stringContaining('\u001b'))
  })

  it('preserves the set scope of errors and run limits', async () => {
    const result = {target: {type: 'data_source', name: 'Asset feed'}, runs: [], hasMore: false, errorRows: {set: id, rows: [{sys_import_row: '9', detail: {code: '1', message: 'invalid date'}}], hasMore: true}}
    methods.listRuns.mockResolvedValueOnce(result)
    const {cmd, log} = prepare(Runs, 'Asset feed', {limit: 3, 'error-limit': 1})
    expect(await cmd.run()).toBe(result)
    expect(methods.listRuns).toHaveBeenCalledWith('Asset feed', {limit: 3, errorLimit: 1})
    expect(log).toHaveBeenCalledWith(expect.stringContaining('not just the latest run'))
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Row 9: 1 invalid date'))
  })

  it('returns the status document unchanged with no text in JSON mode', async () => {
    const result = {set: {sys_id: id}, rows: [{sys_import_state: 'ignored'}], hasMore: true}
    methods.readImportSet.mockResolvedValueOnce(result)
    const {cmd, log} = prepare(Show, 'ISET1001', {limit: 1}, true)
    expect(await cmd.run()).toBe(result)
    expect(methods.readImportSet).toHaveBeenCalledWith('ISET1001', 1)
    expect(log).not.toHaveBeenCalled()
  })

  it('checks escaped quotes, commas, multiline cells and empty values without echoing data', async () => {
    writeFileSync(file, '\uFEFF"Last, First",Notes,Serial\r\n"Private, Name","a ""quote""\r\nb",\r\n')
    const result = {mapping: {'Last, First': 'u_name', Notes: 'u_notes', Serial: 'u_serial'}, maps: [map]}
    methods.checkRows.mockResolvedValueOnce(result)
    const {cmd, log} = prepare(Check, '', {file, table: 'u_stage'})
    expect(await cmd.run()).toBe(result)
    expect(methods.checkRows).toHaveBeenCalledWith('u_stage', [{'Last, First': 'Private, Name', Notes: 'a "quote"\r\nb', Serial: ''}])
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Last, First -> u_name'))
    expect(log).not.toHaveBeenCalledWith(expect.stringContaining('Private'))
  })

  it.each(['', 'A,B', 'A,B\n1', 'A\n1,2', 'A,A\n1,2', 'A,\n1,2', '__proto__\n1', 'constructor\n1', 'A\n"private', 'A\npriv"ate', 'A\n"private"tail', 'A\n1\0', 'A\n' + '1\n'.repeat(501)])('rejects malformed or unsafe input %# before authentication', input => {
    writeFileSync(file, input)
    expect(() => prepare(Check, '', {file, table: 'u_stage'})).toThrow(expect.objectContaining({nexUsage: true, message: expect.not.stringContaining('private')}))
    expect(methods.checkRows).not.toHaveBeenCalled()
  })

  it('accepts exactly 500 rows and rejects unsafe targets', () => {
    writeFileSync(file, 'A\n' + '1\n'.repeat(500))
    expect(readCsv(file)).toHaveLength(500)
    expect(() => prepare(Show, 'Asset feed')).toThrow(/number/)
    expect(() => prepare(Maps, 'a^ORtrue')).toThrow(/query/)
    expect(() => prepare(Runs, 'javascript:foo')).toThrow(/script/)
  })

  it('reports a missing core capability without trying a fallback', async () => {
    Reflect.deleteProperty(FakeReader.prototype, 'readImportSet')
    try {
      await expect(prepare(Show, id).cmd.run()).rejects.toThrow(/Upgrade .*ImportSetManager.readImportSet/)
    } finally {
      Object.assign(FakeReader.prototype, methods)
    }
  })
})
