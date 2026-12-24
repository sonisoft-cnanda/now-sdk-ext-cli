import {Flags} from '@oclif/core'

import {credStoreFlag} from '../../common/cred-store-flag.js'
import {chooseBackend, CredentialStoreCommand} from '../../common/credential-store-cli.js'

export default class AuthBackend extends CredentialStoreCommand {
  static description = 'Show the bundled credential store backend and probe available alternatives.'
  static flags = {
    ...credStoreFlag,
    set: Flags.option({
      description: 'Persist a backend preference for the bundled store.',
      options: ['file', 'systemd-creds'] as const,
    })(),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(AuthBackend)
    try {
      await this.runCredentialCommand('runCredstoreCli', ['backend', ...(flags.set ? ['--set', flags.set] : [])])
    } catch (error) {
      if (!flags.set) this.logToStderr(chooseBackend)
      throw error
    }
  }
}
