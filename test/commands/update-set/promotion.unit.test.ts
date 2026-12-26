import {captureOutput} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {
  CustomizationInventory, RetrievedUpdateSetManager, ServiceNowInstance, SkippedUpdateError, SkippedUpdateReview, UpdateSetPromotionError, WorkingSetManager,
} from '@sonisoft/now-sdk-ext-core'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

import UpdateSetCommit from '../../../src/commands/update-set/commit.js'
import UpdateSetCompare from '../../../src/commands/update-set/compare.js'
import UpdateSetDecide from '../../../src/commands/update-set/decide.js'
import UpdateSetLoad from '../../../src/commands/update-set/load.js'
import UpdateSetPreview from '../../../src/commands/update-set/preview.js'
import UpdateSetProblems from '../../../src/commands/update-set/problems.js'
import UpdateSetRecapture from '../../../src/commands/update-set/recapture.js'
import UpdateSetRetrieve from '../../../src/commands/update-set/retrieve.js'
import UpdateSetRetrieved from '../../../src/commands/update-set/retrieved.js'
import UpdateSetSources from '../../../src/commands/update-set/sources.js'
import UpgradeCustomizations from '../../../src/commands/upgrade/customizations.js'
import UpgradeRetain from '../../../src/commands/upgrade/retain.js'
import UpgradeRevert from '../../../src/commands/upgrade/revert.js'
import UpgradeSkipped from '../../../src/commands/upgrade/skipped.js'
import {AuthenticatedCommand} from '../../../src/common/authenticated-command.js'

const SET = 'a'.repeat(32), SECOND = 'b'.repeat(32), PROBLEM = 'c'.repeat(32), RUN = 'd'.repeat(32)

/** Real oclif parsing and --json output; only login, logging and policy set-up are replaced. */
async function cli(Class: {run(argv: string[], opts: string): Promise<unknown>}, argv: string[]) {
  jest.spyOn(AuthenticatedCommand.prototype as never, 'init' as never).mockImplementation((async function (this: {
    _logger: unknown; args: unknown; ctor: typeof AuthenticatedCommand; flags: unknown; instance: ServiceNowInstance; parse(options: object): Promise<{args: unknown; flags: unknown}>
  }) {
    const {args, flags} = await this.parse({args: this.ctor.args, baseFlags: AuthenticatedCommand.baseFlags, enableJsonFlag: this.ctor.enableJsonFlag, flags: this.ctor.flags, strict: this.ctor.strict})
    Object.assign(this, {_logger: {debug() {}, error() {}, info() {}, warn() {}}, args, flags, instance: new ServiceNowInstance({alias: 'unit-test'})});
    (this as unknown as {checkInput(): void}).checkInput()
  }) as never)
  for (const [method, stream] of [['log', process.stdout], ['error', process.stderr], ['warn', process.stderr]] as const) {
    jest.spyOn(console, method).mockImplementation((...parts: unknown[]) => { stream.write(parts.map(String).join(' ') + '\n') })
  }

  return captureOutput(async () => Class.run(argv, process.cwd()), {stripAnsi: true})
}

const exitOf = (error: unknown): number => (error as {oclif: {exit: number}}).oclif.exit
const spy = (method: string, value: unknown, target: object = RetrievedUpdateSetManager.prototype) => jest.spyOn(target as never, method as never).mockResolvedValue(value as never) as jest.SpiedFunction<never>
const set = (extra: object = {}) => ({application: 'Global', localUpdateSet: null, name: 'Sprint', remoteSysId: '', state: 'previewed', sysId: SET, ...extra})
const problem = (extra: object = {}) => ({decided: false, description: 'Missing', missing: null, status: '', sysId: PROBLEM, type: 'error', update: {name: 'sys_x', sysId: SECOND}, ...extra})
const contents = (extra: object = {}) => ({set: set(), skipped: 1, summary: [{action: 'INSERT_OR_UPDATE', count: 3, type: 'Business Rule'}, {action: 'DELETE', count: 1, type: 'Script Include'}], truncated: false, updates: [], ...extra})
const found = (...problems: object[]) => ({problems, truncated: false, undecided: problems.filter(entry => !(entry as {decided: boolean}).decided).length})
let dir: string

