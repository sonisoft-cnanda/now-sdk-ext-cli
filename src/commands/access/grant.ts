import type {RoleChangePlan, RoleChangeResult} from '@sonisoft/now-sdk-ext-core'

import {Args, Flags} from '@oclif/core'

import type {CommandGuide} from '../../common/command-guide.js'

import {AccessCommand} from '../../common/access-command.js'
import {yesFlag} from '../../common/record-command.js'

export default class AccessGrant extends AccessCommand<typeof AccessGrant> {
  static args = {role: Args.string({description: 'Name or sys_id of the role.', required: true})}
  static description = `Choose one of --user, --group or --in-role; repeat it for multiple recipients. Without --yes, only the plan is returned.
With --yes, each grant is read back. Only role containment is captured in an update set, by default the current one.
A failed grant sets exit 1; check failed and changed before retrying.`
  static examples = [
    '<%= config.bin %> <%= command.id %> itil --user abel.tuter --user beth.anglin',
    '<%= config.bin %> <%= command.id %> itil --group "Service Desk"',
    '<%= config.bin %> <%= command.id %> catalog --in-role itil',
  ]
  static flags = {
    group: Flags.string({char: 'g', description: 'Name or sys_id of a group. Repeat for more.', multiple: true}),
    'in-role': Flags.string({description: 'Put it into this role, so that everyone with that role gets it. Repeat for more.', multiple: true}),
    'update-set': Flags.string({dependsOn: ['in-role'], description: 'sys_id of the in progress update set for --in-role. Default: the current one.'}),
    user: Flags.string({char: 'u', description: 'Name or sys_id of a user. Repeat for more.', exactlyOne: ['group', 'in-role', 'user'], multiple: true}),
    yes: yesFlag('Grant it.'),
  }
  static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['permissions', 'assign role', 'membership', 'inheritance', 'preview'],
    output: '{action, kind, role, changes[], skipped[], reaches, warnings[]} for a preview or no changes; {plan, changed[], failed[]} after applying',
    seeAlso: ['access holders', 'access roles', 'access revoke'],
    useFor: ['giving users a role directly', 'granting a role through a group', 'checking who would gain a nested role'],
    useInstead: [
      {command: 'access check', for: 'evaluating permissions without granting a role'},
      {command: 'access revoke', for: 'removing a direct grant'},
    ],
  }
  static summary = 'Preview or grant a role to users, groups or holders of another role.'

  public async run(): Promise<RoleChangePlan | RoleChangeResult> {
    return this.roleChange('grant', this.args.role, this.flags)
  }
}
