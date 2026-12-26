/**
 * nex query app and nex query syslog say whether more records exist.
 *
 * Run in process, with core replaced and on the real NexCommand. Nothing here contacts an instance or reads a
 * credential. The query app responses are the Table API's, with X-Total-Count in the headers as the instance sends
 * it; the syslog entries are core's SyslogRecord, which SyslogReader.querySyslog returns without a total.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { captureOutput } from '@oclif/test'
import type { IHttpResponse, ServiceNowInstance, SyslogRecord } from '@sonisoft/now-sdk-ext-core'

type Row = Record<string, unknown>
const get = jest.fn<(table: string, query: Record<string, unknown>) => Promise<IHttpResponse<{result: Row[]}>>>()
const querySyslog = jest.fn<(encodedQuery?: string, limit?: number) => Promise<SyslogRecord[]>>()

// unstable_mockModule, not jest.mock: this suite is ESM, and jest.mock does not intercept ESM imports. The rest of
// core is the real one, for the modules these commands import that are not under test.
const realCore = await import('@sonisoft/now-sdk-ext-core')
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  ...realCore,
  isPolicyRefusal: () => false,
  SyslogReader: jest.fn().mockImplementation(() => ({ querySyslog })),
  TableAPIRequest: jest.fn().mockImplementation(() => ({ get })),
}))
const { NexCommand } = await import('../../../src/common/nex-command.js')
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends NexCommand {
    static enableJsonFlag = true
    _logger = { error: jest.fn() }
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    protected checkInput(): void {}
    async init(): Promise<void> {
      await super.init()
      const ctor = this.constructor as typeof NexCommand
      this.flags = (await this.parse({ enableJsonFlag: ctor.enableJsonFlag, flags: ctor.flags, strict: true })).flags
      this.checkInput()
    }

    async run(): Promise<void> {}
  },
}))
const { QueryApp } = await import('../../../src/commands/query/app.js')
const { QuerySyslog } = await import('../../../src/commands/query/syslog.js')

type Runnable = { run(argv: string[]): Promise<unknown> }
let stdout: string[]

async function run(command: Runnable, argv: string[]): Promise<{ error?: Error; text: string }> {
  stdout = []
  const { error } = await captureOutput(async () => command.run(argv))
  // Under jest the binary is called oclif; compared as a user sees it.
  return { error, text: stdout.join('\n').replaceAll('oclif ', 'nex ') }
}

/** sys_scope rows as the Table API returns them with the fields query app asks for. */
const apps = (n: number, from = 0): Row[] => Array.from({ length: n }, (_unused, index) => ({
  active: 'true', name: `App ${from + index}`, scope: `x_acme_app${from + index}`, short_description: '', sys_id: String(from + index).padStart(32, '0'), version: '1.0.0',
}))

/** One page from the instance: these rows, and X-Total-Count when a total is given. */
function page(rows: Row[], total?: number): void {
  get.mockResolvedValue({
    bodyObject: { result: rows }, config: {}, data: { result: rows }, headers: total === undefined ? {} : { 'x-total-count': String(total) }, status: 200, statusText: 'OK',
  } as unknown as IHttpResponse<{ result: Row[] }>)
}

const entry = (minute: number): SyslogRecord => ({
  level: '2', message: `Entry ${minute}`, source: 'IncidentUtils', sys_created_by: 'system', sys_created_on: `2026-12-21 02:${String(minute).padStart(2, '0')}:00`, sys_id: String(minute).padStart(32, '0'),
})

beforeEach(() => {
  jest.clearAllMocks()
  stdout = []
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { stdout.push(args.map(String).join(' ')) })
  jest.spyOn(process.stderr, 'write').mockImplementation(() => true)
})

afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
})

