import {Flags} from '@oclif/core'
import {RoleInspector, type RolePath, type UserRolesResult} from '@sonisoft/now-sdk-ext-core'

import type {CommandGuide} from '../../common/command-guide.js'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {clean} from '../../common/record-command.js'

const pathText = ({group, roles}: RolePath): string => `${group === null ? 'given directly' : `group "${clean(group)}"`}: ${roles.map(role => clean(role)).join(' > ')}`

export default class AccessRoles extends AccessCommand<typeof AccessRoles> {
  static args = {user: userArg}
  static description = `Text shows the shortest path to each role. Use --why for every path or --role to focus on one role. Requires user_admin or admin.`
  static examples = [
    '<%= config.bin %> <%= command.id %> abel.tuter',
    '<%= config.bin %> <%= command.id %> abel.tuter --role itil',
    '<%= config.bin %> <%= command.id %> abel.tuter --why',
  ]
  static flags = {
    role: Flags.string({char: 'r', description: 'Only this role, with every way the user comes by it.'}),
    why: Flags.boolean({description: 'Show every role path.'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['group membership', 'effective permissions', 'inheritance', 'role path'],
    output: '{user, roles[{role, paths[{group, roles[]}]}]}',
    seeAlso: ['access grant', 'access revoke', 'access check'],
    useFor: ['finding which roles a user has', 'explaining how someone inherited a role'],
    useInstead: [
      {command: 'access holders', for: 'listing users who have a particular role'},
    ],
  }
  static summary = 'Trace a user’s direct and inherited roles through groups and other roles.'

  public async run(): Promise<UserRolesResult> {
    const result = await new RoleInspector(this.instance).rolesOf(this.args.user, this.flags.role)
    if (this.flags.role) this.print(...(result.roles[0] ? [`${clean(result.user.userName)} has ${clean(result.roles[0].role)}:`, ...result.roles[0].paths.map(path => `  ${pathText(path)}`)] : [`${clean(result.user.userName)} does not have ${clean(this.flags.role)}.`]))
    else if (this.flags.why) this.print(...result.roles.flatMap(role => [`${clean(role.role)}:`, ...role.paths.map(path => `  ${pathText(path)}`)]))
    else this.print(...result.roles.map(role => `${clean(role.role)}  (${pathText(role.paths[0])}${role.paths.length > 1 ? `, and ${role.paths.length - 1} other way(s)` : ''})`), `${result.roles.length} role(s).`)
    return result
  }
}
