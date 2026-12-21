import {Errors, Flags} from '@oclif/core'

import {type CommandGuide} from '../../common/command-guide.js'
import {credStoreFlag} from '../../common/cred-store-flag.js'
import {chooseBackend, CredentialStoreCommand} from '../../common/credential-store-cli.js'
import {usageError} from '../../common/exit-codes.js'

type Write = (chunk: string | Uint8Array, ...rest: unknown[]) => boolean
const text = (chunk: string | Uint8Array): string => (typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'))

/**
 * Run a command of the bundled store's own CLI for a --json run, and return what it printed on stdout.
 *
 * That CLI prints its result as text on stdout, its failure as text on stderr, and returns an exit code, which
 * runCredentialCommand turns into this.exit(code). Under --json stdout carries one JSON document and nothing
 * else, so the text is kept back for the caller to build its document from, and a failure is thrown as an error:
 * the base command prints it as the usual error document, with the exit code the text run has.
 *
 * stderr passes through untouched: the prompts of a sign-in, and the URL to open, are written there. The last
 * thing the store's CLI writes to it before it fails is the reason, and that becomes the error's message.
 *
 * It is here, and auth add and auth import take it from here, because all three run the store's CLI.
 */
export async function captureStoreCommand(run: () => Promise<void>): Promise<string> {
  const stdout = process.stdout.write
  const stderr = process.stderr.write
  let printed = ''
  let last = ''
  process.stdout.write = ((chunk, ...rest) => {
    printed += text(chunk)
    const done = rest.at(-1)
    if (typeof done === 'function') done()
    return true
  }) as Write as typeof process.stdout.write
  process.stderr.write = ((chunk, ...rest) => {
    last = text(chunk)
    return (stderr as Write).call(process.stderr, chunk, ...rest)
  }) as Write as typeof process.stderr.write
  try {
    await run()
  } catch (error) {
    const {code, oclif} = error as {code?: string; oclif?: {exit?: number}}
    if (code !== 'EEXIT') throw error
    throw storeFailure(oclif?.exit ?? 1, last)
  } finally {
    process.stdout.write = stdout
    process.stderr.write = stderr
  }

  return printed
}

/** The error for a store command that returned a code: its own words, and exit 2 where it refused the command line. */
function storeFailure(exit: number, written: string): Error {
  // "sn-credstore: <message>", or "<message>\n\nRemediation: <what to do>" for an error of the store itself.
  const [message, remediation] = written.trim().replace(/^sn-credstore: /, '').split('\n\nRemediation: ')
  const suggestions = remediation ? [remediation] : undefined
  const reason = message || `The credential store command failed with exit code ${exit}.`
  return exit === 2 ? usageError(reason, suggestions) : new Errors.CLIError(reason, {exit: 1, suggestions})
}

interface BackendReport {
  active: string
  backends: Array<{available: boolean; description: string; error?: string; id: string; writable: boolean}>
  saved?: string
}

export default class AuthBackend extends CredentialStoreCommand {
  static description = 'Prints the active backend of the bundled credential store and whether each other backend works on this host.\n\n' +
    'With --set it saves file or systemd-creds as the preferred backend in the store\'s config.json instead. --set ' +
    'never converts or moves credentials: it is refused when the chosen backend cannot read the credentials that ' +
    'exist, when that backend is unavailable on this host, and while SN_CRED_STORE, SN_CRED_STORE_PATH or ' +
    'SN_CRED_STORE_KEY is set. The file backend keeps credentials in plaintext with owner-only permissions; ' +
    'systemd-creds encrypts them.\n\n' +
    'SN_CRED_STORE=<backend> in the environment selects a backend for one process without saving anything. ' +
    '--json returns the active backend and the state of each backend, and after --set the backend that was ' +
    'saved; it holds no credential. No instance is contacted.'
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %>', description: 'Show the active backend and which others are available'},
    {command: '<%= config.bin %> <%= command.id %> --set systemd-creds', description: 'Prefer encrypted systemd-creds storage from now on'},
    {command: '<%= config.bin %> <%= command.id %> --json', description: 'The same as one JSON document'},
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
    output: '{active, saved?, backends[{id, available, writable, description, error?}]}; saved is the --set value',
    seeAlso: ['auth doctor', 'auth list'],
    useFor: [
      'which backend holds my credentials, and which others would work on this host',
      'choosing file or systemd-creds storage before any credential is saved',
    ],
    useInstead: [
      {command: 'auth doctor', for: 'the whole picture: credential source, store path, backends and aliases'},
      {command: 'auth list', for: 'the stored aliases'},
    ],
  }
  static summary = 'Show which credential store backend is in use, or save a backend preference.'

  async run(): Promise<BackendReport | undefined> {
    const {flags} = await this.parse(AuthBackend)
    const command = ['backend', ...(flags.set ? ['--set', flags.set] : [])]
    if (!this.jsonEnabled()) {
      try {
        await this.runCredentialCommand('runCredstoreCli', command)
      } catch (error) {
        if (!flags.set) this.logToStderr(chooseBackend)
        throw error
      }

      return
    }

    if (flags.set) await captureStoreCommand(() => this.runCredentialCommand('runCredstoreCli', command))
    // The store's CLI reports the backends as JSON itself. Its document also carries its whole configuration;
    // the active backend and the backends are passed on, each as nex auth doctor --json reports it.
    const report = await captureStoreCommand(() => this.runCredentialCommand('runCredstoreCli', ['backend', '--json']))
    let parsed: null | {active?: unknown; probes?: unknown}
    try {
      parsed = JSON.parse(report)
    } catch {
      parsed = null
    }

    if (typeof parsed?.active !== 'string' || !Array.isArray(parsed.probes)) {
      this.error('The credential store did not report its backends in the expected form.', {suggestions: ['Run "nex auth doctor --json", which reads the backends itself.']})
    }

    return {
      active: parsed.active,
      backends: (parsed.probes as BackendReport['backends']).map(probe => ({
        available: probe.available === true,
        description: String(probe.description ?? ''),
        ...(probe.error === undefined ? {} : {error: String(probe.error)}),
        id: String(probe.id),
        writable: probe.writable === true,
      })),
      ...(flags.set ? {saved: flags.set} : {}),
    }
  }
}
