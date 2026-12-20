import {Flags} from '@oclif/core'
import {createBrowserSession} from '@sonisoft/now-sdk-ext-core'

import {credStoreFlag} from '../../common/cred-store-flag.js'
import {activateCredentialMode, credentialMigration} from '../../common/credential-mode.js'
import {NexCommand} from '../../common/nex-command.js'
import {silenceSdkLoggers} from '../../common/sdk-logger.js'
import {writeBrowserSession} from '../../services/browser-session-writer.js'

export default class BrowserSessionCommand extends NexCommand {
  static description = 'Create a verified Playwright cookie session using a stored credential alias.'
  static enableJsonFlag = true
  static flags = {
    auth: Flags.string({char: 'a', description: 'Stored credential alias.', required: true}),
    ...credStoreFlag,
    force: Flags.boolean({description: 'Replace an existing regular output file.'}),
    output: Flags.string({description: 'Owner-only Playwright storage-state file.', required: true}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(BrowserSessionCommand)
    silenceSdkLoggers()
    activateCredentialMode()

    const session = await createBrowserSession({alias: flags.auth}).catch((error: unknown) => {
      const migration = credentialMigration(error)
      if (migration && error instanceof Error) {
        this.error(`${error.message} ${migration.advice}`, {code: migration.code})
      }

      throw error
    })
    const path = await writeBrowserSession(session, flags.output, flags.force)
    const metadata = {
      alias: session.alias, createdAt: session.createdAt, instanceUrl: session.instanceUrl,
      oauthExpiresAt: session.oauthExpiresAt, path,
    }
    if (!this.jsonEnabled()) this.log(path)
    return metadata
  }
}
