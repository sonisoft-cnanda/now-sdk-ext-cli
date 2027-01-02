import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {
  AccessAnalyzer, AccessAnalyzerError, FieldAccessRules, FieldBehavior, ImpersonationError, RoleGrantError, RoleGrants, RoleInspector, ServiceNowInstance, TableAPIRequest, UserImpersonation, VisibilityCheck,
} from '@sonisoft/now-sdk-ext-core'

import AccessAnalyses from '../../../src/commands/access/analyses.js'
import AccessAnalysis from '../../../src/commands/access/analysis.js'
import AccessRun from '../../../src/commands/access/run.js'
import AccessFieldWhy from '../../../src/commands/access/field-why.js'
import AclFor from '../../../src/commands/acl/for.js'
import GrantRole from '../../../src/commands/access/grant-role.js'
import RevokeRole from '../../../src/commands/access/revoke-role.js'
import GrantGroupRole from '../../../src/commands/access/grant-group-role.js'
import ContainRole from '../../../src/commands/access/contain-role.js'
import AccessCheck from '../../../src/commands/access/check.js'
import AccessGrant from '../../../src/commands/access/grant.js'
import AccessHolders from '../../../src/commands/access/holders.js'
import AccessItemCriteria from '../../../src/commands/access/item-criteria.js'
import AccessReadAs from '../../../src/commands/access/read-as.js'
import AccessRevoke from '../../../src/commands/access/revoke.js'
import AccessRoles from '../../../src/commands/access/roles.js'
import AccessRules from '../../../src/commands/access/rules.js'
import AccessSees from '../../../src/commands/access/sees.js'
import AccessSignIn from '../../../src/commands/access/sign-in.js'
import AccessUnlock from '../../../src/commands/access/unlock.js'
import BehaviorCheckFields from '../../../src/commands/behavior/check-fields.js'
import BehaviorField from '../../../src/commands/behavior/field.js'
import {cli} from '../../test_utils/authenticated-cli.js'

const ID = 'a'.repeat(32), RULE = 'b'.repeat(32), SET = 'c'.repeat(32)

const errorOf = (error: unknown) => error as {code?: string; message: string; oclif: {exit: number}}
const spy = (target: {prototype: object}, method: string, value: unknown) => jest.spyOn(target.prototype as never, method as never).mockResolvedValue(value as never) as jest.SpiedFunction<never>
const acl = {decisionType: 'allow_if', failedChecks: ['roles'], path: 'record/incident/read', result: 'failed', roles: ['itil'], sysId: RULE}
const refused = {acls: [acl], blocks: [{acls: [acl], path: 'record/incident/read', reason: 'no_rule_allows'}], decision: 'refused', operation: 'read'}
const report = (extra: object = {}) => ({
  field: null, notes: ['a note'], operations: [refused], queryRules: [{name: 'incident query', ran: true, sysId: RULE, table: 'incident'}, {name: 'idle', ran: false, sysId: RULE, table: 'global'}],
  queryRulesTruncated: false, readAsUser: {result: 'not_returned'}, record: ID, role: null, savedAs: null, table: 'incident', user: {sysId: ID, userName: 'abel'}, ...extra,
})
const plan = (extra: object = {}) => ({action: 'grant', changes: [{name: 'Desk', sysId: ID}], kind: 'group', reaches: 7, role: {name: 'itil', sysId: RULE}, skipped: [{name: 'Other', reason: 'already_granted', sysId: SET}], warnings: ['careful'], ...extra})

beforeEach(() => { process.exitCode = undefined })
afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
})