beforeEach(() => {
  process.exitCode = undefined
  dir = mkdtempSync(join(tmpdir(), 'nex-promo-'))
  jest.spyOn(RetrievedUpdateSetManager.prototype, 'get').mockImplementation((async (name: string) => set(name === 'Second' ? {name, sysId: SECOND} : {})) as never)
  spy('listProblems', found())
  jest.spyOn(RetrievedUpdateSetManager.prototype, 'contents').mockImplementation((async (sysId: string) => contents({set: set({sysId})})) as never)
})
afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
  rmSync(dir, {force: true, recursive: true})
})

describe('reading', () => {
  it('lists sources and sets, and what one holds', async () => {
    spy('listSources', [{active: false, name: 'Dev', sysId: SET, type: '', url: 'https://dev'}])
    const list = spy('list', [set()])
    expect((await cli(UpdateSetSources, [])).stdout).toContain('NOT ACTIVE')
    await cli(UpdateSetRetrieved, ['--state', 'loaded', '-l', '5'])
    expect(list).toHaveBeenCalledWith({limit: 5, state: 'loaded'})
    const {stdout} = await cli(UpdateSetRetrieved, ['Sprint'])
    for (const text of ['3 Business Rule', '1 Script Include (delete)', '1 update(s) left out']) expect(stdout).toContain(text)
  })
  it('lists problems, and only undecided ones when asked', async () => {
    spy('listProblems', found(problem(), problem({decided: true, status: 'ignored', sysId: RUN})))
    const {stdout} = await cli(UpdateSetProblems, ['Sprint', '--undecided', '--json'])
    expect(JSON.parse(stdout)).toMatchObject({problems: [{sysId: PROBLEM}], undecided: 1})
  })
})

describe('bringing a set here', () => {
  it('retrieves with the source and follows it', async () => {
    const retrieve = spy('retrieve', set({state: 'loaded'}))
    expect((await cli(UpdateSetRetrieve, [SET, '--source', 'Dev', '--timeout', '30'])).stdout).toContain(`Next: nex update-set preview ${SET}`)
    expect(retrieve).toHaveBeenCalledWith(SET, 'Dev', expect.objectContaining({signal: expect.any(AbortSignal), timeoutMs: 30_000}))
    expect(exitOf((await cli(UpdateSetRetrieve, ['Sprint', '--source', 'Dev'])).error)).toBe(2)
  })
  it('--dry-run checks the file without an instance; a bad file is an error', async () => {
    const load = spy('loadFromXml', {}), file = join(dir, 'x.xml')
    writeFileSync(file, '<x/>')
    const {error} = await cli(UpdateSetLoad, [file, '--dry-run'])
    expect(error?.message).toContain('not an XML export')
    expect(exitOf((await cli(UpdateSetLoad, [join(dir, 'none.xml')])).error)).toBe(2)
    expect(load).not.toHaveBeenCalled()
    expect((UpdateSetLoad.prototype as unknown as {needsInstance(): boolean}).needsInstance.call({flags: {'dry-run': true}})).toBe(false)
  })
  it('says loaded, already there, recovered or different', async () => {
    const file = join(dir, 'x.xml'), inspection = {members: [1], name: 'Sprint', summary: [{action: 'DELETE', count: 1, table: 'sys_script'}]}
    writeFileSync(file, 'content')
    const load = spy('loadFromXml', {alreadyLoaded: false, inspection, membersVerified: true, recoveredAfterError: true, set: set({state: 'loaded'})})
    const loaded = await cli(UpdateSetLoad, [file])
    expect(load).toHaveBeenCalledWith('content')
    expect(loaded.stdout).toContain('Loaded; every update read back')
    expect(loaded.stderr).toContain('reported an error, but')
    spy('loadFromXml', {alreadyLoaded: true, inspection, membersVerified: false, recoveredAfterError: false, set: set({state: 'committed'})})
    const again = await cli(UpdateSetLoad, [file])
    expect(again.stdout).toContain('nothing was sent')
    expect(again.stdout).not.toContain('Next:')
    expect(again.stderr).toContain('WARNING')
  })
})

