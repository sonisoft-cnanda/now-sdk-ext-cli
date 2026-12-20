import {listAliases, loadConfig, probeAll} from '@sonisoft/sn-credstore'

import {type CommandGuide} from '../../common/command-guide.js'
import {credStoreFlag} from '../../common/cred-store-flag.js'
import {clientCredentialStatus, supportsNativeCredentials, usesNativeCredentials} from '../../common/credential-mode.js'
import {NexCommand} from '../../common/nex-command.js'
import {formatClientCredential, sdkCredentialSource} from '../../services/credential-display.service.js'

export class AuthDoctor extends NexCommand {
  static description = 'Reads the credential configuration of this process and the bundled store, and changes nothing.\n\n' +
    'It reports the credential source (the bundled store, or the ServiceNow SDK when SN_CRED_STORE_DISABLE is ' +
    'set), the store backend and the path of its file, whether each backend is available on this host, and the ' +
    'stored aliases with their type and instance URL; the default is marked with *. Secrets are never printed. ' +
    'A store that cannot be read is reported, with what to do about it, in place of the aliases, and the ' +
    'command still exits 0.\n\n' +
    'No instance is contacted, so it does not say whether a stored credential still works. Run it with --json ' +
    'to confirm where the store resolved (path) before a command that changes the store.'
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %>', description: 'Check credential storage health'},
    {command: '<%= config.bin %> <%= command.id %> --json', description: 'Machine-readable output for CI'},
  ]
  static flags = {...credStoreFlag}
  static guide: CommandGuide = {
    effect: 'local',
    keywords: ['diagnose', 'troubleshoot', 'credentials not found', 'store path', 'keyring', 'SN_CRED_STORE'],
    output: '{source, store, configuredStore, path, nativeSupported, backends[{id, available, writable, description, error}], aliases[{alias, isDefault, type, instanceUrl, username, expiresAt, expired}], clientAlias, clientError, readError}',
    seeAlso: ['auth list', 'auth backend', 'policy status'],
    useFor: [
      'why a command says no credential was found (exit code 3)',
      'where the credential store file is, and which backend it uses',
      'confirming that a redirected store (SN_CRED_STORE_PATH) took effect',
    ],
    useInstead: [
      {command: 'auth list', for: 'only the aliases, with the OAuth token expiry'},
      {command: 'auth backend', for: 'saving a backend preference: --set'},
      {command: 'policy status', for: 'a command refused by policy (exit code 4); that is not a credential problem'},
    ],
  }
  static summary = 'Report where credentials come from, the store path and backends, and the aliases.'

  async run(): Promise<unknown> {
    await this.parse(AuthDoctor)

    const config = loadConfig()
    const source = usesNativeCredentials() ? 'sn-credstore' : 'sdk'
    const nativeSupported = supportsNativeCredentials()
    const backends = await probeAll(config)

    let summary
    let readError: string | undefined
    try {
      summary = await listAliases(config)
    } catch (error) {
      const {remediation} = error as {remediation?: string}
      readError = remediation ?? 'Unable to read the bundled credential store. Check the backend and path.'
    }

    const report = {
      aliases: summary?.aliases ?? [],
      backends,
      configuredStore: config.store,
      nativeSupported,
      path: config.blobPath,
      source,
      store: summary?.store ?? config.store,
      ...clientCredentialStatus(),
      ...(readError ? {readError} : {}),
    }

    if (this.jsonEnabled()) return report

    if (source === 'sdk') {
      this.log(sdkCredentialSource)
    } else if (nativeSupported) {
      this.log('Credential source: bundled store.')
    } else {
      this.log('Credential source: unavailable. Update nex with npm install -g @sonisoft/now-sdk-ext-cli@latest.')
    }

    this.log('')
    this.log(`Bundled store: ${report.store}`)
    this.log(`Path: ${report.path}`)
    this.log('For an existing unencrypted file store, select it explicitly with SN_CRED_STORE=file.')
    this.log('')
    this.log('Backends:')
    for (const backend of backends) {
      const state = backend.available ? 'available' : 'unavailable'
      this.log(`  ${backend.id.padEnd(14)} ${state}${backend.error ? ` (${backend.error})` : ''}`)
      this.log(`  ${''.padEnd(14)} ${backend.description}`)
    }

    this.log('')
    if (readError) {
      this.log(`Credentials in bundled store could not be read. ${readError}`)
    } else {
      this.log(`Credentials in bundled store: ${report.aliases.length}`)
      for (const info of report.aliases) {
        this.log(`  ${info.isDefault ? '*' : ' '} ${info.alias}  (${info.type})  ${info.instanceUrl}`)
      }
    }

    for (const line of formatClientCredential(report, report.aliases, source)) this.log(line)

    return report
  }
}