describe('access check', () => {
  it('shows which rules have to pass, the real read and the rules that ran', async () => {
    const operations = [refused, {...refused, operation: 'write'}]
    const check = spy(AccessAnalyzer, 'checkAccess', report({operations, role: {name: 'itil', heldByUser: true, operations}}))
    const {stdout} = await cli(AccessCheck, ['abel', 'incident', '-s', ID, '-o', 'read', '-o', 'write', '--with-role', 'itil'])
    for (const text of ['read: REFUSED', 'one of these rules has to pass', `${RULE}  roles itil; failed: roles`, 'the record did not come back', 'incident query', 'Note: a note']) expect(stdout).toContain(text)
    expect(stdout).not.toContain('idle')
    expect(check).toHaveBeenCalledWith({field: undefined, operations: ['read', 'write'], readAsUser: true, record: ID, save: undefined, table: 'incident', user: 'abel', withRole: 'itil'})
    expect(process.exitCode).toBeUndefined()
  })
  it('exits 1 when a question was not answered, not when nobody asked', async () => {
    spy(AccessAnalyzer, 'checkAccess', report({operations: [{acls: [], blocks: [], decision: 'not_evaluated', operation: 'read'}]}))
    await cli(AccessCheck, ['abel', 'incident'])
    expect(process.exitCode).toBe(1)
    process.exitCode = undefined
    spy(AccessAnalyzer, 'checkAccess', report({readAsUser: {reason: 'no role', result: 'not_checked'}}))
    await cli(AccessCheck, ['abel', 'incident', '-s', ID, '-o', 'read', '--no-read'])
    expect(process.exitCode).toBeUndefined()
    expect((await cli(AccessCheck, ['abel', 'incident', '-s', ID])).stdout).toContain('NOT CHECKED (no role)')
    expect(process.exitCode).toBe(1)
  })
  it('keeps JSON on stdout, refuses a field without a record, and passes the reason on as the code', async () => {
    const check = spy(AccessAnalyzer, 'checkAccess', report())
    expect(JSON.parse((await cli(AccessCheck, ['abel', 'incident', '-s', ID, '--json'])).stdout)).toMatchObject({operations: [{decision: 'refused'}]})
    check.mockClear()
    expect(errorOf((await cli(AccessCheck, ['abel', 'incident', '-f', 'state'])).error).oclif.exit).toBe(2)
    expect(errorOf((await cli(AccessCheck, ['abel', 'incident', '-s', 'x'])).error).oclif.exit).toBe(2)
    expect(check).not.toHaveBeenCalled()
    check.mockRejectedValue(new AccessAnalyzerError('analyzer_unavailable', 'no analyzer') as never)
    const failure = await cli(AccessCheck, ['abel', 'incident', '--auth', 'dev'])
    for (const line of ['App Manager:', '/now/app-manager/home', 'nex access roles abel --why --auth dev', 'sys_security_acl', 'name=incident^ORnameSTARTSWITHincident.^active=true', 'sys_script', 'collection=incident^active=true']) expect(failure.stderr).toContain(line)
    expect(errorOf(failure.error)).toMatchObject({code: 'analyzer_unavailable', message: 'no analyzer', oclif: {exit: 1}})
  })
  it.each([{role: null}, {role: {name: 'itil', operations: [{...refused, decision: 'not_evaluated'}]}}, {queryRulesTruncated: true}, {readAsUser: null}, {operations: []}])('marks incomplete JSON reports: %j', async extra => {
    const answer = report({role: {name: 'itil', operations: [refused]}, ...extra})
    spy(AccessAnalyzer, 'checkAccess', answer)
    const {stdout} = await cli(AccessCheck, ['--user', 'abel', '--table', 'incident', '--record', ID, '--operations', 'read', '--with-role', 'itil', '--json'])
    expect(JSON.parse(stdout)).toEqual(answer)
    expect(process.exitCode).toBe(1)
  })
  it.each(['allowed', 'refused', 'depends_on_record', 'not_evaluated'])('returns the named user’s table create decision: %s', async decision => {
    const operations = [{acls: [], blocks: [], decision, operation: 'create'}]
    const check = spy(AccessAnalyzer, 'checkAccess', report({operations, readAsUser: null, record: null}))
    const {stdout} = await cli(AccessCheck, ['abel', 'incident', '--operation', 'create', '--json'])
    expect(check).toHaveBeenCalledWith(expect.objectContaining({user: 'abel', table: 'incident', operations: ['create'], record: undefined, save: undefined}))
    expect(JSON.parse(stdout)).toMatchObject({operations, readAsUser: null, record: null, user: {userName: 'abel'}})
    expect(process.exitCode).toBe(decision === 'not_evaluated' ? 1 : undefined)
  })
  it('never combines an elevated analysis with an impersonated read', async () => {
    const check = spy(AccessAnalyzer, 'checkAccess', report({readAsUser: null}))
    const args = ['abel', 'incident', '--sys-id', ID, '--operation', 'read', '--elevate', 'security_admin']
    expect(errorOf((await cli(AccessCheck, args)).error).message).toContain('--no-read')
    expect(check).not.toHaveBeenCalled()
    await cli(AccessCheck, [...args, '--no-read'])
    expect(check).toHaveBeenCalledWith(expect.objectContaining({readAsUser: false, user: 'abel'}))
  })
  it('runs a saved record analysis without a real read', async () => {
    const check = spy(AccessAnalyzer, 'checkAccess', report({savedAs: SET}))
    const {stdout} = await cli(AccessRun, ['--user', 'abel', '--table', 'incident', '--record', ID, '--operations', 'read', '--save', '--json'])
    expect(JSON.parse(stdout).savedAs).toBe(SET)
    expect(check).toHaveBeenCalledWith(expect.objectContaining({record: ID, operations: ['read'], readAsUser: false, save: true}))
    expect(process.exitCode).toBeUndefined()
    expect((await cli(AccessRun, ['abel', 'incident'])).error).toBeDefined()
  })
  it('Ctrl-C waits until the session has ended, and then exits 130', async () => {
    let ended = false
    jest.spyOn(AccessAnalyzer.prototype, 'checkAccess').mockImplementation((async () => {
      process.emit('SIGINT')
      await new Promise(resolve => { setImmediate(resolve) })
      ended = true
      return report()
    }) as never)
    const {error, stderr} = await cli(AccessCheck, ['abel', 'incident', '-s', ID])
    expect([errorOf(error).oclif.exit, ended]).toEqual([130, true])
    expect(stderr).toContain('ending the impersonated session first')
  })
  it('lists and shows saved analyses', async () => {
    const analysis = {field: '', lastRun: 't', operations: 'read', record: ID, subject: {kind: 'user', name: 'Abel', sysId: ID}, sysId: SET, table: 'incident'}
    const list = spy(AccessAnalyzer, 'listAnalyses', {analyses: [analysis, analysis], hasMore: true})
    expect(JSON.parse((await cli(AccessAnalyses, ['--offset', '1', '--limit', '1', '--json'])).stdout).analyses).toEqual([analysis])
    expect(list).toHaveBeenCalledWith({limit: 2})
    expect((await cli(AccessAnalyses, [])).stdout).toContain('raise --limit')
    spy(AccessAnalyzer, 'getAnalysis', {analysis, results: [{accessHandler: '', acl: 'Passed', dataFiltration: '', operation: 'read', overall: 'Passed', sysId: ID}]})
    expect(JSON.parse((await cli(AccessAnalysis, [SET, '--json'])).stdout).analysis).toEqual(analysis)
    expect((await cli(AccessAnalyses, [SET])).stdout).toContain('read: Passed (access controls Passed, data filtration -)')
  })
})

