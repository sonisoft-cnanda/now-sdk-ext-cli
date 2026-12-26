import {Args} from '@oclif/core'
import {type AclRecord} from '@sonisoft/now-sdk-ext-core'

import {AclBaseCommand, sysIdArg} from '../../common/acl-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {AclDisplayService} from '../../services/acl-display.service.js'
import {inputAsUsage} from '../../services/metadata-display.service.js'

export default class AclShow extends AclBaseCommand<typeof AclShow> {
  static args = {sys_id: Args.string({description: 'The ACL\'s sys_id.', required: true})}
  static description = 'Reads one sys_security_acl record with its roles. Text output shows the script as a line count only; --json includes its script. Reading needs no elevation; a security_admin role shows its sys_id until the session is elevated. Find the sys_id with nex acl list.'
  static enableJsonFlag = true
  static examples = [{command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef', description: 'One ACL'}]
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['access control', 'ACL', 'permissions', 'roles', 'acl script', 'acl condition'],
    output: '{sysId, name, type, operation, active, roles[{role, roleSysId, sysId}], condition, script, scope, scopeName, adminOverrides, advanced, decisionType, description, updatedOn}',
    seeAlso: ['acl list', 'acl update', 'acl add-role', 'acl remove-role'],
    useFor: [
      'the roles, condition and script of one ACL',
      'reading an ACL before or after changing it',
    ],
    useInstead: [
      {command: 'acl list', for: 'finding ACLs by table, name or application; this command needs the sys_id'},
    ],
  }
  static summary = 'Show one access control (ACL) by sys_id: roles, condition, script, application.'
  protected aclAction = 'acl show'

  protected checkInput(): void {
    inputAsUsage(this, () => sysIdArg(this.args.sys_id))
  }

  public async run(): Promise<AclRecord> {
    const display = new AclDisplayService()
    const acl = display.acl(await this.manager().get(sysIdArg(this.args.sys_id)))
    if (!this.jsonEnabled()) for (const line of display.aclLines(acl)) this.log(line)
    return acl
  }
}