describe('preview', () => {
  it('shows problems and what comes next', async () => {
    const preview = spy('preview', {...found(problem()), clean: false, set: set()})
    const {stdout} = await cli(UpdateSetPreview, ['Sprint'])
    expect(preview).toHaveBeenCalledWith(SET, expect.objectContaining({timeoutMs: 600_000}))
    expect(stdout).toContain('UNDECIDED  Missing')
    expect(stdout).toContain(`nex update-set decide ${SET}`)
  })
  it('does not discard decisions unless told to', async () => {
    const preview = spy('preview', {...found(), clean: true, set: set()})
    spy('listProblems', found(problem({decided: true, status: 'skipped'})))
    // What is on the instance stops it, not the command line.
    expect(exitOf((await cli(UpdateSetPreview, ['Sprint'])).error)).toBe(1)
    expect(preview).not.toHaveBeenCalled()
    expect((await cli(UpdateSetPreview, ['Sprint', '--discard-decisions'])).stdout).toContain('Next: nex update-set commit')
  })
})

describe('decide', () => {
  const plan = {action: {}, alreadyDecided: false, decision: 'skip', effect: 'The commit leaves this update out.', problem: problem(), sameUpdate: [problem({sysId: RUN})], set: set()}
  it('needs one decision, shows the effect, and records it only with --yes', async () => {
    const planned = spy('planDecision', plan), apply = spy('applyDecision', {...found(), problem: problem({status: 'skipped'})})
    expect((await cli(UpdateSetDecide, ['Sprint', PROBLEM])).error).toBeDefined()
    expect((await cli(UpdateSetDecide, ['Sprint', PROBLEM, '--skip', '--accept'])).error).toBeDefined()
    expect(planned).not.toHaveBeenCalled()
    const shown = await cli(UpdateSetDecide, ['Sprint', PROBLEM, '--skip'])
    expect(shown.stdout).toContain('Nothing was changed')
    expect(shown.stdout).toContain('Other problems of the same update')
    expect(apply).not.toHaveBeenCalled()
    expect((await cli(UpdateSetDecide, ['Sprint', PROBLEM, '--skip', '--yes'])).stdout).toContain('Decided; read back: skipped')
    expect(planned).toHaveBeenLastCalledWith(SET, PROBLEM, 'skip')
    expect(apply).toHaveBeenCalledWith(plan)
  })
  it('does nothing about one that was decided this way', async () => {
    spy('planDecision', {...plan, alreadyDecided: true, sameUpdate: []})
    const apply = spy('applyDecision', {})
    expect((await cli(UpdateSetDecide, ['Sprint', PROBLEM, '--skip', '--yes'])).stdout).toContain('decided this way already')
    expect(apply).not.toHaveBeenCalled()
  })
})