describe('access read-as', () => {
  it.each([['--fields', 'a,,b'], ['--fields', 'x&limit=3'], ['--query', 'number=JavaScript:gs.getUserID()'], ['--query', 'x=1%0A'], ['--query', 'a=1^NQb=2'], ['--query', 'foo=bar\n'], ['--elevate', 'security_admin'], ['--impersonate', 'admin']])('refuses %s %s before impersonation', async (...args) => {
    const run = spy(UserImpersonation, 'withImpersonation', {})
    expect(errorOf((await cli(AccessReadAs, ['abel', 'incident', ...args])).error).oclif.exit).toBe(2)
    expect(run).not.toHaveBeenCalled()
  })
  it('waits for exactly one teardown on Ctrl-C even when the read fails', async () => {
    const ended = jest.fn()
    jest.spyOn(UserImpersonation.prototype, 'withImpersonation').mockImplementation((async () => {
      try {
        process.emit('SIGINT')
        throw new Error('read failed')
      } finally {
        await new Promise(resolve => { setImmediate(resolve) })
        ended()
      }
    }) as never)
    expect(errorOf((await cli(AccessReadAs, ['abel', 'incident'])).error).oclif.exit).toBe(130)
    expect(ended).toHaveBeenCalledTimes(1)
  })
  it('reads on the impersonated instance only', async () => {
    const as = new ServiceNowInstance({alias: 'as'})
    const impersonate = jest.spyOn(UserImpersonation.prototype, 'withImpersonation').mockImplementation(((_user: string, run: (...args: unknown[]) => unknown) => run(as, {sysId: ID, userName: 'abel'})) as never)
    const get = jest.spyOn(TableAPIRequest.prototype, 'get').mockImplementation((function (this: {snInstance: unknown}) {
      expect(this.snInstance).toBe(as)
      return Promise.resolve({bodyObject: {result: [{number: 'INC1\u001B[31m'}]}})
    }) as never)
    const {stdout} = await cli(AccessReadAs, ['abel', 'incident', '-q', 'active=true', '-f', 'number', '-l', '5'])
    expect(stdout).toContain('1 record(s) as abel')
    expect(stdout).not.toContain('\u001B')
    expect(get.mock.calls[0][1]).toMatchObject({sysparm_fields: 'number', sysparm_limit: 5, sysparm_query: 'active=true'})
    impersonate.mockRejectedValue(new ImpersonationError('not_permitted', 'abel'))
    expect(errorOf((await cli(AccessReadAs, ['abel', 'incident'])).error).code).toBe('not_permitted')
    impersonate.mockClear()
    expect(errorOf((await cli(AccessReadAs, ['abel', '../x'])).error).oclif.exit).toBe(2)
    expect(impersonate).not.toHaveBeenCalled()
  })
})

