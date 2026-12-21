import {Flags} from '@oclif/core'
import {type AclListOptions, type AclRecord} from '@sonisoft/now-sdk-ext-core'

import {AclBaseCommand} from '../../common/acl-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import { tableHints, writeHints } from '../../common/hints.js'
import {identifier} from '../../common/metadata-command.js'
import { tableArg } from '../../common/table-arg.js'
import {AclDisplayService} from '../../services/acl-display.service.js'
import {ID, inputAsUsage, MetadataInputError, NAME} from '../../services/metadata-display.service.js'

export default class AclList extends AclBaseCommand<typeof AclList> {
  static args = {table: tableArg}
  static description = `Reads sys_security_acl. Needs at least one of --table, --name, --scope or --scope-id; --operation, --type and --active narrow the result, and every filter given must match. Reading needs no elevation; a security_admin role row shows its sys_id until the session is elevated.

--table matches the ACLs named for that table: the table, table.* and table.<field>. ACLs named for a parent table are not included. Every match is returned; there is no limit flag.

Text output is one line per ACL: sys_id, state, type, operation, name, roles and application. Conditions and scripts are in --json.`
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> --table incident', description: 'ACLs of a table and its fields'},
    {command: '<%= config.bin %> <%= command.id %> --scope x_acme_app --operation write --json', description: 'An application\'s write ACLs, as JSON'},
  ]
  static flags = {
    active: Flags.boolean({allowNo: true, description: 'Only active (--active) or inactive (--no-active) ACLs.'}),
    name: Flags.string({description: 'Exact ACL name, e.g. incident.short_description or a UI page name.'}),
    operation: Flags.string({description: 'Operation name: read, write, create, delete, execute, …'}),
    scope: Flags.string({description: 'Only this application\'s ACLs: its scope name, or global.', exclusive: ['scope-id']}),
    'scope-id': Flags.string({description: 'Only this application\'s ACLs, by sys_scope sys_id.', exclusive: ['scope']}),
    table: Flags.string({description: 'ACLs of this table: the table, table.* and table.<field>. Also accepted as the first argument: nex acl list incident'}),
    type: Flags.string({description: 'ACL type: record, ui_page, rest_endpoint, client_callable_script_include, …'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['access control', 'ACL', 'permissions', 'security rules', 'roles', 'who can read', 'who can write'],
    output: '{count, acls[{sysId, name, type, operation, active, roles[{role, roleSysId, sysId}], condition, script, scope, scopeName, adminOverrides, advanced, decisionType, description, updatedOn}]}',
    seeAlso: ['acl show', 'acl create', 'elevation'],
    useFor: [
      'which ACLs protect a table or one of its columns',
      'which roles an ACL requires',
      'the ACLs an application ships',
    ],
    useInstead: [
      {command: 'acl show', for: 'one ACL when you have its sys_id'},
      {command: 'table', for: 'the ACLs a table inherits from its parent tables, and everything else configured on it'},
      {command: 'behavior', for: 'business rules, UI policies and data policies, which also restrict a table but are not ACLs'},
    ],
  }
  static positionalFlags = {table: true}
  static summary = 'List access controls (ACLs) with their roles, by table, name or application.'
  protected aclAction = 'acl list'

  /** The scope's form, and that there is a filter: core refuses a list with none (filter_required). */
  protected checkInput(): void {
    inputAsUsage(this, () => {
      const {flags} = this
      identifier(flags, 'scope', NAME)
      identifier(flags, 'scope-id', ID)
      if (flags.table === undefined && flags.name === undefined && flags.scope === undefined && flags['scope-id'] === undefined) {
        throw new MetadataInputError('Pass at least one of --table, --name, --scope and --scope-id: nex acl list does not list every ACL of the instance.')
      }
    })
  }

  public async run(): Promise<{acls: AclRecord[]; count: number}> {
    const {flags} = this
    const scopeName = identifier(flags, 'scope', NAME)
    const scopeId = identifier(flags, 'scope-id', ID)
    const options: AclListOptions = {
      ...(flags.table === undefined ? {} : {table: flags.table}),
      ...(flags.name === undefined ? {} : {name: flags.name}),
      ...(flags.operation === undefined ? {} : {operation: flags.operation}),
      ...(flags.type === undefined ? {} : {type: flags.type}),
      ...(flags.active === undefined ? {} : {active: flags.active}),
      ...(scopeId ? {scope: {sysId: scopeId}} : scopeName ? {scope: scopeName === 'global' ? 'global' : {scope: scopeName}} : {}),
    }
    const display = new AclDisplayService()
    const acls = (await this.manager().list(options)).map(acl => display.acl(acl))
    if (!this.jsonEnabled()) for (const line of display.listLines(acls)) this.log(line)
    if (flags.table) writeHints([...tableHints('acls', flags.table)])
    return {acls, count: acls.length}
  }
}
