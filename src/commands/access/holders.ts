import {Args, Flags} from '@oclif/core'
import {type RoleHoldersResult, RoleInspector} from '@sonisoft/now-sdk-ext-core'

import type {CommandGuide} from '../../common/command-guide.js'

import {AccessCommand} from '../../common/access-command.js'
import {clean} from '../../common/record-command.js'

export default class AccessHolders extends AccessCommand<typeof AccessHolders> {
  static aliases = ['access:role-holders']
  static args = {role: Args.string({description: 'Name or sys_id of the role.', required: true})}
  static description = `Includes inherited grants by default. Use --direct for direct grants only. Shows 100 users by default, at most 1000. The total can be unknown above 5000 grants.`
  static examples = [
    '<%= config.bin %> <%= command.id %> itil',
    '<%= config.bin %> <%= command.id %> admin --direct --limit 20',
  ]
  static flags = {
    direct: Flags.boolean({description: 'Only users it was given to directly.'}),
    effective: Flags.boolean({description: 'Include inherited roles (default).', exclusive: ['direct']}),
    limit: Flags.integer({char: 'l', default: 100, description: 'How many to show, 1 to 1000.', max: 1000, min: 1}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['who has', 'members', 'grants', 'inherited', 'effective roles'],
    output: '{role, holders[{sysId, userName, name, active, direct, inherited}], total, hasMore}',
    seeAlso: ['access grant', 'access revoke'],
    useFor: ['finding everyone with a role', 'auditing direct grants separately from inherited ones'],
    useInstead: [
      {command: 'access roles', for: 'finding which groups and roles give one user access'},
    ],
  }
  static summary = 'List users who hold a role directly or through inheritance.'

  public async run(): Promise<RoleHoldersResult> {
    const result = await new RoleInspector(this.instance).holdersOf(this.args.role, {directOnly: this.flags.direct, limit: this.flags.limit})
    this.print(
      ...result.holders.map(holder => `${clean(holder.userName) || holder.sysId}  ${clean(holder.name)}  ${[...(holder.direct ? ['direct'] : []), ...(holder.inherited ? ['inherited'] : [])].join(' and ')}${holder.active === false ? '  not active' : holder.active === null ? '  cannot be read' : ''}`),
      `${result.total ?? 'More than 5000 grants, so an unknown number of'} user(s) have ${clean(result.role.name)}.${result.hasMore ? ' Not all are shown; raise --limit.' : ''}`,
    )
    return result
  }
}
