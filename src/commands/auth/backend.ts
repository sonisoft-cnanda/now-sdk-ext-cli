import {Flags} from '@oclif/core'

import {type CommandGuide} from '../../common/command-guide.js'
import {credStoreFlag} from '../../common/cred-store-flag.js'
import {chooseBackend, CredentialStoreCommand} from '../../common/credential-store-cli.js'

export default class AuthBackend extends CredentialStoreCommand {
  static description = 'Prints the active backend of the bundled credential store and whether each other backend works on this host.\n\n' +
    'With --set it saves file or systemd-creds as the preferred backend in the store\'s config.json instead. --set ' +
    'never converts or moves credentials: it is refused when the chosen backend cannot read the credentials that ' +
    'exist, when that backend is unavailable on this host, and while SN_CRED_STORE, SN_CRED_STORE_PATH or ' +
    'SN_CRED_STORE_KEY is set. The file backend keeps credentials in plaintext with owner-only permissions; ' +
    'systemd-creds encrypts them.\n\n' +
    'SN_CRED_STORE=<backend> in the environment selects a backend for one process without saving anything. There ' +
    'is no --json output here: nex auth doctor --json reports the same backends. No instance is contacted.'
  static examples = [
    {command: '<%= config.bin %> <%= command.id %>', description: 'Show the active backend and which others are available'},
    {command: '<%= config.bin %> <%= command.id %> --set systemd-creds', description: 'Prefer encrypted systemd-creds storage from now on'},
  ]
  static flags = {
    ...credStoreFlag,
    set: Flags.option({
      description: 'Save this backend as the preference for the bundled store. Does not convert existing credentials.',
      options: ['file', 'systemd-creds'] as const,
    })(),
  }
  static guide: CommandGuide = {
    effect: 'local',
    keywords: ['credential store', 'keyring', 'systemd-creds', 'encryption', 'plaintext', 'storage backend'],
    seeAlso: ['auth doctor', 'auth list'],
    useFor: [
      'which backend holds my credentials, and which others would work on this host',
      'choosing file or systemd-creds storage before any credential is saved',
    ],
    useInstead: [
      {command: 'auth doctor', for: 'the whole picture, also as --json: credential source, store path, backends and aliases'},
      {command: 'auth list', for: 'the stored aliases'},
    ],
  }
  static summary = 'Show which credential store backend is in use, or save a backend preference.'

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