describe('changing roles', () => {
  it.each([AccessGrant, AccessRevoke, ContainRole])('%p refuses mixed recipients and empty update sets before planning', async Class => {
    const planned = spy(RoleGrants, 'plan', plan()), apply = spy(RoleGrants, 'apply', {changed: [], failed: []})
    const confirm = Class === AccessRevoke ? ['--yes', '--expect-count', '1'] : ['--yes']
    for (const flags of [['--group', 'Desk'], ['--update-set', ''], ['--update-set=']]) {
      const {error} = await cli(Class, ['itil', '--in-role', 'parent', ...flags, ...confirm])
      expect(error).toMatchObject({oclif: {exit: 2}})
      expect(planned).not.toHaveBeenCalled()
      expect(apply).not.toHaveBeenCalled()
    }
  })
  it.each([[AccessGrant, 'grant'], [AccessRevoke, 'revoke']] as const)('%p shows the plan, and changes with --yes only', async (Class, action) => {
    const planned = spy(RoleGrants, 'plan', plan({action})), apply = spy(RoleGrants, 'apply', {changed: [{}], failed: []})
    const {stderr, stdout} = await cli(Class, ['itil', '--group', 'Desk', '--group', 'Other'])
    expect(planned).toHaveBeenCalledWith({action, kind: 'group', recipients: ['Desk', 'Other'], role: 'itil'})
    for (const text of ['group Desk', 'not group Other: has it already', 'reaches 7 active user(s)', 'Nothing was changed']) expect(stdout).toContain(text)
    expect(stderr).toContain('careful')
    expect(apply).not.toHaveBeenCalled()
    expect((await cli(Class, ['itil', '-g', 'Desk', '--yes', ...(action === 'revoke' ? ['--expect-count', '1'] : [])])).stdout).toContain('1 group(s); read back')
    expect(apply).toHaveBeenCalledTimes(1)
  })
  it.each([[GrantRole, 'user'], [GrantGroupRole, 'group'], [ContainRole, 'in-role'], [RevokeRole, 'user']] as const)('previews %p without applying', async (Class, flag) => {
    const preview = plan({action: Class === RevokeRole ? 'revoke' : 'grant'})
    const planned = spy(RoleGrants, 'plan', preview), apply = spy(RoleGrants, 'apply', {})
    const {stdout} = await cli(Class, ['itil', `--${flag}`, 'Desk', '--json'])
    expect(JSON.parse(stdout)).toEqual(preview)
    expect(planned).toHaveBeenCalledWith({action: preview.action, kind: flag === 'in-role' ? 'role' : flag, recipients: ['Desk'], role: 'itil'})
    expect(apply).not.toHaveBeenCalled()
  })
  it('requires exact direct revoke count and prints a shell-quoted rerun', async () => {
    const planned = spy(RoleGrants, 'plan', plan({action: 'revoke'})), apply = spy(RoleGrants, 'apply', {})
    expect(errorOf((await cli(RevokeRole, ['itil', '--user', 'abel', '--yes'])).error).message).toContain('--expect-count')
    expect(planned).not.toHaveBeenCalled()
    const args = ['itil', '--group', 'Service Desk', '--auth', 'dev']
    expect((await cli(AccessRevoke, args)).stdout).toContain("nex access revoke itil --group 'Service Desk' --auth dev --yes --expect-count 1")
    for (const count of ['0', '2', '1.5', '1x']) expect((await cli(AccessRevoke, [...args, '--yes', '--expect-count', count])).error).toBeDefined()
    expect(apply).not.toHaveBeenCalled()
  })
  it('captures a role in a role in the named set, and exits 1 on a failure, also with --json', async () => {
    spy(RoleGrants, 'plan', plan({kind: 'role'}))
    const apply = spy(RoleGrants, 'apply', {changed: [], failed: [{name: 'x', reason: 'no', sysId: ID}]})
    const {stderr, stdout} = await cli(AccessGrant, ['itil', '--in-role', 'x', '--update-set', SET, '--yes', '--json'])
    expect(apply.mock.calls[0][1]).toEqual({updateSet: SET})
    expect(stderr).toContain('FAILED for x')
    expect(JSON.parse(stdout)).toMatchObject({failed: [{}]})
    expect(process.exitCode).toBe(1)
  })
  it('has nothing to do for an empty plan, needs one kind of recipient, and explains a plan that no longer holds', async () => {
    const planned = spy(RoleGrants, 'plan', plan({changes: []})), apply = spy(RoleGrants, 'apply', {})
    expect((await cli(AccessGrant, ['itil', '-u', 'abel', '--yes'])).stdout).toContain('nothing to change')
    expect(apply).not.toHaveBeenCalled()
    planned.mockClear()
    for (const argv of [['itil'], ['itil', '-u', 'a', '-g', 'b'], ['itil', '-u', 'a', '--update-set', SET]]) expect((await cli(AccessGrant, argv)).error).toBeDefined()
    expect(planned).not.toHaveBeenCalled()
    spy(RoleGrants, 'plan', plan())
    apply.mockRejectedValue(new RoleGrantError('changed_since', 'changed') as never)
    expect(errorOf((await cli(AccessGrant, ['itil', '-g', 'Desk', '--yes'])).error).code).toBe('changed_since')
  })
  it('unlocks with --yes only', async () => {
    const unlock = spy(RoleGrants, 'unlockUser', {unlocked: true, user: {name: 'abel', sysId: ID}})
    spy(RoleInspector, 'signInState', {findings: [{fact: 'locked_out'}], user: {name: 'Abel', sysId: ID, userName: 'abel'}})
    expect((await cli(AccessUnlock, ['abel'])).stdout).toContain('nex access unlock abel --yes')
    expect(unlock).not.toHaveBeenCalled()
    expect((await cli(AccessUnlock, ['abel', '--yes'])).stdout).toContain('unlocked; read back')
  })
})

