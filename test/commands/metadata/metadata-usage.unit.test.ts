/**
 * What the metadata and ACL commands refuse as a usage error (exit 2), before a credential is looked for.
 *
 * The credential lookup always fails here, as it does against an empty store: a command line that is accepted
 * ends with exit 3, and one that is refused ends with exit 2 without the lookup having been tried. Both
 * cases seen on a real instance are here: nex metadata delete with a --confirm-sys-id that does not match, and
 * nex metadata column remove with a --confirm that does not match. Each exited 1.
 */
import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'

const resolveSessionCredentials = jest.fn<(alias: string) => Promise<unknown>>()
const actual = await import('@sonisoft/now-sdk-ext-core')
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({...actual, resolveSessionCredentials}))

const {default: AclAddRole} = await import('../../../src/commands/acl/add-role.js')
const {default: AclCreate} = await import('../../../src/commands/acl/create.js')
const {default: AclDelete} = await import('../../../src/commands/acl/delete.js')
const {default: AclList} = await import('../../../src/commands/acl/list.js')
const {default: AclRemoveRole} = await import('../../../src/commands/acl/remove-role.js')
const {default: AclShow} = await import('../../../src/commands/acl/show.js')
const {default: AclUpdate} = await import('../../../src/commands/acl/update.js')
const {default: MetadataChoiceGet} = await import('../../../src/commands/metadata/choice/get.js')
const {default: MetadataChoiceRemove} = await import('../../../src/commands/metadata/choice/remove.js')
const {default: MetadataChoiceSet} = await import('../../../src/commands/metadata/choice/set.js')
const {default: MetadataColumnAdd} = await import('../../../src/commands/metadata/column/add.js')
const {default: MetadataColumnRemove} = await import('../../../src/commands/metadata/column/remove.js')
const {default: MetadataDelete} = await import('../../../src/commands/metadata/delete.js')
const {default: MetadataInsert} = await import('../../../src/commands/metadata/insert.js')
const {default: MetadataLayoutGet} = await import('../../../src/commands/metadata/layout/get.js')
const {default: MetadataLayoutSet} = await import('../../../src/commands/metadata/layout/set.js')
const {default: MetadataListLayoutGet} = await import('../../../src/commands/metadata/list-layout/get.js')
const {default: MetadataListLayoutSet} = await import('../../../src/commands/metadata/list-layout/set.js')
const {default: MetadataUpdate} = await import('../../../src/commands/metadata/update.js')

const ID = '0123456789abcdef0123456789abcdef'
const OTHER = 'fedcba9876543210fedcba9876543210'
const SET = ['--scope', 'x_acme', '--update-set', ID]

type Runnable = {run(argv: string[]): Promise<unknown>}
type Failure = Error & {code?: string; oclif?: {exit?: number}; suggestions?: string[]}

async function failure(command: Runnable, argv: string[]): Promise<Failure> {
  try {
    await command.run(['--auth', 'test', ...argv])
  } catch (error) {
    return error as Failure
  }

  throw new Error('the command did not fail')
}

beforeEach(() => {
  resolveSessionCredentials.mockReset()
  resolveSessionCredentials.mockRejectedValue(Object.assign(new Error('No credentials found for alias "test".'), {code: 'NEX_AUTH_ALIAS_NOT_FOUND'}))
})
afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
})

