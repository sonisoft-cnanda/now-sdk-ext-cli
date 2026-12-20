import {Flags} from '@oclif/core'
import {createBrowserSession, injectBrowserSessionCdp} from '@sonisoft/now-sdk-ext-core'
import {mkdir} from 'node:fs/promises'

import {credStoreFlag} from '../../common/cred-store-flag.js'
import {activateCredentialMode, credentialMigration} from '../../common/credential-mode.js'
import {NexCommand} from '../../common/nex-command.js'
import {silenceSdkLoggers} from '../../common/sdk-logger.js'
import {writeBrowserSession} from '../../services/browser-session-writer.js'
import {
  allocateLoopbackPort,
  BROWSER_LABELS,
  type DesktopBrowserName,
  isWindowsBrowserBinary,
  isWsl,
  profileDirectory,
  resolveBrowserBinary,
  spawnDedicatedBrowser,
  startWslWindowsCdpBridge,
} from '../../services/desktop-browser.service.js'

function remediationOf(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return
  const value = error as {remediation?: unknown}
  return typeof value.remediation === 'string' ? value.remediation : undefined
}

export default class AuthOpen extends NexCommand {
  static description = 'Open a verified UI session in a dedicated desktop browser using a stored credential alias.'
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> -a bcbsscdev --cred-store', description: 'Open the alias in Edge'},
    {command: '<%= config.bin %> <%= command.id %> -a dev206299 --browser chrome', description: 'Open in Chrome'},
    {command: '<%= config.bin %> <%= command.id %> -a dev206299 --cdp http://127.0.0.1:9222', description: 'Inject into an already-debuggable browser'},
  ]
  static flags = {
    auth: Flags.string({char: 'a', description: 'Stored credential alias.', required: true}),
    browser: Flags.option({
      default: 'edge',
      description: 'Desktop browser to launch. Ignored when --cdp is set.',
      options: ['edge', 'chrome', 'brave'] as const,
    })(),
    cdp: Flags.string({description: 'Existing DevTools URL. Skips launching a browser.'}),
    ...credStoreFlag,
    force: Flags.boolean({description: 'Replace an existing regular output file.'}),
    output: Flags.string({description: 'Optional owner-only Playwright storage-state file.'}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(AuthOpen)
    silenceSdkLoggers()
    activateCredentialMode()

    const browser = flags.browser as DesktopBrowserName
    let disposeBridge: (() => void) | undefined
    try {
      const session = await createBrowserSession({alias: flags.auth})
      const path = flags.output ? await writeBrowserSession(session, flags.output, flags.force) : undefined
      let cdpUrl = flags.cdp
      if (!cdpUrl) {
        const binary = await resolveBrowserBinary(browser)
        if (isWsl() && isWindowsBrowserBinary(binary)) {
          const bridge = await startWslWindowsCdpBridge(flags.auth, binary)
          cdpUrl = bridge.cdpUrl
          disposeBridge = bridge.dispose
        } else {
          const port = await allocateLoopbackPort()
          const userDataDir = profileDirectory(flags.auth)
          await mkdir(userDataDir, {mode: 0o700, recursive: true})
          spawnDedicatedBrowser({binary, port, userDataDir})
          cdpUrl = `http://127.0.0.1:${port}`
        }
      }

      await injectBrowserSessionCdp({
        cdpUrl,
        session,
        ...(disposeBridge ? {timeoutMs: 30_000} : {}),
      })
      const metadata = {
        alias: session.alias,
        browser,
        cdpUrl,
        instanceUrl: session.instanceUrl,
        ...(path ? {path} : {}),
        ...(session.oauthExpiresAt ? {oauthExpiresAt: session.oauthExpiresAt} : {}),
      }
      if (!this.jsonEnabled()) this.log(`Opened ${session.instanceUrl} in ${BROWSER_LABELS[browser]}`)
      return metadata
    } catch (error: unknown) {
      const remediation = remediationOf(error)
      const migration = credentialMigration(error)
      if (migration && error instanceof Error) {
        this.error(`${remediation ?? error.message} ${migration.advice}`, {code: migration.code})
      }

      if (remediation) this.error(remediation)
      throw error
    } finally {
      disposeBridge?.()
    }
  }
}
