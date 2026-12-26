import type {RoleChangePlan, RoleChangeResult} from '@sonisoft/now-sdk-ext-core'

import {Args, Flags} from '@oclif/core'

import {AccessCommand} from '../../common/access-command.js'
import {yesFlag} from '../../common/record-command.js'

export default class AccessRevoke extends AccessCommand<typeof AccessRevoke> {
  static args = {role: Args.string({description: 'Name or sys_id of the role.', required: true})}
  static description = `Take a role from users, from groups, or out of another role.

Without --yes only shows what would change. Only a role that was given directly can be revoked. Whoever also has it through a group or another role keeps it.
A role in a role is captured in your current update set; users and groups are data and are not. Every change is read back;
exits 1 when one failed.`
  static examples = [
    '<%= config.bin %> <%= command.id %> itil --user abel.tuter --user beth.anglin --auth dev',
    '<%= config.bin %> <%= command.id %> itil --group "Service Desk" --yes --expect-count 1 --auth dev',
    '<%= config.bin %> <%= command.id %> catalog --in-role itil --yes --expect-count 1 --auth dev',
  ]
  static flags = {
    'expect-count': Flags.integer({dependsOn: ['yes'], description: 'Required with --yes: number of direct changes in the preview, excluding skipped recipients.', max: 100, min: 1}),
    group: Flags.string({char: 'g', description: 'Name or sys_id of a group. Repeat for more.', multiple: true}),
    'in-role': Flags.string({description: 'Take it out of this role. Repeat for more.', multiple: true}),
    'update-set': Flags.string({dependsOn: ['in-role'], description: 'sys_id of the in progress update set for --in-role. Default: the current one.'}),
    user: Flags.string({char: 'u', description: 'Name or sys_id of a user. Repeat for more.', exactlyOne: ['group', 'in-role', 'user'], multiple: true}),
    yes: yesFlag('Revoke it.'),
  }

  public async run(): Promise<RoleChangePlan | RoleChangeResult> {
    if (this.flags['update-set']) this.requireSysId(this.flags['update-set'])
    return this.roleChange('revoke', this.args.role, this.flags)
  }
}