describe('commit', () => {
  it('without --yes shows what it would apply and commits nothing', async () => {
    const commit = spy('commit', set()), {stdout} = await cli(UpdateSetCommit, ['Sprint'])
    expect(stdout).toContain('3 Business Rule')
    expect(stdout).toContain('Nothing was changed')
    expect(commit).not.toHaveBeenCalled()
  })
  it('commits one set', async () => {
    const commit = spy('commit', set({state: 'committed'}))
    const {stdout} = await cli(UpdateSetCommit, ['Sprint', '--yes', '--timeout', '60', '--json'])
    expect(commit).toHaveBeenCalledWith(SET, expect.objectContaining({timeoutMs: 60_000}))
    expect(JSON.parse(stdout)).toMatchObject([{state: 'committed'}])
  })
  it('several sets need --ordered, and keep their order', async () => {
    const commit = spy('commitOrdered', [set({state: 'committed'})])
    expect(exitOf((await cli(UpdateSetCommit, ['Second', 'Sprint', '--yes'])).error)).toBe(2)
    expect(commit).not.toHaveBeenCalled()
    await cli(UpdateSetCommit, ['Second', 'Sprint', '--ordered', '--yes', '--timeout', '60'])
    expect(commit).toHaveBeenCalledWith([SECOND, SET], expect.objectContaining({timeoutMs: 60_000}))
  })
  it('names undecided problems, and an unknown outcome is an error with its reason', async () => {
    spy('listProblems', found(problem()))
    expect((await cli(UpdateSetCommit, ['Sprint'])).stdout).toContain('1 undecided problem(s); it cannot be committed')
    jest.spyOn(RetrievedUpdateSetManager.prototype, 'commit').mockRejectedValue(new UpdateSetPromotionError('outcome_unknown', 'It may still be running. Look at the set.') as never)
    const {error, stdout} = await cli(UpdateSetCommit, ['Sprint', '--yes'])
    expect((error as unknown as {code: string}).code).toBe('outcome_unknown')
    expect(exitOf(error)).toBe(1)
    expect(stdout).not.toContain('Committed')
  })
  it('Ctrl-C stops following and says that the commit carries on', async () => {
    jest.spyOn(RetrievedUpdateSetManager.prototype, 'commit').mockImplementation((async (_id: string, {signal}: {signal: AbortSignal}) => {
      setTimeout(() => process.emit('SIGINT'), 10)
      await new Promise<void>(resolve => { signal.addEventListener('abort', () => resolve()) })
      throw new UpdateSetPromotionError('outcome_unknown', 'Stopped following.')
    }) as never)
    const {error, stderr} = await cli(UpdateSetCommit, ['Sprint', '--yes'])
    expect(stderr).toContain('no longer following the operation, which carries on')
    expect((error as unknown as {code: string}).code).toBe('outcome_unknown')
  })
})

it('compare refuses what goes together badly, before it logs in to the source', async () => {
  expect((await cli(UpdateSetCompare, ['--source', 'dev', '--set', SET, '--since', '7d'])).error).toBeDefined()
  expect(exitOf((await cli(UpdateSetCompare, ['--source', 'dev', '--set', 'x'])).error)).toBe(2)
})

it('recapture passes the record and the set on', async () => {
  const recapture = spy('recaptureRecord', {capture: RUN, fields: 9, name: 'sys_script_x', updateSet: {name: 'Mine'}}, WorkingSetManager.prototype)
  expect((await cli(UpdateSetRecapture, ['-t', 'sys_script', '-s', PROBLEM, '--update-set', SET])).stdout).toContain('9 fields match the record')
  expect(recapture).toHaveBeenCalledWith({sysId: PROBLEM, table: 'sys_script', updateSet: SET})
})

