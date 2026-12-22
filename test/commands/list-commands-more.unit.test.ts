/**
 * Every list command says whether more records may exist.
 *
 * The core readers these commands call return no total (they drop the X-Total-Count the Table API sends), so the
 * only sign is a full page: a read that returned --limit records may have left some behind, and the output says
 * so; a shorter one says nothing more in text and has more: false in JSON. Where the reader takes an offset
 * (store search), the full page also names the command for the next one.
 *
 * Run in process, with core replaced and on the real NexCommand: nothing here contacts an instance or reads a
 * credential. The fixtures are core's shapes: AttachmentRecord, FlowDebugSessionSummary, FlowLogResult,
 * CodeSearchResult, ApplicationDetailModel, ClusterTransaction, UpdateSetRecord and WorkflowSummary.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { captureOutput } from '@oclif/test'
import type {
  ApplicationDetailModel, AttachmentRecord, ClusterTransaction, CodeSearchOptions, CodeSearchResult, FlowDebugListOptions, FlowDebugSessionSummary,
  FlowLogOptions, FlowLogResult, GetTransactionsOptions, ListAttachmentsOptions, ListUpdateSetsOptions, ServiceNowInstance, StoreAppSearchOptions,
  UpdateSetRecord, WorkflowSummary,
} from '@sonisoft/now-sdk-ext-core'

const listAttachments = jest.fn<(options: ListAttachmentsOptions) => Promise<AttachmentRecord[]>>()
const listSessions = jest.fn<(options?: FlowDebugListOptions) => Promise<FlowDebugSessionSummary[]>>()
const getFlowLogs = jest.fn<(contextId: string, options?: FlowLogOptions) => Promise<FlowLogResult>>()
const search = jest.fn<(options: CodeSearchOptions) => Promise<CodeSearchResult[]>>()
const searchApplications = jest.fn<(options: StoreAppSearchOptions) => Promise<ApplicationDetailModel[]>>()
const getTransactions = jest.fn<(options?: GetTransactionsOptions) => Promise<ClusterTransaction[]>>()
const listUpdateSets = jest.fn<(options?: ListUpdateSetsOptions) => Promise<UpdateSetRecord[]>>()
const findWorkflows = jest.fn<(options?: object) => Promise<WorkflowSummary[]>>()

// unstable_mockModule, not jest.mock: this suite is ESM, and jest.mock does not intercept ESM imports.
const realCore = await import('@sonisoft/now-sdk-ext-core')
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  ...realCore,
  ApplicationManager: jest.fn().mockImplementation(() => ({ searchApplications })),
  AttachmentManager: jest.fn().mockImplementation(() => ({ listAttachments })),
  ClusterTransactionManager: jest.fn().mockImplementation(() => ({ getTransactions })),
  CodeSearch: jest.fn().mockImplementation(() => ({ search })),
  FlowDebugger: jest.fn().mockImplementation(() => ({ listSessions })),
  FlowManager: jest.fn().mockImplementation(() => ({ getFlowLogs })),
  isPolicyRefusal: () => false,
  UpdateSetManager: jest.fn().mockImplementation(() => ({ listUpdateSets })),
  WorkflowManager: jest.fn().mockImplementation(() => ({ findWorkflows })),
}))
// The real base of every command; only the credential and the instance are left out.
const { NexCommand } = await import('../../src/common/nex-command.js')
jest.unstable_mockModule('../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends NexCommand {
    static enableJsonFlag = true
    _logger = { error: jest.fn(), info: jest.fn() }
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    protected checkInput(): void {}
    async init(): Promise<void> {
      await super.init()
      const ctor = this.constructor as typeof NexCommand
      this.flags = (await this.parse({ enableJsonFlag: ctor.enableJsonFlag, flags: ctor.flags, strict: true })).flags
      this.checkInput()
    }

    async run(): Promise<unknown> { return undefined }
  },
}))
const { List: AttachmentList } = await import('../../src/commands/attachment/list.js')
const { default: FlowDebugList } = await import('../../src/commands/flow/debug/list.js')
const { FlowLogs } = await import('../../src/commands/flow/logs.js')
const { Search } = await import('../../src/commands/search/index.js')
const { Search: StoreSearch } = await import('../../src/commands/store/search.js')
const { default: TransactionList } = await import('../../src/commands/transaction/list.js')
const { UpdateSet } = await import('../../src/commands/update-set/index.js')
const { List: WorkflowList } = await import('../../src/commands/workflow/list.js')

type Runnable = { run(argv: string[]): Promise<unknown> }
let stdout: string[]

async function run(command: Runnable, argv: string[]): Promise<{ error?: Error; text: string }> {
  stdout = []
  const { error } = await captureOutput(async () => command.run(argv))
  // Under jest the binary is called oclif; compared as a user sees it.
  return { error, text: stdout.join('\n').replaceAll('oclif ', 'nex ') }
}

const json = async (command: Runnable, argv: string[]): Promise<any> => JSON.parse((await run(command, [...argv, '--json'])).text)
const times = <T>(n: number, make: (index: number) => T): T[] => Array.from({ length: n }, (_unused, index) => make(index))
const id = (index: number): string => String(index).padStart(32, '0')

const attachment = (index: number): AttachmentRecord => ({
  content_type: 'text/plain', file_name: `notes-${index}.txt`, size_bytes: '120', sys_id: id(index), table_name: 'incident', table_sys_id: 'a'.repeat(32),
})
const session = (index: number): FlowDebugSessionSummary => ({
  contextId: id(index), createdBy: 'admin', createdOn: '2026-12-21 02:00:00', flowName: `Flow ${index}`, flowSysId: 'f'.repeat(32), state: 'PAUSED_IN_DEBUG',
})
const logs = (n: number): FlowLogResult => ({
  contextId: 'c'.repeat(32), entries: times(n, index => ({
    action: 'global.flow.step', createdBy: 'system', createdOn: '2026-12-21 02:00:00', level: '2', message: `Step ${index}`, operation: 'run', order: String(index), sysId: id(index),
  })), rawResponse: [], success: true,
})
const codeResult = (index: number, field = 'script'): CodeSearchResult => ({
  field, fieldLabel: field, firstMatchContext: 'var gr = new GlideRecord("incident");', firstMatchLine: 3,
  lineMatches: [{ context: 'var gr = new GlideRecord("incident");', line: 3 }], matchCount: 1, name: `Utils${index}`, table: 'sys_script_include', tableLabel: 'Script Include',
})
const storeApp = (index: number): ApplicationDetailModel => ({ name: `App ${index}`, scope: `sn_app${index}`, sys_id: id(index), version: '1.0.0' } as ApplicationDetailModel)
const transaction = (index: number): ClusterTransaction => ({
  acl_time: '0', age: '0:00:01', br_count: '0', br_time: '0', business_rule: '', db_time: '0', event_count: '0', foreground: 'true', node_id: 'node1',
  query_count: '1', state: 'running', sys_id: id(index), thread: 'http-1', type: 'REST', url: '/api/now/table/incident', user: 'admin',
})
const updateSet = (index: number): UpdateSetRecord => ({ name: `Story ${index}`, state: 'in progress', sys_id: id(index) } as UpdateSetRecord)
const workflow = (index: number): WorkflowSummary => ({ active: true, description: '', name: `Workflow ${index}`, publishedVersionSysId: id(index), sysId: id(index), table: 'incident' })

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

describe('nex attachment list', () => {
  const argv = ['--table', 'incident', '--record-id', 'a'.repeat(32), '--limit', '3']
  it('a full page: says the record may have more, and more: true', async () => {
    listAttachments.mockResolvedValue(times(3, attachment))
    expect((await run(AttachmentList, argv)).text).toContain('Stopped at --limit 3; the record may have more attachments. Raise --limit to see them.')
    // total is the number returned, as it always was; more is what says whether others may exist.
    expect(await json(AttachmentList, argv)).toMatchObject({ limit: 3, more: true, total: 3 })
  })

  it('a short page (no total): nothing more in text, and more: false', async () => {
    listAttachments.mockResolvedValue(times(2, attachment))
    expect((await run(AttachmentList, argv)).text).not.toContain('Stopped at')
    expect(await json(AttachmentList, argv)).toEqual({ attachments: times(2, attachment), limit: 3, more: false, total: 2 })
  })
})

describe('nex flow debug list', () => {
  it('a full list: says older open runs may exist; a short one says nothing more', async () => {
    listSessions.mockResolvedValue(times(2, session))
    expect((await run(FlowDebugList, ['--limit', '2'])).text).toContain('Stopped at --limit 2; older open runs may exist. Raise --limit to see them.')
    listSessions.mockResolvedValue(times(500, session))
    expect((await run(FlowDebugList, ['--limit', '500'])).text).toContain('Stopped at --limit 500; older open runs may exist. Narrow the list with --created-by.')
    listSessions.mockResolvedValue(times(1, session))
    expect((await run(FlowDebugList, ['--limit', '2'])).text).not.toContain('Stopped at')
  })

  it('--json stays the array of runs', async () => {
    listSessions.mockResolvedValue(times(2, session))
    expect(await json(FlowDebugList, ['--limit', '2'])).toEqual(times(2, session))
  })
})

describe('nex flow logs', () => {
  const argv = ['--context-id', 'c'.repeat(32), '--limit', '3']
  it('a full read: says the run may have more entries, and more: true', async () => {
    getFlowLogs.mockResolvedValue(logs(3))
    expect((await run(FlowLogs, argv)).text).toContain('Stopped at --limit 3; the run may have more entries (the newest are not shown; --order desc shows them first). Raise --limit to see them.')
    expect((await run(FlowLogs, [...argv, '--order', 'desc'])).text).toContain('(the oldest are not shown)')
    expect(await json(FlowLogs, argv)).toMatchObject({ limit: 3, more: true, success: true })
  })

  it('a short read: nothing more in text, and more: false', async () => {
    getFlowLogs.mockResolvedValue(logs(2))
    expect((await run(FlowLogs, argv)).text).not.toContain('Stopped at')
    expect(await json(FlowLogs, argv)).toEqual({ ...logs(2), limit: 3, more: false })
  })
})

describe('nex search', () => {
  it('counts records, not fields: a search that returned --limit records says more may match', async () => {
    search.mockResolvedValue([codeResult(0), codeResult(0, 'condition'), codeResult(1)])
    expect((await run(Search, ['--term', 'GlideRecord', '--limit', '2'])).text)
      .toContain('Stopped at --limit 2 (2 records); more may match. Raise --limit, or narrow the search with --scope, --search-group or --table.')
    expect((await run(Search, ['--term', 'GlideRecord', '--limit', '3'])).text).not.toContain('Stopped at')
  })

  it('without --limit the cap is the instance\'s own and unknown: nothing is said; --json stays the array', async () => {
    search.mockResolvedValue([codeResult(0), codeResult(1)])
    expect((await run(Search, ['--term', 'GlideRecord'])).text).not.toContain('Stopped at')
    expect(await json(Search, ['--term', 'GlideRecord', '--limit', '2'])).toEqual([codeResult(0), codeResult(1)])
  })
})

describe('nex store search', () => {
  it('a full page: more may match, and the command for the next page with --offset', async () => {
    searchApplications.mockResolvedValue(times(2, storeApp))
    const first = await run(StoreSearch, ['--term', 'IT SM', '--limit', '2'])
    expect(searchApplications).toHaveBeenLastCalledWith({ limit: 2, searchKey: 'IT SM', tabContext: 'available_for_you' })
    expect(first.text).toContain("Stopped at --limit 2; more may match. Next page: nex store search --tab available_for_you --term 'IT SM' --limit 2 --offset 2")
    const second = await run(StoreSearch, ['--term', 'IT SM', '--limit', '2', '--offset', '2'])
    expect(searchApplications).toHaveBeenLastCalledWith({ limit: 2, offset: 2, searchKey: 'IT SM', tabContext: 'available_for_you' })
    expect(second.text).toContain("Applications 3-4 shown; more may match. Next page: nex store search --tab available_for_you --term 'IT SM' --limit 2 --offset 4")
  })

  it('a short page (no total): nothing more; --json stays the array', async () => {
    searchApplications.mockResolvedValue(times(1, storeApp))
    expect((await run(StoreSearch, ['--tab', 'installed', '--limit', '2', '--offset', '2'])).text).not.toMatch(/more may match|Next page/)
    expect(await json(StoreSearch, ['--tab', 'installed', '--limit', '1'])).toEqual(times(1, storeApp))
  })
})

describe('nex transaction list', () => {
  it('a full list: more transactions may be running, and more: true', async () => {
    getTransactions.mockResolvedValue(times(2, transaction))
    expect((await run(TransactionList, ['--limit', '2'])).text).toContain('Stopped at --limit 2; more transactions may be running. Raise --limit, or narrow the list with --query.')
    expect(await json(TransactionList, ['--limit', '2'])).toMatchObject({ count: 2, limit: 2, more: true })
  })

  it('a short list (no total): nothing more, and more: false against core\'s default limit of 1000', async () => {
    getTransactions.mockResolvedValue(times(2, transaction))
    expect((await run(TransactionList, [])).text).not.toContain('Stopped at')
    expect(await json(TransactionList, [])).toEqual({ count: 2, limit: 1000, more: false, transactions: times(2, transaction) })
  })
})

describe('nex update-set', () => {
  it('a full page: more update sets may match, and more: true', async () => {
    listUpdateSets.mockResolvedValue(times(2, updateSet))
    expect((await run(UpdateSet, ['--limit', '2'])).text).toContain('Stopped at --limit 2; more update sets may match. Raise --limit, or narrow --query.')
    expect(await json(UpdateSet, ['--limit', '2'])).toMatchObject({ limit: 2, more: true, total: 2 })
  })

  it('a short page (no total): nothing more, and more: false', async () => {
    listUpdateSets.mockResolvedValue(times(1, updateSet))
    expect((await run(UpdateSet, ['--limit', '2'])).text).not.toContain('Stopped at')
    expect(await json(UpdateSet, ['--limit', '2'])).toEqual({ limit: 2, more: false, total: 1, updateSets: times(1, updateSet) })
  })
})

describe('nex workflow list', () => {
  it('a full list says more may match; a short one says nothing more; --json stays the array', async () => {
    findWorkflows.mockResolvedValue(times(2, workflow))
    expect((await run(WorkflowList, ['--limit', '2'])).text).toContain('Stopped at --limit 2; more workflows may match. Raise --limit, or narrow with --name, --table or --query.')
    expect(await json(WorkflowList, ['--limit', '2'])).toEqual(times(2, workflow))
    findWorkflows.mockResolvedValue(times(1, workflow))
    expect((await run(WorkflowList, ['--limit', '2'])).text).not.toContain('Stopped at')
  })
})
