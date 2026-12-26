import {captureOutput} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {
  DeletedRecordManager, QueryBatchOperations, RecordHistoryReader, RecordRevertError, RecordVersionManager, ReferenceFinder, RollbackOutcomeUnknownError, ScriptStoppedError, ServiceNowInstance,
} from '@sonisoft/now-sdk-ext-core'

import {BulkDelete} from '../../../src/commands/bulk/delete.js'
import RecordDeleted from '../../../src/commands/record/deleted.js'
import RecordHistory from '../../../src/commands/record/history.js'
import RecordJournal from '../../../src/commands/record/journal.js'
import RecordReferences from '../../../src/commands/record/references.js'
import RecordRevert from '../../../src/commands/record/revert.js'
import RecordUndelete from '../../../src/commands/record/undelete.js'
import RecordVersions from '../../../src/commands/record/versions.js'
import {AuthenticatedCommand} from '../../../src/common/authenticated-command.js'

const REC = 'a'.repeat(32), RUN = 'b'.repeat(32), OTHER = 'c'.repeat(32)
const TARGET = ['-t', 'incident', '-s', REC]

/** Real oclif flag parsing and --json output; only login, logging and policy set-up are replaced. */
async function cli(Class: {run(argv: string[], opts: string): Promise<unknown>}, argv: string[]) {
  jest.spyOn(AuthenticatedCommand.prototype as never, 'init' as never).mockImplementation((async function (this: {
    _logger: unknown; args: unknown; checkInput(): void; ctor: typeof AuthenticatedCommand; flags: unknown; instance: ServiceNowInstance; parse(options: object): Promise<{args: unknown; flags: unknown}>
  }) {
    const {args, flags} = await this.parse({args: this.ctor.args, baseFlags: AuthenticatedCommand.baseFlags, enableJsonFlag: this.ctor.enableJsonFlag, flags: this.ctor.flags, strict: this.ctor.strict})
    Object.assign(this, {_logger: {debug() {}, error() {}, info() {}, warn() {}}, args, flags, instance: new ServiceNowInstance({alias: 'unit-test'})})
    this.checkInput()
  }) as never)
  for (const [method, stream] of [['log', process.stdout], ['error', process.stderr], ['warn', process.stderr]] as const) {
    jest.spyOn(console, method).mockImplementation((...parts: unknown[]) => { stream.write(parts.map(String).join(' ') + '\n') })
  }

  return captureOutput(async () => Class.run(argv, process.cwd()), {stripAnsi: true})
}

const exitOf = (error: unknown): number => (error as {oclif: {exit: number}}).oclif.exit
const spy = (target: object, method: string, value: unknown) => jest.spyOn(target as never, method as never).mockResolvedValue(value as never)

beforeEach(() => { process.exitCode = undefined })
afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
})

describe('nex record deleted', () => {
  const entry = {auditDeleteSysId: OTHER, back: false, deletedBy: 'admin', deletedOn: '2026-12-24 10:00:00', deleteRecovery: {recoverable: true}, displayValue: 'INC1', sysId: REC, table: 'incident'}
  it('passes the filters on and shows what can be restored', async () => {
    const list = spy(DeletedRecordManager.prototype, 'listDeleted', {hasMore: true, query: 'q', records: [entry, {...entry, back: null, deleteRecovery: null}]})
    const {stdout} = await cli(RecordDeleted, ['-t', 'incident', '--since', '2h', '--by', 'admin', '-l', '5'])
    expect(list).toHaveBeenCalledWith({deletedBy: 'admin', limit: 5, query: undefined, since: '2h', table: 'incident'})
    expect(stdout).toContain('deleted, with related')
    expect(stdout).toContain('unknown')
    expect(stdout).toContain('More were deleted')
  })
  it('hints how to restore the newest one that is not back, on the same instance', async () => {
    const list = spy(DeletedRecordManager.prototype, 'listDeleted', {hasMore: false, query: 'q', records: [{...entry, back: true, sysId: OTHER}, entry]})
    const {stderr, stdout} = await cli(RecordDeleted, ['--auth', 'dev', '--json'])
    expect(stderr).toContain(`nex record undelete --table incident --sys-id ${REC} --with-related --auth dev`)
    expect(stdout).not.toContain('hint:')
    list.mockResolvedValue({hasMore: false, query: 'q', records: [{...entry, back: true}]} as never)
    expect((await cli(RecordDeleted, [])).stderr).not.toContain('hint:')
  })
  it('explains an empty list; --json is only the result', async () => {
    const empty = {hasMore: false, query: 'q', records: [], visibility: 'does not prove there was none'}
    spy(DeletedRecordManager.prototype, 'listDeleted', empty)
    expect((await cli(RecordDeleted, [])).stdout).toContain('does not prove')
    expect(JSON.parse((await cli(RecordDeleted, ['--json'])).stdout)).toEqual(empty)
  })
})