describe('nex query app says whether more applications match', () => {
  it('a full page with a larger total: how many more, and the command for the next page', async () => {
    page(apps(20), 59)
    const { error, text } = await run(QueryApp, ['--search', 'IT'])
    expect(error).toBeUndefined()
    expect(get).toHaveBeenCalledWith('sys_scope', expect.objectContaining({ sysparm_limit: 20, sysparm_offset: 0, sysparm_query: 'nameLIKEIT^ORDERBYname^ORDERBYsys_id' }))
    expect(text).toContain('Application Search: "IT" (20 of 59 results)')
    expect(text).toContain('39 more of 59 matching applications are not on this page. Next page: nex query app --search IT --limit 20 --offset 20')

    const document = JSON.parse((await run(QueryApp, ['--search', 'IT', '--active', '--json'])).text)
    expect(document).toMatchObject({ count: 20, limit: 20, more: true, offset: 0, search: 'IT', total: 59 })
    expect(document.next).toEqual({ command: 'nex query app --search IT --active --limit 20 --offset 20 --json', offset: 20 })
    expect(document.apps).toHaveLength(20)
  })

  it('the last page: reads at --offset, says it is the last, and more is false', async () => {
    page(apps(19, 40), 59)
    const { text } = await run(QueryApp, ['--search', 'IT', '--offset', '40'])
    expect(get).toHaveBeenCalledWith('sys_scope', expect.objectContaining({ sysparm_offset: 40 }))
    expect(text).toContain('Application Search: "IT" (results 41-59 of 59)')
    expect(text).toContain('This is the last page: no applications after 59 of 59.')
    expect(text).not.toContain('Next page')

    const document = JSON.parse((await run(QueryApp, ['--search', 'IT', '--offset', '40', '--json'])).text)
    expect(document).toMatchObject({ count: 19, more: false, offset: 40, total: 59 })
    expect(document).not.toHaveProperty('next')
  })

  it('a short page whose total says more exist: goes by the total, not by the number of rows', async () => {
    page(apps(15), 40)
    const { text } = await run(QueryApp, ['--search', 'IT'])
    expect(text).toContain('20 more of 40 matching applications are not on this page. Next page: nex query app --search IT --limit 20 --offset 20')
    const document = JSON.parse((await run(QueryApp, ['--search', 'IT', '--json'])).text)
    expect(document).toMatchObject({ count: 15, more: true, total: 40 })
    expect(document.next.offset).toBe(20)
  })

  it('no total: a full page says more may match, a short one says nothing more', async () => {
    page(apps(20))
    const full = await run(QueryApp, ['--search', 'IT'])
    expect(full.text).toContain('Application Search: "IT" (20 results)')
    expect(full.text).toContain('More applications may match. Next page: nex query app --search IT --limit 20 --offset 20')
    const fullJson = JSON.parse((await run(QueryApp, ['--search', 'IT', '--json'])).text)
    expect(fullJson).toMatchObject({ count: 20, limit: 20, more: true, offset: 0 })
    expect(fullJson).not.toHaveProperty('total')

    page(apps(3))
    const short = await run(QueryApp, ['--search', 'IT'])
    expect(short.text).not.toMatch(/more|Next page|last page/i)
    expect(JSON.parse((await run(QueryApp, ['--search', 'IT', '--json'])).text)).toMatchObject({ count: 3, more: false })
  })

  it('a complete result says nothing extra in text, and more: false in JSON', async () => {
    page(apps(3), 3)
    const { text } = await run(QueryApp, ['--search', 'IT'])
    expect(text).toContain('Application Search: "IT" (3 of 3 results)')
    expect(text).not.toMatch(/Next page|last page/)
    expect(JSON.parse((await run(QueryApp, ['--search', 'IT', '--json'])).text)).toMatchObject({ count: 3, more: false, total: 3 })
  })

  it('an empty page past the end names the total', async () => {
    page([], 59)
    const { text } = await run(QueryApp, ['--search', 'IT', '--offset', '80'])
    expect(text).toContain('No applications on this page (--offset 80); "IT" matches 59 in all.')
  })
})

describe('nex query syslog says whether more entries may match (core returns no total)', () => {
  it('a full read: the line under the table, and more and limitReached in JSON', async () => {
    querySyslog.mockResolvedValue([entry(59), entry(58), entry(57)])
    const { text } = await run(QuerySyslog, ['--limit', '3', '--no-validate'])
    expect(text).toContain('Stopped at --limit 3; more entries may match.')
    const document = JSON.parse((await run(QuerySyslog, ['--limit', '3', '--no-validate', '--json'])).text)
    expect(document).toMatchObject({ count: 3, limit: 3, limitReached: true, more: true })
  })

  it('a short read: nothing more in text, and more: false in JSON', async () => {
    querySyslog.mockResolvedValue([entry(59), entry(58)])
    const { text } = await run(QuerySyslog, ['--limit', '3', '--no-validate'])
    expect(text).not.toContain('Stopped at')
    const document = JSON.parse((await run(QuerySyslog, ['--limit', '3', '--no-validate', '--json'])).text)
    expect(document).toMatchObject({ count: 2, limit: 3, limitReached: false, more: false })
    expect(document).not.toHaveProperty('total')
  })
})
