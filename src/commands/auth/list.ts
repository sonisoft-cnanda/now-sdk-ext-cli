import {listAliases} from '@sonisoft/sn-credstore'

import {type CommandGuide} from '../../common/command-guide.js'
import {credStoreFlag} from '../../common/cred-store-flag.js'
import {clientCredentialStatus, usesNativeCredentials} from '../../common/credential-mode.js'
import {CredentialStoreCommand} from '../../common/credential-store-cli.js'
import {formatCredentialList} from '../../services/credential-display.service.js'

export class AuthList extends CredentialStoreCommand {
  static description = 'Reads the bundled credential store on this machine and prints each alias; no instance is contacted.\n\n' +
    'The default alias, used when --auth is omitted, is marked with *. Each alias shows its instance URL and type ' +
    '(basic or oauth), the user name for basic and the token expiry for oauth; an expired token is normal and ' +
    'is refreshed on next use. Secrets are never printed, in text or in --json. An OAuth client configured ' +
    'through the environment is shown after the stored aliases.\n\n' +
    'When SN_CRED_STORE_DISABLE is set, commands take credentials from the ServiceNow SDK and the output says ' +
    'so; the aliases listed are still those of the bundled store.'
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %>', description: 'List stored credentials'},
    {command: '<%= config.bin %> <%= command.id %> --json', description: 'List as JSON for scripting'},
  ]
  static flags = {...credStoreFlag}
  static guide: CommandGuide = {
    effect: 'local',
    keywords: ['instances', 'aliases', 'default instance', 'which instance', 'credentials', 'who am I connected to'],
    output: '{store, description, path, source, aliases[{alias, isDefault, type, instanceUrl, username, expiresAt, expired}], clientAlias, clientError}',
    seeAlso: ['auth use', 'auth add', 'auth doctor'],
    useFor: [
      'which instances this machine can reach, and under which alias',
      'which alias is used when --auth is left out',
      'the value to pass to --auth',
    ],
    useInstead: [
      {command: 'auth doctor', for: 'why a credential cannot be found or read: source, store path and backends'},
      {command: 'auth use', for: 'changing the default alias'},
      {command: 'auth add', for: 'an instance that is not listed'},
    ],
  }
  static summary = 'List the stored credential aliases: instance URL, type, and which is the default.'

  async run(): Promise<unknown> {
    await this.parse(AuthList)
    const summary = await listAliases()
    const report = {...summary, source: usesNativeCredentials() ? 'sn-credstore' as const : 'sdk' as const, ...clientCredentialStatus()}
    if (!this.jsonEnabled()) this.log(formatCredentialList(report))
    return report
  }
}
