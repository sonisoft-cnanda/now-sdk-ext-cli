import {Flags} from '@oclif/core'
import {RoleInspector, type RolePath, type UserRolesResult} from '@sonisoft/now-sdk-ext-core'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {clean} from '../../common/record-command.js'

const pathText = ({group, roles}: RolePath): string => `${group === null ? 'given directly' : `group "${clean(group)}"`}: ${roles.map(role => clean(role)).join(' > ')}`

export default class AccessRoles extends AccessCommand<typeof AccessRoles> {
  static args = {user: userArg}
  static description = `List the roles of a user, and how the user comes by each. Read-only.

Shows the shortest way to each role; --role shows every way to one. Needs the user_admin or admin role.`
  static examples = ['<%= config.bin %> <%= command.id %> abel.tuter --auth dev', '<%= config.bin %> <%= command.id %> abel.tuter --role itil --auth dev']
  static flags = {
    role: Flags.string({char: 'r', description: 'Only this role, with every way the user comes by it.'}),
    why: Flags.boolean({description: 'Show every role path.'}),
  }

  public async run(): Promise<UserRolesResult> {
    const result = await new RoleInspector(this.instance).rolesOf(this.args.user, this.flags.role)
    if (this.flags.role) this.print(...(result.roles[0] ? [`${clean(result.user.userName)} has ${clean(result.roles[0].role)}:`, ...result.roles[0].paths.map(path => `  ${pathText(path)}`)] : [`${clean(result.user.userName)} does not have ${clean(this.flags.role)}.`]))
    else if (this.flags.why) this.print(...result.roles.flatMap(role => [`${clean(role.role)}:`, ...role.paths.map(path => `  ${pathText(path)}`)]))
    else this.print(...result.roles.map(role => `${clean(role.role)}  (${pathText(role.paths[0])}${role.paths.length > 1 ? `, and ${role.paths.length - 1} other way(s)` : ''})`), `${result.roles.length} role(s).`)
    return result
  }
}
