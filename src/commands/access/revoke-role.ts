import type {CommandGuide} from '../../common/command-guide.js'

import {usageError} from '../../common/exit-codes.js'
import AccessRevoke from './revoke.js'

export default class AccessRevokeRole extends AccessRevoke {
  static description = `Requires --user. Only --yes with --expect-count applies the plan. Count direct changes, not skipped recipients. A user can still inherit the role through a group or another role.`
  static examples = [
    '<%= config.bin %> <%= command.id %> itil --user abel.tuter',
    '<%= config.bin %> <%= command.id %> itil --user abel.tuter --yes --expect-count 1',
  ]
  static guide: CommandGuide = {
    ...AccessRevoke.guide,
    seeAlso: ['access roles', 'access grant-role'],
    useFor: ['removing a direct user grant', 'checking which user grants can be revoked'],
    useInstead: [{command: 'access revoke', for: 'removing a role from groups or other roles'}],
  }
  static summary = 'Preview or revoke direct role grants from one or more users.'

  public async run() {
    if (!this.flags.user) throw usageError('Use --user with revoke-role.')
    return super.run()
  }
}
