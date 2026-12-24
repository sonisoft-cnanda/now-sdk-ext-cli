import {listAliases} from '@sonisoft/sn-credstore'

import {credStoreFlag} from '../../common/cred-store-flag.js'
import {clientCredentialStatus, usesNativeCredentials} from '../../common/credential-mode.js'
import {CredentialStoreCommand} from '../../common/credential-store-cli.js'
import {formatCredentialList} from '../../services/credential-display.service.js'

export class AuthList extends CredentialStoreCommand {
  static description = 'List aliases in the bundled store and the environment OAuth client, if configured.'
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %>', description: 'List stored credentials'},
    {command: '<%= config.bin %> <%= command.id %> --json', description: 'List as JSON for scripting'},
  ]
  static flags = {...credStoreFlag}

  async run(): Promise<unknown> {
    await this.parse(AuthList)
    const summary = await listAliases()
    const report = {...summary, source: usesNativeCredentials() ? 'sn-credstore' as const : 'sdk' as const, ...clientCredentialStatus()}
    if (!this.jsonEnabled()) this.log(formatCredentialList(report))
    return report
  }
}
