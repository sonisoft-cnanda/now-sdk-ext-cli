import {Flags} from '@oclif/core'
import {createBrowserSession, injectBrowserSessionCdp} from '@sonisoft/now-sdk-ext-core'
import {mkdir} from 'node:fs/promises'

import {type CommandGuide} from '../../common/command-guide.js'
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
  static description = 'Signs in with the stored credential of --auth, starts a browser with its own profile, and puts the session in it.\n\n' +
    'The browser is Edge unless --browser chrome or brave. It is started detached, with a profile directory of ' +
    'its own per alias (under $XDG_STATE_HOME/nex/ui-profiles, ~/.local/state by default) and a DevTools port ' +
    'on loopback, and it stays open after nex returns. --cdp skips the launch and injects the session into a ' +
    'browser that is already running with a remote debugging port. --output also writes the cookies as a ' +
    'Playwright storage-state file, owner-only; --force replaces an existing one.\n\n' +
    '--auth is required here; the default alias is not used, and an alias that holds OAuth client credentials ' +
    'is refused. It needs a desktop browser: for a headless agent use nex auth browser-session. Nothing is ' +
    'changed on the instance beyond signing in; what is then done in the browser is done as that user.'
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> --auth dev', description: 'Open the alias dev in Edge'},
    {command: '<%= config.bin %> <%= command.id %> --auth dev --browser chrome', description: 'Open in Chrome'},
    {command: '<%= config.bin %> <%= command.id %> --auth dev --cdp http://127.0.0.1:9222', description: 'Inject into an already-debuggable browser'},
  ]
  static flags = {
    auth: Flags.string({char: 'a', description: 'Stored credential alias to sign in as. Required: the default alias is not used. nex auth list shows the aliases.', required: true}),
    browser: Flags.option({
      default: 'edge',
      description: 'Desktop browser to launch. Ignored when --cdp is set.',
      options: ['edge', 'chrome', 'brave'] as const,
    })(),
    cdp: Flags.string({description: 'DevTools URL of a browser that is already running, e.g. http://127.0.0.1:9222. Skips launching one.'}),
    ...credStoreFlag,
    force: Flags.boolean({description: 'With --output: replace an existing regular file. Default: refuse.'}),
    output: Flags.string({description: 'Also write the session as a Playwright storage-state file at this path, with owner-only permissions.'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['browser', 'open instance', 'ui', 'login', 'edge', 'chrome', 'brave', 'devtools', 'cdp'],
    output: '{alias, browser, cdpUrl, instanceUrl, path, oauthExpiresAt}',
    seeAlso: ['auth browser-session', 'auth list'],
    useFor: [
      'opening the instance UI as the stored user without typing a password',
      'looking at a record or form in the browser after changing it from the command line',
    ],
    useInstead: [
      {command: 'auth browser-session', for: 'a session file for Playwright or a headless agent; this opens a window'},
      {command: 'auth add', for: 'an alias that is not stored yet'},
    ],
  }
  static summary = 'Open an instance in a desktop browser, already signed in as a stored alias.'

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
