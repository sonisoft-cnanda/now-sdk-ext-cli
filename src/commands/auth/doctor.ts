import {listAliases, loadConfig, probeAll} from '@sonisoft/sn-credstore'

import {credStoreFlag} from '../../common/cred-store-flag.js'
import {clientCredentialStatus, supportsNativeCredentials, usesNativeCredentials} from '../../common/credential-mode.js'
import {NexCommand} from '../../common/nex-command.js'
import {formatClientCredential, sdkCredentialSource} from '../../services/credential-display.service.js'

export class AuthDoctor extends NexCommand {
  static description = 'Report the credential source for this process and diagnose the bundled store.'
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %>', description: 'Check credential storage health'},
    {command: '<%= config.bin %> <%= command.id %> --json', description: 'Machine-readable output for CI'},
  ]
  static flags = {...credStoreFlag}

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
