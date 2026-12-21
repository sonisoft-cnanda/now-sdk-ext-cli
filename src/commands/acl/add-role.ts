import {Args} from '@oclif/core'

import {aclTarget, aclTargetFlags, AclWriteCommand, sysIdArg} from '../../common/acl-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {type AclWriteSummary} from '../../services/acl-display.service.js'
import {inputAsUsage} from '../../services/metadata-display.service.js'

export default class AclAddRole extends AclWriteCommand<typeof AclAddRole> {
  static args = {
    acl: Args.string({description: 'The ACL\'s sys_id (32 hexadecimal characters). nex acl list finds it.', required: true}),
    role: Args.string({description: 'Role name, e.g. itil or x_acme_app.manager.', required: true}),
  }
  static description = `Inserts one sys_security_acl_role row for the ACL and returns the ACL before and after.

Roles on an ACL are alternatives: any one of them passes it, so adding a role widens access. The role is given by name and must exist; one the ACL already has is refused. The result warns when snc_internal is among several roles, since every internal user then passes.

Pass exactly one of --scope (a scope name, or global) and --scope-id, and it must be the ACL's own application: nex acl show names it. The run elevates to security_admin on its own. The write is verified by reading back the row and its update set capture. --update-set names an In progress set of that application; without it the capture is expected in your current update set for the application. An installed Store application needs --acknowledge-upgrade-skip and --update-set.`
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef itil --scope x_acme_app', description: 'Add itil to an ACL of x_acme_app'},
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef x_acme_app.manager --scope x_acme_app --update-set fedcba9876543210fedcba9876543210 --json',
      description: 'Add a scoped role, captured in a named update set, as JSON'},
  ]
  static flags = {...aclTargetFlags}
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['access control', 'ACL', 'grant role', 'requires role', 'permissions', 'security_admin'],
    output: '{acl{sysId, name, type, operation, active, roles[{role, roleSysId, sysId}], condition, script, scope, scopeName, ...}, previous{...}, writes[{action, table, sysId, scope{scope, sysId}, capture{updateSetSysId, updateSetName, ...}, messages[]}], removedAutomaticRoles[], warnings[]}',
    seeAlso: ['acl show', 'acl remove-role', 'acl list', 'acl create'],
    useFor: [
      'letting one more role pass an existing ACL',
      'giving an ACL its intended role before removing snc_internal from it',
    ],
    useInstead: [
      {command: 'acl create', for: 'an ACL that does not exist yet: pass its roles with --role'},
      {command: 'acl remove-role', for: 'narrowing an ACL by taking a role off it'},
      {command: 'acl update', for: 'changing the condition, script or active state; roles are the only thing this changes'},
    ],
  }
  static summary = 'Add a role to an access control (ACL). Any one of an ACL\'s roles passes it.'
  protected aclAction = 'acl add-role'

  protected checkInput(): void {
    inputAsUsage(this, () => {
      sysIdArg(this.args.acl)
      aclTarget(this.flags)
    })
  }

  public async run(): Promise<AclWriteSummary> {
    return this.report('role added', await this.manager().addRole(sysIdArg(this.args.acl), this.args.role, aclTarget(this.flags)))
  }
}
