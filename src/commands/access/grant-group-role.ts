import type {CommandGuide} from '../../common/command-guide.js'

import {usageError} from '../../common/exit-codes.js'
import AccessGrant from './grant.js'

export default class AccessGrantGroupRole extends AccessGrant {
  static description = `Requires --group. Repeat it for more groups. The plan estimates how many active users the grant reaches, including through child groups. Only --yes applies the plan.`
  static examples = [
    '<%= config.bin %> <%= command.id %> itil --group "Service Desk"',
    '<%= config.bin %> <%= command.id %> itil --group "Service Desk" --group Network --json',
  ]
  static guide: CommandGuide = {
    ...AccessGrant.guide,
    seeAlso: ['access holders', 'access revoke'],
    useFor: ['granting a role through group membership', 'previewing how many active users a group grant reaches'],
    useInstead: [{command: 'access grant', for: 'granting to users or nesting roles instead'}],
  }
  static summary = 'Preview or grant a role to one or more groups.'

  public async run() {
    if (!this.flags.group) throw usageError('Use --group with grant-group-role.')
    return super.run()
  }
}
