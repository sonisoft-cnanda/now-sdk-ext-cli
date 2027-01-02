import {Flags} from '@oclif/core'
import {type AclCreateOptions} from '@sonisoft/now-sdk-ext-core'

import {aclFieldFlags, aclTarget, aclTargetFlags, AclWriteCommand, reject, scriptInput} from '../../common/acl-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {type AclWriteSummary} from '../../services/acl-display.service.js'
import {inputAsUsage} from '../../services/metadata-display.service.js'

export default class AclCreate extends AclWriteCommand<typeof AclCreate> {
  static description = `Inserts a sys_security_acl record and its role rows through their forms, in the application you name.

Pass exactly one of --scope (a scope name, or global) and --scope-id. A record ACL (--type record, the default) is named from --table and optional --field (* for every field) and takes no --name; any other type takes --name and neither --table nor --field. The table must exist, a named field must be a column of it or of a table it extends, and --operation and --type must be exact names. The ACL is active unless --inactive, and admin overrides is on unless --no-admin-overrides. Nothing checks whether an ACL of the same name and operation already exists: look with nex acl list first.

With --role, the ACL is inserted inactive, given the roles, cleared of the snc_internal role the platform adds to an ACL that has none, checked, and only then activated. Without --role nothing is removed, and the result warns when the active ACL has no role but snc_internal and no condition or script: every internal user passes it.

The run requests security_admin automatically. Check eligibility with nex elevation using the same --auth. Elevation lasts only for that session; --scope selects the application and grants no permissions. Every write is verified by reading back the record and its update set capture. --update-set names an In progress set of that application; without it the captures are expected in your current update set for the application. An installed Store application needs --acknowledge-upgrade-skip and --update-set.

A script or a javascript: condition is code the instance runs at every check, so it needs execute as well as write: --deny-execute refuses it. If a step fails after the insert, the error code is partially_applied and the message says whether the ACL was left active or inactive.`
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> --scope x_acme_app --update-set 0123456789abcdef0123456789abcdef --operation read --table x_acme_app_request --field cost --role x_acme_app.manager',
      description: 'A field read ACL for one role, captured in a named update set'},
    {command: '<%= config.bin %> <%= command.id %> --scope x_acme_app --operation read --type ui_page --name x_acme_app_dashboard --role itil',
      description: 'A UI page ACL'},
    {command: '<%= config.bin %> <%= command.id %> --scope x_acme_app --operation write --table x_acme_app_request --role x_acme_app.manager --condition active=true --inactive --json',
      description: 'A table write ACL with a condition, left inactive, as JSON'},
  ]
  static flags = {
    ...aclTargetFlags,
    ...aclFieldFlags,
    field: Flags.string({description: 'Record ACLs: the field, or * for every field. Omit for the table.'}),
    inactive: Flags.boolean({default: false, description: 'Create it inactive. Default: active.'}),
    name: Flags.string({description: 'Non-record types: the resource name (UI page, REST endpoint, script include, …). Not allowed with --type record.'}),
    operation: Flags.string({description: 'Operation name: read, write, create, delete, execute, …', required: true}),
    role: Flags.string({description: 'A role that passes the ACL. Repeatable: any one of them passes.', multiple: true}),
    table: Flags.string({description: 'Record ACLs: the table. Required for --type record.'}),
    type: Flags.string({default: 'record', description: 'ACL type, a sys_security_type name: record, ui_page, rest_endpoint, client_callable_script_include, …'}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['access control', 'ACL', 'permissions', 'security rule', 'restrict a table', 'restrict a field', 'security_admin'],
    output: '{acl{sysId, name, type, operation, active, roles[{role, roleSysId, sysId}], condition, script, scope, scopeName, ...}, writes[{action, table, sysId, scope{scope, sysId}, capture{updateSetSysId, updateSetName, ...}, messages[]}], removedAutomaticRoles[], warnings[]}',
    seeAlso: ['acl list', 'acl show', 'acl update', 'acl add-role', 'update-set use'],
    useFor: [
      'restricting who can read, write, create or delete a table\'s records',
      'restricting one field of a table to a role',
      'an ACL on a UI page, REST endpoint or client-callable script include',
    ],
    useInstead: [
      {command: 'acl list', for: 'seeing whether the table or field already has an ACL for that operation'},
      {command: 'acl update', for: 'changing the condition, script, operation or active state of an ACL that exists'},
      {command: 'acl add-role', for: 'giving one more role to an ACL that exists'},
    ],
  }
  static summary = 'Create an access control (ACL) with its roles, in an application and update set.'
  protected aclAction = 'acl create'

  /** The application, and how the ACL type is named: what core would refuse as invalid_input, without reading the instance. */
  protected checkInput(): void {
    inputAsUsage(this, () => {
      const {flags} = this
      aclTarget(flags)
      if (flags.type === 'record') {
        if (flags.name !== undefined) reject('--type record is named from --table and --field: leave --name out.')
        if (flags.table === undefined) reject('--type record needs --table.')
      } else {
        if (flags.table !== undefined || flags.field !== undefined) reject(`--type ${flags.type} is named with --name: leave --table and --field out.`)
        if (flags.name === undefined) reject(`--type ${flags.type} needs --name.`)
      }
    })
  }

  public async run(): Promise<AclWriteSummary> {
    const {flags} = this
    const script = await scriptInput(flags)
    const options: AclCreateOptions = {
      ...aclTarget(flags), active: !flags.inactive, operation: flags.operation, type: flags.type,
      ...(flags.table === undefined ? {} : {table: flags.table}),
      ...(flags.field === undefined ? {} : {field: flags.field}),
      ...(flags.name === undefined ? {} : {name: flags.name}),
      ...(flags.role === undefined ? {} : {roles: flags.role}),
      ...(flags.condition === undefined ? {} : {condition: flags.condition}),
      ...(script === undefined ? {} : {script}),
      ...(flags['admin-overrides'] === undefined ? {} : {adminOverrides: flags['admin-overrides']}),
      ...(flags['decision-type'] === undefined ? {} : {decisionType: flags['decision-type']}),
      ...(flags.description === undefined ? {} : {description: flags.description}),
    }
    return this.report('created', await this.manager().create(options))
  }
}