describe('nex record undelete', () => {
  const entry = {deletedBy: 'admin', deletedOn: 't', deleteRecoverySysId: OTHER, displayValue: 'INC1', documentKey: REC, scope: null, sysId: OTHER, table: 'incident'}
  const plan = {operations: [{count: 2, operation: 'update', table: 'incident_task'}], total: 2}
  let undelete: jest.SpiedFunction<never>, related: jest.SpiedFunction<never>
  beforeEach(() => {
    spy(DeletedRecordManager.prototype, 'findDeleted', entry)
    spy(DeletedRecordManager.prototype, 'previewUndeleteWithRelated', plan)
    undelete = spy(DeletedRecordManager.prototype, 'undelete', {restored: true}) as never
    related = spy(DeletedRecordManager.prototype, 'undeleteWithRelated', {...plan, restored: true}) as never
  })

  it.each([[[]], [['--with-related']]])('changes nothing without --yes %j', async extra => {
    const {stdout} = await cli(RecordUndelete, [...TARGET, ...extra])
    expect(stdout).toContain('Preview only; nothing was changed')
    expect(undelete).not.toHaveBeenCalled()
    expect(related).not.toHaveBeenCalled()
  })
  it('restores the record alone, or with what its delete took', async () => {
    expect((await cli(RecordUndelete, [...TARGET, '--yes'])).stdout).toContain('Restored; read back')
    expect(undelete).toHaveBeenCalledWith(entry, {signal: expect.any(AbortSignal), timeoutMs: 240_000})
    expect((await cli(RecordUndelete, [...TARGET, '--yes', '--with-related', '--timeout', '60'])).stdout).toContain('with everything recorded')
    expect(related).toHaveBeenCalledWith(plan, {signal: expect.any(AbortSignal), timeoutMs: 60_000})
  })
  it('a stopped or unknown restore says what to do, with exit code 1', async () => {
    undelete.mockRejectedValue(new ScriptStoppedError({cancel: {message: 'm', status: 'not_confirmed'}, reason: 'timeout', timeoutMs: 1000}) as never)
    const stopped = await cli(RecordUndelete, [...TARGET, '--yes'])
    expect(stopped.error?.message).toContain('may still be running')
    expect(exitOf(stopped.error)).toBe(1)
    for (const [spied, extra] of [[undelete, []], [related, ['--with-related']]] as const) {
      spied.mockRejectedValue(new RollbackOutcomeUnknownError({checkSysId: OTHER, checkTable: 'sys_delete_recovery', problem: 'Lost.'}) as never)
      const unknown = await cli(RecordUndelete, [...TARGET, '--yes', ...extra])
      expect(unknown.error?.message).toContain('sys_delete_recovery')
      expect((unknown.error as unknown as {code: string}).code).toBe('outcome_unknown')
      expect(exitOf(unknown.error)).toBe(1)
      expect(unknown.stdout).not.toContain('Restored')
    }
  })
  it('Ctrl-C stops following a restore with related records, says that it carries on, and reports the outcome', async () => {
    related.mockImplementation((async (_plan: unknown, {signal}: {signal: AbortSignal}) => {
      setTimeout(() => process.emit('SIGINT'), 10)
      await new Promise<void>(resolve => { signal.addEventListener('abort', () => resolve()) })
      throw new RollbackOutcomeUnknownError({checkSysId: OTHER, checkTable: 'sys_delete_recovery', problem: 'Stopped following it.'})
    }) as never)
    const {error, stderr} = await cli(RecordUndelete, [...TARGET, '--yes', '--with-related'])
    expect(stderr).toContain('no longer following the restore, which carries on')
    expect((error as unknown as {code: string}).code).toBe('outcome_unknown')
  })
  it('says how to get the sys_id when a number was given in its place', async () => {
    const {error} = await cli(RecordUndelete, ['-t', 'incident', '-s', 'INC0010023'])
    expect(exitOf(error)).toBe(2)
    const suggestions = (error as {suggestions?: string[]}).suggestions?.join('\n')
    expect(suggestions).toContain('nex query incident --query "number=INC0010023" --fields sys_id,number')
    expect(suggestions).toContain('nex record deleted --table incident')
  })

  it('refuses a malformed id before any request', async () => {
    expect(exitOf((await cli(RecordUndelete, ['-t', 'incident', '-s', 'x'])).error)).toBe(2)
    expect(DeletedRecordManager.prototype.findDeleted).not.toHaveBeenCalled()
  })
})

