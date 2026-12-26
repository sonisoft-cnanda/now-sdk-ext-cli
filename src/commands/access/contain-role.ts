import type {CommandGuide} from '../../common/command-guide.js'

import {usageError} from '../../common/exit-codes.js'
import AccessGrant from './grant.js'

export default class AccessContainRole extends AccessGrant {
  static description = `The first role goes inside the role named by --in-role. Only --yes applies the plan. The change is captured in the current update set unless you specify --update-set.`
  static examples = [
    '<%= config.bin %> <%= command.id %> catalog --in-role itil',
    '<%= config.bin %> <%= command.id %> catalog --in-role itil --update-set 0123456789abcdef0123456789abcdef --json',
  ]
  static guide: CommandGuide = {
    ...AccessGrant.guide,
    seeAlso: ['access roles', 'access holders', 'access grant'],
    useFor: ['nesting a role inside a parent role', 'previewing who gains a role by inheritance'],
    useInstead: [{command: 'access revoke', for: 'removing a nested role with --in-role'}],
  }
  static summary = 'Preview or add one role to another so its holders inherit it.'

  public async run() {
    if (!this.flags['in-role']) throw usageError('Use --in-role with contain-role.')
    return super.run()
  }
}
