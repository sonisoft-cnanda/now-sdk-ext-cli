import {type ElevationStatus, RoleElevation} from '@sonisoft/now-sdk-ext-core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {AclDisplayService} from '../../services/acl-display.service.js'

export default class Elevation extends AuthenticatedCommand<typeof Elevation> {
  static description = `Reads the elevation state of the session this run opened; it changes no data.

It lists the elevated privilege roles assigned to the user (for example security_admin), each marked ELEVATED or not elevated. Elevation lasts only for the server session that asked for it, and every nex run logs in afresh, so a run starts unelevated: without --elevate, nothing is shown as elevated.

Pass --elevate <role> to any command to elevate its sessions for that run; passed to this command, it proves the elevation took. --read-only does not refuse elevation, only what the elevated session then tries to change. A role the user may not elevate to fails with not_elevatable and names the roles that are available. The nex acl commands that change ACLs elevate to security_admin on their own.`
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %>', description: 'What this user may elevate to'},
    {command: '<%= config.bin %> <%= command.id %> --elevate security_admin', description: 'Elevate and show that it holds'},
    {command: '<%= config.bin %> <%= command.id %> --elevate security_admin --json', description: 'The same as JSON'},
  ]
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['security_admin', 'elevate role', 'elevated privilege', 'high security', 'sudo'],
    output: '{available[{name, description}], elevated[]}',
    seeAlso: ['acl list', 'acl create', 'policy status'],
    useFor: [
      'whether this user can elevate to security_admin',
      'checking that --elevate works before a command that needs it',
      'which elevated privilege roles this user has',
    ],
    useInstead: [
      {command: 'acl create', for: 'changing ACLs: the acl commands that write elevate on their own, with no --elevate'},
      {command: 'policy status', for: 'what --read-only and NEX_POLICY_DENY permit; that is nex policy, not an instance role'},
      {command: 'query', for: 'the ordinary roles a user holds: --table sys_user_has_role --query "user.user_name=<name>" --fields role.name'},
    ],
  }
  static summary = 'Show the roles this user may elevate to, and which are elevated in this run.'

  public async run(): Promise<ElevationStatus> {
    const status = await new RoleElevation(this.instance).status()
    if (!this.jsonEnabled()) for (const line of new AclDisplayService().elevationLines(status)) this.log(line)
    return status
  }
}