describe('nex record references', () => {
  const result = {
    counted: 2, notSearched: ['Logs.'], partial: true, record: {label: 'Team', sysId: REC, table: 'sys_user_group'}, records: [{label: 'INC1', sysId: OTHER, table: 'incident', via: ['task.assignment_group']}],
    sources: [{count: 3, fields: ['assignment_group'], kind: 'reference', status: 'counted', table: 'task'}, {count: null, fields: ['a'], kind: 'reference', reason: 'you may not read it', status: 'failed', table: 'x_hidden'}],
    stopped: 'slow', total: 3, where: 'data',
  }
  it('shows what refers to the record, and what was not searched', async () => {
    const find = spy(ReferenceFinder.prototype, 'findReferences', result)
    const {stdout} = await cli(RecordReferences, TARGET)
    expect(find).toHaveBeenCalledWith(expect.objectContaining({planOnly: undefined, scripts: undefined, signal: expect.any(AbortSignal), sysId: REC, table: 'incident', where: 'data'}))
    for (const text of ['Referred to 3 time(s)', 'via task.assignment_group', 'task: 3 in all, 1 shown', 'PARTIAL (stopped after several slow counts): 1 table(s)', 'x_hidden: you may not read it', 'Logs.']) expect(stdout).toContain(text)
  })
  it('--json is only the result, and scripts need configuration', async () => {
    const find = spy(ReferenceFinder.prototype, 'findReferences', result)
    expect(JSON.parse((await cli(RecordReferences, [...TARGET, '--json'])).stdout)).toEqual(result)
    find.mockClear()
    expect(exitOf((await cli(RecordReferences, [...TARGET, '--scripts'])).error)).toBe(2)
    expect(find).not.toHaveBeenCalled()
  })
})

const version = (number: number, extra: object = {}) => ({action: 'INSERT_OR_UPDATE', application: 'Global', createdBy: 'admin', createdOn: 't', number, revertedFrom: null, source: {name: 'My set', sysId: '', table: 'sys_update_set'}, state: number === 1 ? 'current' : 'previous', sysId: String(number).repeat(32), ...extra})
const record = {label: 'My rule', sysId: REC, table: 'sys_script', updateName: `sys_script_${REC}`}
const changes = [{fields: [
  {after: 'false', before: 'true', field: 'active', status: 'changed'},
  {after: 'x\ny', before: 'x\nz', field: 'script', lines: {changes: [{line: 2, op: '-', text: 'z'}, {line: 2, op: '+', text: '\ty\u001B[2J'}], coarse: false}, status: 'changed'},
  {after: '1', before: null, field: 'extra', status: 'added'},
], label: 'My rule', status: 'changed', sysId: REC, table: 'sys_script'}]