describe('reading roles, rules and visibility', () => {
  it('shows how a role is held, by whom, and what blocks a sign-in', async () => {
    const role = {direct: true, paths: [{group: null, roles: ['itil']}, {group: 'Desk', roles: ['x', 'itil']}], role: 'itil'}, user = {name: 'Abel', sysId: ID, userName: 'abel'}
    const roles = spy(RoleInspector, 'rolesOf', {roles: [role], user})
    expect((await cli(AccessRoles, ['abel'])).stdout).toContain('itil  (given directly: itil, and 1 other way(s))')
    expect((await cli(AccessRoles, ['abel', '-r', 'itil'])).stdout).toContain('group "Desk": x > itil')
    roles.mockResolvedValue({roles: [], user} as never)
    expect((await cli(AccessRoles, ['abel', '-r', 'itil'])).stdout).toContain('does not have itil')
    spy(RoleInspector, 'holdersOf', {hasMore: true, holders: [{active: false, direct: true, inherited: true, name: 'Abel', sysId: ID, userName: 'abel'}], role: {name: 'itil', sysId: RULE}, total: null})
    const {stdout} = await cli(AccessHolders, ['itil', '--direct'])
    for (const text of ['direct and inherited  not active', 'unknown number', 'raise --limit']) expect(stdout).toContain(text)
    spy(RoleInspector, 'signInState', {failedSignIns: [{from: '10.0.0.1', on: 't'}], findings: [{effect: 'blocks', fact: 'locked_out', text: 'locked'}], lastSignIn: '', user, verdict: 'blocked'})
    expect((await cli(AccessSignIn, ['abel'])).stdout).toMatch(/BLOCKED[^]*blocks: locked[^]*from 10\.0\.0\.1/)
  })
  it('filters rules by operation and use', async () => {
    const rule = (name: string, use: string) => ({active: true, adminOverrides: false, decisionType: 'allow_if', hasCondition: true, hasScript: false, hiddenRoles: 1, level: 'table', limited: false, name, roles: ['itil'], sysId: RULE, use})
    spy(FieldAccessRules, 'forField', {definedOn: 'task', field: 'state', notes: [], operations: [{hidden: 2, operation: 'read', rules: [rule('incident', 'used'), rule('*', 'not_used')]}, {hidden: 0, operation: 'write', rules: []}], table: 'incident', type: 'integer'})
    expect(JSON.parse((await cli(AclFor, ['incident.state', '--json'])).stdout).table).toBe('incident')
    const {stdout} = await cli(AccessRules, ['incident', 'state', '-o', 'read', '--used'])
    for (const text of ['2 more that you may not read', 'USED', 'roles itil, 1 hidden; condition; binds admins too']) expect(stdout).toContain(text)
    expect(stdout).not.toMatch(/not used|write:/)
  })
  it.each(['--kb', '--knowledge-base'])('rejects --item together with %s before checking visibility', async flag => {
    const item = spy(VisibilityCheck, 'catalogItem', {}), knowledge = spy(VisibilityCheck, 'knowledge', {})
    const {error} = await cli(AccessSees, ['abel', '--item', 'Laptop', flag, 'IT'])
    expect(error).toMatchObject({oclif: {exit: 2}})
    expect(item).not.toHaveBeenCalled()
    expect(knowledge).not.toHaveBeenCalled()
  })
  it('says who sees an item or article', async () => {
    const user = {sysId: ID, userName: 'abel'}, criterion = (matches: boolean | null) => ({matches, name: 'c', sysId: RULE})
    const item = spy(VisibilityCheck, 'catalogItem', {availableFor: [criterion(false), criterion(null)], item: {active: true, name: 'Laptop', sysId: ID}, notAvailableFor: [], notes: [], user, visible: false})
    expect((await cli(AccessSees, ['abel', '--item', 'Laptop'])).stdout).toMatch(/does NOT see Laptop[^]*not met  c[^]*FAILED/)
    expect(item).toHaveBeenCalledWith('Laptop', 'abel')
    expect(JSON.parse((await cli(AccessItemCriteria, ['Laptop', '--user', 'abel', '--json'])).stdout).availableFor).toEqual([criterion(false), criterion(null)])
    expect(item).toHaveBeenLastCalledWith('Laptop', 'abel')
    const empty = {canContribute: [], canRead: [criterion(true)], cannotContribute: [], cannotRead: []}
    const knowledge = spy(VisibilityCheck, 'knowledge', {access: 'read', article: null, articleCriteria: null, baseCriteria: empty, byRole: false, knowledgeBase: {title: 'IT'}, notes: [], user})
    expect((await cli(AccessSees, ['abel', '--knowledge-base', 'IT'])).stdout).toContain('may read IT')
    expect(knowledge).toHaveBeenCalledWith({knowledgeBase: 'IT'}, 'abel')
    expect((await cli(AccessSees, ['abel'])).error).toBeDefined()
  })
})

