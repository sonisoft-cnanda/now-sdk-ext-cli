import type {CommandGuide} from '../../common/command-guide.js'

import {usageError} from '../../common/exit-codes.js'
import AccessGrant from './grant.js'

export default class AccessGrantRole extends AccessGrant {
  static description = `Requires --user. Repeat it for more users. Review changes and skipped recipients first. Only --yes applies the plan and reads the changes back.`
  static examples = [
    '<%= config.bin %> <%= command.id %> itil --user abel.tuter',
    '<%= config.bin %> <%= command.id %> itil --user abel.tuter --user beth.anglin --json',
  ]
  static guide: CommandGuide = {
    ...AccessGrant.guide,
    seeAlso: ['access roles', 'access revoke-role'],
    useFor: ['assigning a role to a person directly', 'previewing direct grants to several users'],
    useInstead: [{command: 'access grant', for: 'giving a role to a group or another role'}],
  }
  static summary = 'Preview or grant a role directly to one or more users.'

  public async run() {
    if (!this.flags.user) throw usageError('Use --user with grant-role.')
    return super.run()
  }
}