const refused: Array<[string, Runnable, string[], string]> = [
  ['metadata delete: --confirm-sys-id does not match --sys-id', MetadataDelete,
    ['--table', 'sys_script_include', '--sys-id', ID, '--scope', 'x_acme', '--confirm-table', 'sys_script_include', '--confirm-sys-id', OTHER],
    'Delete confirmation must match --table and --sys-id exactly. Nothing was deleted.'],
  ['metadata delete: --confirm-table does not match --table', MetadataDelete,
    ['--table', 'sys_script_include', '--sys-id', ID, '--scope', 'x_acme', '--confirm-table', 'sys_script', '--confirm-sys-id', ID],
    'Delete confirmation must match --table and --sys-id exactly. Nothing was deleted.'],
  ['metadata delete: an invalid sys_id', MetadataDelete,
    ['--table', 'sys_script_include', '--sys-id', 'abc', '--scope', 'x_acme', '--confirm-table', 'sys_script_include', '--confirm-sys-id', 'abc'], '--sys-id has an invalid identifier.'],
  ['metadata column remove: --confirm does not match <table>.<column>', MetadataColumnRemove,
    ['--table', 'incident', '--column', 'u_root_cause', '--confirm', 'incident.u_rootcause', ...SET], '--confirm must name the table and column being removed, as <table>.<column>.'],
  ['metadata column remove: an invalid column name', MetadataColumnRemove,
    ['--table', 'incident', '--column', 'Root Cause', '--confirm', 'incident.Root Cause', ...SET], '--column has an invalid identifier.'],
  ['metadata column add: --type reference without --reference', MetadataColumnAdd,
    ['--table', 'incident', '--column', 'approver', '--label', 'Approver', '--type', 'reference', ...SET], '--type reference needs --reference <table>.'],
  ['metadata choice get: an invalid column name', MetadataChoiceGet, ['--table', 'incident', '--column', 'x;y'], '--column has an invalid identifier.'],
  ['metadata choice set: neither --scope nor --scope-id', MetadataChoiceSet,
    ['--table', 'incident', '--column', 'state', '--value', '9', '--label', 'Nine', '--update-set', ID], 'Supply exactly one of --scope and --scope-id.'],
  ['metadata choice remove: a value with ^', MetadataChoiceRemove, ['--table', 'incident', '--column', 'state', '--value', 'a^b', ...SET], '--value cannot contain ^ or javascript:.'],
  ['metadata layout set: neither --elements nor --elements-file', MetadataLayoutSet, ['--section', ID, ...SET],
    'Supply the whole layout as field names, .begin_split, .split, .end_split or .formatter.<sys_id>.'],
  ['metadata layout get: a section that is not a sys_id', MetadataLayoutGet, ['--section', 'incident'], '--section has an invalid identifier.'],
  ['metadata list-layout set: neither --columns nor --columns-file', MetadataListLayoutSet, ['--table', 'incident', ...SET],
    'Supply the whole column list as field names, dot-walked as field.field.'],
  ['metadata list-layout get: an invalid view name', MetadataListLayoutGet, ['--table', 'incident', '--view', 'a^b'], '--view has an invalid identifier.'],
  ['metadata insert: nothing to write', MetadataInsert, ['--table', 'sys_script_include', '--scope', 'x_acme'], 'Supply fields, variables, or an initial query for the write.'],
  ['metadata update: an invalid table name', MetadataUpdate, ['--table', 'sys_script^ORname=x', '--sys-id', ID, '--scope', 'x_acme', '--fields', '{"active":false}'],
    '--table has an invalid identifier.'],
  ['metadata update: an initial query that is not literal equality terms', MetadataUpdate,
    ['--table', 'sys_script_include', '--sys-id', ID, '--scope', 'x_acme', '--initial-query', 'name!=x'], 'The initial query must contain literal equality terms with lowercase field identifiers.'],
  ['acl add-role: neither --scope nor --scope-id', AclAddRole, [ID, 'itil'], 'Supply exactly one of --scope and --scope-id.'],
  ['acl remove-role: an ACL that is not a sys_id', AclRemoveRole, ['incident', 'itil', '--scope', 'x_acme'], 'sys_id must be a 32-character sys_id.'],
  ['acl delete: --confirm does not repeat the sys_id', AclDelete, [ID, '--confirm', OTHER, '--scope', 'x_acme'], '--confirm must repeat the ACL\'s sys_id exactly. Nothing was deleted.'],
  ['acl update: nothing to change', AclUpdate, [ID, '--scope', 'x_acme'], 'Pass at least one change: --active/--no-active, --operation, --condition, --script, --script-file, '
    + '--admin-overrides/--no-admin-overrides, --decision-type or --description. Roles change with nex acl add-role / remove-role.'],
  ['acl list: no filter', AclList, [], 'Pass at least one of --table, --name, --scope and --scope-id: nex acl list does not list every ACL of the instance.'],
  ['acl show: not a sys_id', AclShow, ['incident'], 'sys_id must be a 32-character sys_id.'],
  ['acl create: --type record with --name', AclCreate, ['--scope', 'x_acme', '--operation', 'read', '--table', 'incident', '--name', 'incident'],
    '--type record is named from --table and --field: leave --name out.'],
  ['acl create: --type record without --table', AclCreate, ['--scope', 'x_acme', '--operation', 'read'], '--type record needs --table.'],
  ['acl create: another type with --table', AclCreate, ['--scope', 'x_acme', '--operation', 'read', '--type', 'ui_page', '--name', 'x_page', '--table', 'incident'],
    '--type ui_page is named with --name: leave --table and --field out.'],
  ['acl create: another type without --name', AclCreate, ['--scope', 'x_acme', '--operation', 'read', '--type', 'ui_page'], '--type ui_page needs --name.'],
]

