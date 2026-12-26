import type {RoleChangePlan, RoleChangeResult} from '@sonisoft/now-sdk-ext-core'

import {Args, Flags} from '@oclif/core'

import type {CommandGuide} from '../../common/command-guide.js'

import {AccessCommand} from '../../common/access-command.js'
import {yesFlag} from '../../common/record-command.js'

export default class AccessRevoke extends AccessCommand<typeof AccessRevoke> {
  static args = {role: Args.string({description: 'Name or sys_id of the role.', required: true})}
  static description = `Choose one of --user, --group or --in-role. Preview first, then pass --yes and --expect-count with the number of direct changes, excluding skipped recipients.
A user may keep the role through another path. Only role containment is captured in an update set. Each change is read back; a failed revocation sets exit 1.`
  static examples = [
    '<%= config.bin %> <%= command.id %> itil --user abel.tuter --user beth.anglin',
    '<%= config.bin %> <%= command.id %> itil --group "Service Desk" --yes --expect-count 1',
    '<%= config.bin %> <%= command.id %> catalog --in-role itil',
  ]
  static flags = {
    'expect-count': Flags.integer({dependsOn: ['yes'], description: 'Required with --yes: number of direct changes in the preview, excluding skipped recipients.', max: 100, min: 1}),
    group: Flags.string({char: 'g', description: 'Name or sys_id of a group. Repeat for more.', multiple: true}),
    'in-role': Flags.string({description: 'Take it out of this role. Repeat for more.', multiple: true}),
    'update-set': Flags.string({dependsOn: ['in-role'], description: 'sys_id of the in progress update set for --in-role. Default: the current one.'}),
    user: Flags.string({char: 'u', description: 'Name or sys_id of a user. Repeat for more.', exactlyOne: ['group', 'in-role', 'user'], multiple: true}),
    yes: yesFlag('Revoke it.'),
  }
  static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['permissions', 'remove role', 'inheritance', 'preview', 'direct grants'],
    output: '{action, kind, role, changes[], skipped[], reaches, warnings[]} for a preview or no changes; {plan, changed[], failed[]} after applying',
    seeAlso: ['access grant', 'access holders'],
    useFor: ['previewing who would lose a role', 'removing a direct grant or a nested role'],
    useInstead: [
      {command: 'access roles', for: 'tracing the source of a role that a user still inherits'},
    ],
  }
  static summary = 'Preview or remove direct role grants from users, groups or other roles.'

  public async run(): Promise<RoleChangePlan | RoleChangeResult> {
    return this.roleChange('revoke', this.args.role, this.flags)
  }
}
