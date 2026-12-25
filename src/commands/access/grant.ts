import type {RoleChangePlan, RoleChangeResult} from '@sonisoft/now-sdk-ext-core'

import {Args, Flags} from '@oclif/core'

import {AccessCommand} from '../../common/access-command.js'
import {yesFlag} from '../../common/record-command.js'

export default class AccessGrant extends AccessCommand<typeof AccessGrant> {
  static args = {role: Args.string({description: 'Name or sys_id of the role.', required: true})}
  static description = `Give a role to users, to groups, or to everyone who has another role.

Without --yes only shows what would change. It says who has it already and how many active users it reaches, also through child groups.
A role in a role is captured in your current update set; users and groups are data and are not. Every change is read back;
exits 1 when one failed.`
  static examples = [
    '<%= config.bin %> <%= command.id %> itil --user abel.tuter --user beth.anglin --auth dev',
    '<%= config.bin %> <%= command.id %> itil --group "Service Desk" --yes --auth dev',
    '<%= config.bin %> <%= command.id %> catalog --in-role itil --yes --auth dev',
  ]
  static flags = {
    group: Flags.string({char: 'g', description: 'Name or sys_id of a group. Repeat for more.', multiple: true}),
    'in-role': Flags.string({description: 'Put it into this role, so that everyone with that role gets it. Repeat for more.', multiple: true}),
    'update-set': Flags.string({dependsOn: ['in-role'], description: 'sys_id of the in progress update set for --in-role. Default: the current one.'}),
    user: Flags.string({char: 'u', description: 'Name or sys_id of a user. Repeat for more.', exactlyOne: ['group', 'in-role', 'user'], multiple: true}),
    yes: yesFlag('Grant it.'),
  }

  public async run(): Promise<RoleChangePlan | RoleChangeResult> {
    if (this.flags['update-set']) this.requireSysId(this.flags['update-set'])
    return this.roleChange('grant', this.args.role, this.flags)
  }
}