describe('behavior field and check-fields', () => {
  it('shows the effects in order', async () => {
    const state = {onForm: 'yes', onServer: 'no'}
    spy(FieldBehavior, 'explain', {clientScripts: [{name: 's', sysId: ID, table: 'incident', type: 'onLoad'}], definedOn: 'incident', effects: [{applies: 'unknown', name: 'On hold', property: 'read_only', reason: 'a script', source: 'ui_policy', sysId: RULE, value: false, where: 'form'}], field: 'x', hidden: state, mandatory: state, notes: [], readOnly: state, table: 'incident', type: 'string'})
    expect(JSON.parse((await cli(AccessFieldWhy, ['incident.x', '--record', ID, '--json'])).stdout).field).toBe('x')
    const {stdout} = await cli(BehaviorField, ['x', '-t', 'incident', '-s', ID])
    for (const text of ['mandatory: yes on the form, no for API calls', 'UI policy "On hold": not read-only, only on forms; UNKNOWN, a script', 'onLoad "s"']) expect(stdout).toContain(text)
  })
  it('exits 1 on names that a write would drop, and refuses data that is no object', async () => {
    const check = spy(FieldBehavior, 'checkFields', {displayConditions: ['conditions'], table: 't', unknown: [{name: 'condition', suggestions: ['conditions']}]})
    expect((await cli(BehaviorCheckFields, ['t', '-d', '{"condition":1}'])).stdout).toContain('did you mean conditions?')
    expect(process.exitCode).toBe(1)
    check.mockClear()
    for (const data of ['[1]', 'x', 'null']) expect(errorOf((await cli(BehaviorCheckFields, ['t', '-d', data])).error).oclif.exit).toBe(2)
    expect(check).not.toHaveBeenCalled()
  })
})
