import {Args} from '@oclif/core'

import {aclTarget, aclTargetFlags, AclWriteCommand, sysIdArg} from '../../common/acl-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {type AclWriteSummary} from '../../services/acl-display.service.js'
import {inputAsUsage} from '../../services/metadata-display.service.js'

export default class AclRemoveRole extends AclWriteCommand<typeof AclRemoveRole> {
  static args = {
    acl: Args.string({description: 'The ACL\'s sys_id (32 hexadecimal characters). nex acl list finds it.', required: true}),
    role: Args.string({description: 'Name of a role the ACL has. nex acl show lists them.', required: true}),
  }
  static description = `Deletes the ACL's sys_security_acl_role row for the role and returns the ACL before and after.

Removing the last role makes the platform add snc_internal back, and every internal user then passes the ACL; the result warns when that happened. Add the role the ACL should have first, with nex acl add-role, then remove the other. A role the ACL does not have is refused.

Pass exactly one of --scope (a scope name, or global) and --scope-id, and it must be the ACL's own application: nex acl show names it. The run elevates to security_admin on its own. The write is verified by reading back the row and its update set capture. --update-set names an In progress set of that application; without it the capture is expected in your current update set for the application. An installed Store application needs --acknowledge-upgrade-skip and --update-set.`
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef snc_internal --scope x_acme_app', description: 'Remove snc_internal from an ACL that has another role'},
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef itil --scope x_acme_app --update-set fedcba9876543210fedcba9876543210 --json',
      description: 'Remove itil, captured in a named update set, as JSON'},
  ]
  static flags = {...aclTargetFlags}
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['access control', 'ACL', 'revoke role', 'snc_internal', 'permissions', 'security_admin'],
    output: '{acl{sysId, name, type, operation, active, roles[{role, roleSysId, sysId}], condition, script, scope, scopeName, ...}, previous{...}, writes[{action, table, sysId, scope{scope, sysId}, capture{updateSetSysId, updateSetName, ...}, messages[]}], removedAutomaticRoles[], warnings[]}',
    seeAlso: ['acl show', 'acl add-role', 'acl list', 'acl update'],
    useFor: [
      'narrowing an ACL by taking one of its roles off',
      'removing snc_internal from an ACL that has its intended role',
    ],
    useInstead: [
      {command: 'acl add-role', for: 'adding the role the ACL should have; do that before removing its last role'},
      {command: 'acl update', for: 'switching the ACL off (--no-active) instead of changing who passes it'},
      {command: 'acl delete', for: 'removing the whole ACL'},
    ],
  }
  static summary = 'Remove a role from an access control (ACL), captured in the ACL\'s application.'
  protected aclAction = 'acl remove-role'

  protected checkInput(): void {
    inputAsUsage(this, () => {
      sysIdArg(this.args.acl)
      aclTarget(this.flags)
    })
  }

  public async run(): Promise<AclWriteSummary> {
    return this.report('role removed', await this.manager().removeRole(sysIdArg(this.args.acl), this.args.role, aclTarget(this.flags)))
  }
}