describe('nex record versions', () => {
  it('lists versions with their source, or compares one line by line', async () => {
    spy(RecordVersionManager.prototype, 'listVersions', {captures: [{action: '', sysId: OTHER, updatedBy: 'admin', updatedOn: 't', updateSet: {name: 'My set', state: 'in progress', sysId: OTHER}}], hasMore: false, notes: [], record, versions: [version(1, {revertedFrom: OTHER}), version(2)]})
    const compare = spy(RecordVersionManager.prototype, 'compareVersion', {changes, current: version(1), record, version: version(2)})
    const listed = (await cli(RecordVersions, TARGET)).stdout
    for (const text of ['My set (in progress)', `reverted from ${OTHER}`, 'previous']) expect(listed).toContain(text)
    const compared = (await cli(RecordVersions, [...TARGET, '--diff', '2'])).stdout
    expect(compare).toHaveBeenCalledWith('incident', REC, 2)
    for (const text of ['active: true -> false', '-   2 z', '+   2 \ty', 'extra: only in the second (1)']) expect(compared).toContain(text)
    expect(compared).not.toContain('\u001B')
  })
})

describe('nex record revert', () => {
  const plan = {changedFields: ['script'], changes, checks: [], drift: ['active'], from: version(1), notes: ['Captured in your current update set.'], record, restoredSysId: REC, to: version(2)}
  let planned: jest.SpiedFunction<never>, apply: jest.SpiedFunction<never>
  beforeEach(() => {
    planned = spy(RecordVersionManager.prototype, 'planRevert', plan) as never
    apply = spy(RecordVersionManager.prototype, 'applyRevert', {changedFields: ['script'], executionId: RUN, from: version(1), newVersion: OTHER, record: {...record, sysId: OTHER}, reverted: true, to: version(2), unverified: ['sys_script.secret']}) as never
  })
  it('previews by default, with the drift', async () => {
    const {stderr, stdout} = await cli(RecordRevert, [...TARGET, '--to', '2'])
    expect(planned).toHaveBeenCalledWith('incident', REC, 2)
    expect(stdout).toContain('Preview only; nothing was changed')
    expect(stderr).toContain('active')
    expect(apply).not.toHaveBeenCalled()
  })
  it.each([[[], undefined], [['--to', OTHER], OTHER]])('target %j', async (extra, expected) => {
    await cli(RecordRevert, [...TARGET, ...extra])
    expect(planned).toHaveBeenCalledWith('incident', REC, expected)
  })
  it('reverts with --yes and says how to undo it', async () => {
    const {stderr, stdout} = await cli(RecordRevert, [...TARGET, '--to', '2', '--yes'])
    expect(apply).toHaveBeenCalledWith(plan, {signal: expect.any(AbortSignal), timeoutMs: 240_000})
    for (const text of ['Reverted; read back', `now has the sys_id ${OTHER}`]) expect(stdout).toContain(text)
    expect(stderr).toContain('not checked: sys_script.secret')
    expect(stderr).toContain(`Undo: nex exec rollback ${RUN}`)
  })
  it('--json keeps stdout to the result, and still warns and says how to undo it', async () => {
    const {stderr, stdout} = await cli(RecordRevert, [...TARGET, '--to', '2', '--yes', '--json'])
    expect(JSON.parse(stdout)).toMatchObject({reverted: true})
    expect(stderr).toContain('overwritten by the revert: active')
    expect(stderr).toContain(`Undo: nex exec rollback ${RUN}`)
  })
  it('an unknown outcome is an error with its reason, and a bad --to is refused first', async () => {
    apply.mockRejectedValue(new RecordRevertError('outcome_unknown', 'It ran.', {executionId: RUN}) as never)
    const {error, stdout} = await cli(RecordRevert, [...TARGET, '--to', '2', '--yes'])
    expect(error?.message).toContain('look at its versions before trying again')
    expect((error as unknown as {code: string}).code).toBe('outcome_unknown')
    expect(stdout).not.toContain('Reverted')
    planned.mockClear()
    for (const to of ['0', 'x', '201']) expect(exitOf((await cli(RecordRevert, [...TARGET, '--to', to])).error)).toBe(2)
    expect(planned).not.toHaveBeenCalled()
  })
})