describe('a command line that cannot work', () => {
  it.each(refused)('%s: exit 2, with the usage, and no credential is looked for', async (_name, command, argv, message) => {
    const error = await failure(command, argv)
    expect(error.message).toBe(message)
    expect(error.oclif?.exit).toBe(2)
    expect(error.suggestions?.[0]).toMatch(/^Usage: \S+/)
    expect(error.suggestions?.at(-1)).toMatch(/--help$/)
    expect(resolveSessionCredentials).not.toHaveBeenCalled()
  })

  it.each(refused)('%s: exit 2 under --json, with one error document', async (_name, command, argv, message) => {
    const output = jest.spyOn(console, 'log').mockImplementation(() => undefined)
    await command.run(['--auth', 'test', '--json', ...argv])
    expect(output).toHaveBeenCalledTimes(1)
    expect(JSON.parse(output.mock.calls.flat().join('\n'))).toMatchObject({error: {message, oclif: {exit: 2}}})
    expect(process.exitCode).toBe(2)
    expect(resolveSessionCredentials).not.toHaveBeenCalled()
  })
})

describe('a command line that can work is accepted (it reaches the credential step, exit 3)', () => {
  it.each([
    ['metadata delete', MetadataDelete, ['--table', 'sys_script_include', '--sys-id', ID, '--scope', 'x_acme', '--confirm-table', 'sys_script_include', '--confirm-sys-id', ID]],
    ['metadata column remove', MetadataColumnRemove, ['--table', 'incident', '--column', 'u_root_cause', '--confirm', 'incident.u_root_cause', '--acknowledge-orphan-choices', ...SET]],
    ['metadata column add', MetadataColumnAdd, ['--table', 'incident', '--column', 'approver', '--label', 'Approver', '--type', 'reference', '--reference', 'sys_user', ...SET]],
    ['metadata choice get', MetadataChoiceGet, ['incident', 'state']],
    ['metadata choice set', MetadataChoiceSet, ['--table', 'incident', '--column', 'state', '--value', '9', '--label', 'Nine', ...SET]],
    ['metadata choice remove', MetadataChoiceRemove, ['--table', 'incident', '--column', 'state', '--value', '9', ...SET]],
    ['metadata layout set', MetadataLayoutSet, ['--section', ID, '--elements', 'name,.split,url', ...SET]],
    ['metadata layout get', MetadataLayoutGet, ['--section', ID]],
    ['metadata list-layout set', MetadataListLayoutSet, ['--table', 'incident', '--columns', 'number,caller_id.email', ...SET]],
    ['metadata list-layout get', MetadataListLayoutGet, ['--table', 'incident', '--view', 'ess']],
    ['metadata insert', MetadataInsert, ['--table', 'sys_script_include', '--scope', 'x_acme', '--fields-file', './fields.json']],
    ['metadata update', MetadataUpdate, ['--table', 'sys_script_include', '--sys-id', ID, '--scope-id', OTHER, '--initial-query', 'name=Example']],
    ['acl add-role', AclAddRole, [ID, 'itil', '--scope', 'x_acme']],
    ['acl remove-role', AclRemoveRole, [ID, 'itil', '--scope-id', OTHER]],
    ['acl delete', AclDelete, [ID, '--confirm', ID, '--scope', 'x_acme']],
    ['acl update', AclUpdate, [ID, '--scope', 'x_acme', '--no-active']],
    ['acl list', AclList, ['incident']],
    ['acl list by application', AclList, ['--scope', 'global']],
    ['acl show', AclShow, [ID]],
    ['acl create, a record ACL', AclCreate, ['--scope', 'x_acme', '--operation', 'read', '--table', 'incident', '--field', '*']],
    ['acl create, another type', AclCreate, ['--scope', 'x_acme', '--operation', 'read', '--type', 'ui_page', '--name', 'x_page']],
  ] as Array<[string, Runnable, string[]]>)('%s', async (_name, command, argv) => {
    const error = await failure(command, argv)
    expect(error.code).toBe('NEX_AUTH_ALIAS_NOT_FOUND')
    expect(error.oclif?.exit).toBe(3)
    expect(resolveSessionCredentials).toHaveBeenCalledTimes(1)
  })
})

it('metadata layout get --table says that the table was not found, not "Metadata command failed."', async () => {
  resolveSessionCredentials.mockResolvedValue({instanceUrl: 'https://x.example', password: 'p', type: 'basic', username: 'u'})
  const warning = {code: 'not_found' as const, message: 'Table u_nope was not found, or this user cannot read its definition.', sourceTable: 'sys_db_object'}
  const read = jest.spyOn(actual.TableForm.prototype, 'read').mockRejectedValue(new actual.TableReadError(warning))
  try {
    const error = await failure(MetadataLayoutGet, ['--table', 'u_nope'])
    expect(error.message).toContain('Table u_nope was not found')
    expect(error.code).toBe('not_found')
    expect(error.oclif?.exit).toBe(1)
  } finally {
    read.mockRestore()
  }
})
