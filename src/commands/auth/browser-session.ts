import {Flags} from '@oclif/core'
import {createBrowserSession} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {credStoreFlag} from '../../common/cred-store-flag.js'
import {activateCredentialMode, credentialMigration} from '../../common/credential-mode.js'
import {NexCommand} from '../../common/nex-command.js'
import {silenceSdkLoggers} from '../../common/sdk-logger.js'
import {writeBrowserSession} from '../../services/browser-session-writer.js'

export default class BrowserSessionCommand extends NexCommand {
  static description = 'Signs in to the instance with the stored credential of --auth and writes the session cookies to --output.\n\n' +
    'The file is Playwright storage state ({cookies, origins}), written with owner-only permissions (0600); its ' +
    'directory is created if missing. An existing file is refused unless --force, and a symlink or anything that ' +
    'is not a regular file is always refused. The cookies are a live UI session of that user: treat the file as ' +
    'a secret and delete it when done.\n\n' +
    'The session is checked before it is written: it must authenticate on its own, without the OAuth token. ' +
    '--auth is required here; the default alias is not used. An alias that holds OAuth client credentials is ' +
    'refused, since those are REST-only. Text output is the absolute path of the file. Nothing is changed on the ' +
    'instance beyond signing in.'
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> --auth dev --output ./.auth/dev.json', description: 'Write a session file for the alias dev'},
    {command: '<%= config.bin %> <%= command.id %> --auth dev --output ./.auth/dev.json --force --json', description: 'Replace the file, and print its path and expiry as JSON'},
  ]
  static flags = {
    auth: Flags.string({char: 'a', description: 'Stored credential alias to sign in as. Required: the default alias is not used. nex auth list shows the aliases.', required: true}),
    ...credStoreFlag,
    force: Flags.boolean({description: 'Replace an existing regular output file. Default: refuse.'}),
    output: Flags.string({description: 'Path of the Playwright storage-state file to write, with owner-only permissions.', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['playwright', 'storage state', 'cookies', 'ui session', 'browser automation', 'login', 'headless'],
    output: '{alias, instanceUrl, path, createdAt, oauthExpiresAt}',
    seeAlso: ['auth open', 'auth list'],
    useFor: [
      'giving Playwright or another browser automation a signed-in session without typing a password',
      'UI tests that must start already logged in',
    ],
    useInstead: [
      {command: 'auth open', for: 'a signed-in browser window for a person to use; this only writes a file'},
      {command: 'auth add', for: 'an alias that is not stored yet'},
    ],
  }
  static summary = 'Write a signed-in Playwright storage-state file (cookies) for a stored alias.'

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