describe('nex record history and journal', () => {
  it('shows changes and entries, and keeps control characters out', async () => {
    const history = spy(RecordHistoryReader.prototype, 'history', {changes: [{changedOn: 't', field: 'state', newValue: '2', oldValue: '1\u001B[31m', reason: '', sysId: OTHER, user: 'admin'}], hasMore: false, notes: [], record: {exists: false, sysId: REC, table: 'incident'}})
    const journal = spy(RecordHistoryReader.prototype, 'journal', {entries: [{createdBy: 'admin', createdOn: 't', element: 'work_notes', sysId: OTHER, value: 'one\r\ntwo\u0007'}], hasMore: true, notes: ['a note'], record: {sysId: REC, table: 'incident'}})
    const changed = (await cli(RecordHistory, [...TARGET, '-f', 'state', '--since', '7d'])).stdout
    expect(history).toHaveBeenCalledWith({field: 'state', limit: 20, since: '7d', sysId: REC, table: 'incident'})
    expect(changed).toContain('does not exist now')
    expect(changed).toContain('state: 1')
    expect(changed).not.toContain('\u001B')
    const written = (await cli(RecordJournal, [...TARGET, '-f', 'work_notes'])).stdout
    expect(journal).toHaveBeenCalledWith({element: 'work_notes', limit: 20, sysId: REC, table: 'incident'})
    expect(written).toMatch(/work_notes:\n {4}one\n {4}two \n/)
    expect(written).toContain('There are more')
  })
})

describe('nex bulk delete --preview-cascade', () => {
  // The field check is bulk.unit.test.ts's subject; here there is no instance to read columns from.
  const args = ['-t', 'incident', '-q', 'active=false', '--no-validate']
  const base = {deletedCount: 0, dryRun: true, errors: [], executionTimeMs: 1, matchCount: 2, success: true}
  const cascade = {cascaded: 5, job: {number: 'DM1', status: 'deleted', sysId: OTHER}, messages: [], moreLevels: true, tables: [{count: 5, table: 'task_sla'}, {count: 2, table: 'incident'}]}
  it('shows the cascade, and asks for none by default', async () => {
    const run = spy(QueryBatchOperations.prototype, 'queryDelete', {...base, cascade})
    const {stdout} = await cli(BulkDelete, [...args, '--preview-cascade'])
    expect(run).toHaveBeenCalledWith(expect.objectContaining({confirm: false, previewCascade: true}))
    for (const text of ['task_sla: 5', 'incident: 2', 'deeper levels']) expect(stdout).toContain(text)
    expect(process.exitCode).toBeUndefined()
    await cli(BulkDelete, args)
    expect(run.mock.calls[1][0]).not.toHaveProperty('previewCascade')
  })
  it.each([[{cascadeError: 'no preview here'}, 'UNKNOWN: no preview here'], [{cascade: {...cascade, job: {...cascade.job, problem: '403', status: 'left behind'}}}, 'LEFT BEHIND: preview job DM1']])('exits 1 when something is unknown or left behind %#', async (extra, text) => {
    spy(QueryBatchOperations.prototype, 'queryDelete', {...base, ...extra})
    const {error, stdout} = await cli(BulkDelete, [...args, '--preview-cascade'])
    expect(stdout).toContain(text)
    expect(exitOf(error)).toBe(1)
  })
  it('does not go with --confirm', async () => {
    const run = spy(QueryBatchOperations.prototype, 'queryDelete', base)
    expect((await cli(BulkDelete, [...args, '--preview-cascade', '--confirm'])).error).toBeDefined()
    expect(run).not.toHaveBeenCalled()
  })
})
