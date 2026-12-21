import {Args, Flags} from '@oclif/core'

import {aclTarget, aclTargetFlags, AclWriteCommand, reject, sysIdArg} from '../../common/acl-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {type AclWriteSummary} from '../../services/acl-display.service.js'
import {inputAsUsage} from '../../services/metadata-display.service.js'

export default class AclDelete extends AclWriteCommand<typeof AclDelete> {
  static args = {sys_id: Args.string({description: 'The ACL\'s sys_id (32 hexadecimal characters). nex acl list finds it.', required: true})}
  static description = `Deletes one sys_security_acl record through its form and returns the ACL as it was.

The platform deletes the ACL's role rows with it, each captured as a DELETE. It offers Delete on an active record ACL only once it is inactive, so such an ACL is deactivated first, as a separate captured update; if anything fails after that, nex tries to reactivate it, and the error says the state the ACL was left in.

--confirm must repeat the sys_id exactly. Pass exactly one of --scope (a scope name, or global) and --scope-id, and it must be the ACL's own application: nex acl show names it. The run elevates to security_admin on its own. Every write is verified by reading back the record and its update set capture. --update-set names an In progress set of that application; without it the captures are expected in your current update set for the application. An installed Store application needs --acknowledge-upgrade-skip and --update-set.

To switch an ACL off and keep it, use nex acl update --no-active.`
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --confirm 0123456789abcdef0123456789abcdef --scope x_acme_app',
      description: 'Delete, confirming the sys_id'},
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --confirm 0123456789abcdef0123456789abcdef --scope x_acme_app --update-set fedcba9876543210fedcba9876543210 --json',
      description: 'Delete with the DELETE captured in a named update set, as JSON'},
  ]
  static flags = {
    ...aclTargetFlags,
    confirm: Flags.string({description: 'Repeat the ACL\'s sys_id exactly; anything else is a usage error (exit 2), before any request.', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['access control', 'ACL', 'remove acl', 'drop acl', 'permissions', 'security_admin'],
    output: '{previous{sysId, name, type, operation, active, roles[{role, roleSysId, sysId}], condition, script, scope, scopeName, ...}, writes[{action, table, sysId, scope{scope, sysId}, capture{updateSetSysId, updateSetName, ...}, messages[]}], removedAutomaticRoles[], warnings[]}',
    seeAlso: ['acl show', 'acl list', 'acl update', 'acl create'],
    useFor: [
      'removing an ACL that should no longer exist',
      'removing an ACL created by mistake, with the deletion captured',
    ],
    useInstead: [
      {command: 'acl update', for: 'switching an ACL off and keeping it: --no-active'},
      {command: 'acl remove-role', for: 'taking one role off an ACL that stays'},
      {command: 'acl show', for: 'reading the ACL first: its sys_id for --confirm and its application for --scope'},
    ],
  }
  static summary = 'Delete one access control (ACL) and its role rows, with the deletion captured.'
  protected aclAction = 'acl delete'

  /** The sys_id's form, the application and the confirmation: none needs the instance. */
  protected checkInput(): void {
    inputAsUsage(this, () => {
      const sysId = sysIdArg(this.args.sys_id)
      aclTarget(this.flags)
      if (this.flags.confirm !== sysId) reject('--confirm must repeat the ACL\'s sys_id exactly. Nothing was deleted.')
    })
  }

  public async run(): Promise<AclWriteSummary> {
    const sysId = sysIdArg(this.args.sys_id)
    return this.report('deleted', await this.manager().delete(sysId, {...aclTarget(this.flags), confirm: this.flags.confirm}))
  }
}