describe('nex upgrade', () => {
  const finding = {changed: true, disposition: '4', dispositionLabel: 'Skipped', modCount: '1', name: 'My rule', resolution: 'not_reviewed', sysId: PROBLEM, type: 'Business Rule', updateName: 'sys_script_x', upgrade: {name: 'Xanadu', sysId: ''}}
  const version = {createdBy: 'admin', createdOn: 't', number: 1, revertedFrom: null, source: {name: 'My set', table: ''}, state: 'current', sysId: SET}
  const review = {finding, record: {}, revert: {changes: [{fields: [{after: 'false', before: 'true', field: 'active', status: 'changed'}], label: 'My rule', status: 'changed', sysId: SET, table: 'sys_script'}], drift: ['order'], from: version, to: {...version, number: 2}}}
  const on = SkippedUpdateReview.prototype
  it('lists findings and reviews one', async () => {
    const list = spy('list', {findings: [finding], hasMore: true}, on)
    spy('review', review, on)
    expect((await cli(UpgradeSkipped, ['--include-unchanged'])).stdout).toContain('1 finding(s) to review. There are more')
    expect(list).toHaveBeenCalledWith({includeUnchanged: true, limit: 20})
    const {stdout} = await cli(UpgradeSkipped, [PROBLEM])
    for (const text of ['active: true -> false', 'overwritten by a revert: order']) expect(stdout).toContain(text)
  })
  it.each([['retain', UpgradeRetain], ['revert', UpgradeRevert]] as const)('%s changes nothing without --yes', async (method, Command) => {
    spy('review', review, on)
    const decide = spy(method, {decision: method, finding, reverted: {executionId: RUN, unverified: ['sys_script.secret']}}, on)
    expect((await cli(Command, [PROBLEM])).stdout).toContain('Nothing was changed')
    expect(decide).not.toHaveBeenCalled()
    const {stderr, stdout} = await cli(Command, [PROBLEM, '--yes'])
    expect(decide).toHaveBeenCalledTimes(1)
    expect((decide.mock.calls[0] as unknown[])[0]).toBe(review)
    expect(stdout).toContain('read back')
    expect(stderr.includes(`nex exec rollback ${RUN}`)).toBe(method === 'revert')
    expect(stderr.includes('not checked: sys_script.secret')).toBe(method === 'revert')
  })
  it('revert --json keeps stdout to the result, and still warns and says how to undo it', async () => {
    spy('review', review, on)
    spy('revert', {decision: 'revert', finding, reverted: {executionId: RUN, unverified: []}}, on)
    const {stderr, stdout} = await cli(UpgradeRevert, [PROBLEM, '--yes', '--json'])
    expect(JSON.parse(stdout)).toMatchObject({decision: 'revert'})
    expect(stderr).toContain('overwritten by a revert: order')
    expect(stderr).toContain(`nex exec rollback ${RUN}`)
  })
  it('keeps the reason of a refusal', async () => {
    spy('review', {...review, problem: 'No base.', revert: null}, on)
    jest.spyOn(on, 'revert').mockRejectedValue(new SkippedUpdateError('reverted_not_marked', 'It was reverted, but not marked.') as never)
    expect((await cli(UpgradeRevert, [PROBLEM])).stdout).toContain('Cannot be reverted: No base.')
    expect(((await cli(UpgradeRevert, [PROBLEM, '--yes'])).error as unknown as {code: string}).code).toBe('reverted_not_marked')
  })
  it('lists customizations and compares with an earlier run', async () => {
    const file = {application: {name: 'Global', sysId: ''}, changedBy: 'admin', changedOn: 't', deleted: false, kind: 'modified', name: 'My rule', openFindings: [PROBLEM], type: 'Business Rule', updateName: 'sys_script_x', updateSet: {name: 'My set', sysId: ''}, versionSysId: '1'}
    const report = {complete: false, customizations: [file], notes: ['a note'], read: 1, total: 2}
    const list = spy('list', report, CustomizationInventory.prototype)
    const {stdout} = await cli(UpgradeCustomizations, ['--application', 'global', '--kind', 'modified', '--since', '7d'])
    expect(list).toHaveBeenCalledWith({application: 'global', kind: 'modified', maxRead: 5000, since: '7d'})
    for (const text of ['skipped by an upgrade', '1 file(s) (INCOMPLETE)', 'a note']) expect(stdout).toContain(text)
    const baseline = join(dir, 'before.json')
    writeFileSync(baseline, JSON.stringify({...report, customizations: []}))
    const compared = (await cli(UpgradeCustomizations, ['--baseline', baseline])).stdout
    expect(compared).toContain('New: 1')
    expect(compared).toContain('NOT RELIABLE')
    writeFileSync(baseline, '{}')
    expect(exitOf((await cli(UpgradeCustomizations, ['--baseline', baseline])).error)).toBe(2)
  })
})
