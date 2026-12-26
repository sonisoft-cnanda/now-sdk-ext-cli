/**
 * --json on nex auth add, backend, delete, import and use (NSE p4-json).
 *
 * Each prints exactly one JSON document on stdout, and the document never holds a password or a token.
 *
 * THE CREDENTIAL STORE OF THIS MACHINE IS NEVER OPENED. Three things keep it that way, and each is checked:
 *   - the environment points the store, its configuration, its state and the SDK's credentials directory at a
 *     temporary directory before the store's module is loaded, and before every command the test asks the store
 *     where it resolved (loadConfig().blobPath) and refuses to go on if that is not the temporary file;
 *   - the store's own CLI (runAuthCli, runCredstoreCli), which is what signs in to an instance and reads the
 *     SDK's store or the OS keyring, is replaced, and before every command the test checks that the module the
 *     commands import carries the replacement;
 *   - the instance in every command line is under .invalid, and the only import source used is now-sdk, whose
 *     directory is the temporary one, so a replacement that did not apply would still reach nothing real.
 *
 * nex auth delete and nex auth use run the store's real code against the temporary file store. The commands run
 * as classes: dist/ is not involved.
 */

import {afterAll, beforeEach, describe, expect, it, jest} from '@jest/globals'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

const STORE_ENV = ['SN_CRED_STORE', 'SN_CRED_STORE_PATH', 'SN_CRED_STORE_KEY', 'SN_CRED_STORE_DISABLE', 'SN_CRED_STORE_CLIENT_ALIAS',
  'SN_SDK_CREDENTIALS_DIR', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME'] as const
const savedEnv = Object.fromEntries(STORE_ENV.map(name => [name, process.env[name]]))

let home = ''
let store = ''
/** Remove the temporary directory. Only ever a directory this file made. */
function cleanup(): void {
  if (home.startsWith(path.join(os.tmpdir(), 'nex-auth-json-'))) fs.rmSync(home, {force: true, recursive: true})
}

/** Point every path the store reads at a new temporary directory. */
function redirect(): void {
  cleanup()
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-auth-json-'))
  store = path.join(home, 'credentials.json')
  process.env.SN_CRED_STORE = 'file'
  process.env.SN_CRED_STORE_PATH = store
  process.env.SN_SDK_CREDENTIALS_DIR = path.join(home, 'sdk')
  process.env.XDG_CONFIG_HOME = home
  process.env.XDG_STATE_HOME = path.join(home, 'state')
  delete process.env.SN_CRED_STORE_KEY
  delete process.env.SN_CRED_STORE_DISABLE
  delete process.env.SN_CRED_STORE_CLIENT_ALIAS
}

// Before the store's module is loaded at all.
redirect()

const runAuthCli = jest.fn<(args: string[]) => Promise<number>>()
const runCredstoreCli = jest.fn<(args: string[]) => Promise<number>>()
const actual = await import('@sonisoft/sn-credstore')
jest.unstable_mockModule('@sonisoft/sn-credstore', () => ({...actual, runAuthCli, runCredstoreCli}))

const credstore = await import('@sonisoft/sn-credstore')
const {default: AuthAdd} = await import('../../../src/commands/auth/add.js')
const {default: AuthBackend} = await import('../../../src/commands/auth/backend.js')
const {AuthDelete} = await import('../../../src/commands/auth/delete.js')
const {default: AuthImport} = await import('../../../src/commands/auth/import.js')
const {AuthUse} = await import('../../../src/commands/auth/use.js')

// Made-up credentials. Every secret field has a value that appears nowhere else.
const SECRETS = {
  accessToken: 'ACCESS-TOKEN-7f3a9c',
  password: 'PASSWORD-2b8e41',
  refreshToken: 'REFRESH-TOKEN-d05c6e',
  sdkPassword: 'SDK-PASSWORD-91ab37',
}
const EXPIRES = 4_102_444_800 // 2100-01-01T00:00:00Z, in UNIX seconds as the store keeps it
const basic = (alias: string, isDefault: boolean, password = SECRETS.password) => ({
  alias, creds: {instanceUrl: `https://${alias}.example.invalid`, password, type: 'basic' as const, username: 'tester'}, isDefault,
})
const oauth = (alias: string, isDefault: boolean) => ({
  alias,
  creds: {access_token: SECRETS.accessToken, expires_at: EXPIRES, instanceUrl: `https://${alias}.example.invalid`, refresh_token: SECRETS.refreshToken, token_type: 'Bearer', type: 'oauth' as const},
  isDefault,
})
type Entry = ReturnType<typeof basic> | ReturnType<typeof oauth>
const seed = (entries: Record<string, Entry>): void => fs.writeFileSync(store, actual.serializeKeyStore(entries), {mode: 0o600})
/** The aliases in the temporary store, read from the file. */
const stored = (): string[] => Object.keys(JSON.parse(fs.readFileSync(store, 'utf8')) as object).sort()

/** Fail before a command runs unless the store resolved to the temporary file and the store's CLI is replaced. */
function assertIsolated(): void {
  const resolved = credstore.loadConfig()
  if (!store.startsWith(os.tmpdir() + path.sep) || resolved.blobPath !== store || resolved.store !== 'file') {
    throw new Error(`The credential store is not the temporary one: ${resolved.store} at ${resolved.blobPath}`)
  }

  if (credstore.runAuthCli !== runAuthCli || credstore.runCredstoreCli !== runCredstoreCli || !jest.isMockFunction(credstore.runAuthCli)) {
    throw new Error('The credential store CLI is not replaced: a command here could sign in or read the SDK store.')
  }
}

interface Run {
  /** The exit code: of the error thrown in text mode, of process.exitCode under --json. */
  code: number
  /** stdout parsed, when it is JSON. */
  document?: any
  /** Whether the command left process.stdout.write and process.stderr.write as it found them. */
  restored: boolean
  result?: unknown
  stderr: string
  /** Everything that reached stdout, by either route. */
  stdout: string
}

type Runnable = {run(argv: string[]): Promise<unknown>}

/** Run a command class and collect what it wrote. */
async function run(command: Runnable, argv: string[]): Promise<Run> {
  assertIsolated()
  const out: string[] = []
  const err: string[] = []
  // oclif writes with console.log and console.error; the store's CLI writes to the streams.
  const spies = [
    jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { out.push(`${args.join(' ')}\n`) }),
    jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { err.push(`${args.join(' ')}\n`) }),
    jest.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => { out.push(String(chunk)); return true }),
    jest.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => { err.push(String(chunk)); return true }),
  ]
  process.exitCode = undefined
  let code = 0
  let restored = false
  let result: unknown
  try {
    result = await command.run(argv)
    code = Number(process.exitCode ?? 0)
  } catch (error) {
    code = (error as {oclif?: {exit?: number}}).oclif?.exit ?? -1
    // In text mode oclif's own handler prints the error; here the test holds it.
    if ((error as {code?: string}).code !== 'EEXIT') err.push(`${(error as Error).message}\n`)
  } finally {
    restored = process.stdout.write === spies[2] && process.stderr.write === spies[3]
    for (const spy of spies) spy.mockRestore()
    process.exitCode = undefined
  }

  const stdout = out.join('')
  let document: unknown
  try { document = JSON.parse(stdout) } catch { /* text */ }
  return {code, document, restored, result, stderr: err.join(''), stdout}
}

/** No value of a secret field of any seeded credential is in the text. */
function expectNoSecret(text: string): void {
  for (const secret of Object.values(SECRETS)) expect(text).not.toContain(secret)
}

/** A document under --json: stdout is that one document, it is what run() returned, and it holds no secret. */
function expectDocument(result: Run): any {
  expect(result.document).toBeDefined()
  expect(result.document).toEqual(JSON.parse(JSON.stringify(result.result)))
  expect(result.restored).toBe(true)
  expectNoSecret(result.stdout)
  return result.document
}

beforeEach(() => {
  redirect()
  jest.clearAllMocks()
  runAuthCli.mockRejectedValue(new Error('runAuthCli was called without a test saying what it does'))
  runCredstoreCli.mockRejectedValue(new Error('runCredstoreCli was called without a test saying what it does'))
  expect(() => assertIsolated()).not.toThrow()
  seed({dev: basic('dev', true), qa: oauth('qa', false)})
})
afterAll(() => {
  cleanup()
  for (const name of STORE_ENV) {
    if (savedEnv[name] === undefined) delete process.env[name]
    else process.env[name] = savedEnv[name]
  }
})

describe('the test itself', () => {
  it('reads and writes a store of its own, in a temporary directory', async () => {
    expect(credstore.loadConfig().blobPath).toBe(store)
    expect(store.startsWith(os.tmpdir() + path.sep)).toBe(true)
    expect((await credstore.listAliases()).path).toBe(store)
    expect(stored()).toEqual(['dev', 'qa'])
  })

  it('refuses to run a command when the store is not the temporary one', async () => {
    process.env.SN_CRED_STORE_PATH = path.join(os.tmpdir(), 'somewhere-else.json')
    await expect(run(AuthDelete, ['dev'])).rejects.toThrow('The credential store is not the temporary one')
    process.env.SN_CRED_STORE_PATH = store
    expect(stored()).toEqual(['dev', 'qa'])
  })
})

describe('nex auth use --json', () => {
  it('prints the alias that is now the default, as nex auth list shows it', async () => {
    const result = await run(AuthUse, ['qa', '--json'])
    expect(result.code).toBe(0)
    expect(expectDocument(result)).toEqual({alias: 'qa', expired: false, expiresAt: EXPIRES, instanceUrl: 'https://qa.example.invalid', isDefault: true, type: 'oauth'})
    expect((await credstore.listAliases()).aliases.filter(info => info.isDefault).map(info => info.alias)).toEqual(['qa'])
  })

  it('prints the user name of a basic alias, never its password', async () => {
    const result = await run(AuthUse, ['dev', '--json'])
    expect(expectDocument(result)).toEqual({alias: 'dev', instanceUrl: 'https://dev.example.invalid', isDefault: true, type: 'basic', username: 'tester'})
  })

  it('prints the same text as before without --json', async () => {
    const result = await run(AuthUse, ['qa'])
    expect(result).toMatchObject({code: 0, stderr: '', stdout: 'Default alias is now "qa"\n'})
  })

  it('an alias that is not stored is the usual error document, exit 1, as in text mode', async () => {
    const json = await run(AuthUse, ['nosuch', '--json'])
    expect(json.code).toBe(1)
    expect(json.document.error).toMatchObject({message: 'No such alias "nosuch".', oclif: {exit: 1}, suggestions: ['Run "nex auth list" to see stored aliases.']})
    expectNoSecret(json.stdout)
    const text = await run(AuthUse, ['nosuch'])
    expect(text).toMatchObject({code: 1, stdout: ''})
    expect(text.stderr).toContain('No such alias "nosuch".')
  })
})

describe('nex auth delete --json', () => {
  it('removes one alias and says which', async () => {
    const result = await run(AuthDelete, ['qa', '--json'])
    expect(result.code).toBe(0)
    expect(expectDocument(result)).toEqual({alias: 'qa', all: false})
    expect(stored()).toEqual(['dev'])
  })

  it('removes every alias with --all --confirm', async () => {
    const result = await run(AuthDelete, ['--all', '--confirm', '--json'])
    expect(result.code).toBe(0)
    expect(expectDocument(result)).toEqual({all: true})
    expect((await credstore.listAliases()).aliases).toEqual([])
  })

  it('prints the same text as before without --json', async () => {
    expect(await run(AuthDelete, ['qa'])).toMatchObject({code: 0, stderr: '', stdout: 'Removed "qa".\n'})
    expect(await run(AuthDelete, ['--all', '--confirm'])).toMatchObject({code: 0, stderr: '', stdout: 'Removed all stored credentials.\n'})
  })

  it.each([
    [['dev', '--all'], 'Both an alias ("dev") and --all were given'],
    [['dev', '--all', '--confirm'], 'Both an alias ("dev") and --all were given'],
    [['--all'], 'Add --confirm to do it'],
    [['dev', '--confirm'], '--confirm goes with --all'],
    [[], 'Name the alias to remove.'],
  ])('still refuses %j with exit 2 and removes nothing, as a document under --json', async (argv, message) => {
    const text = await run(AuthDelete, argv)
    expect(text.code).toBe(2)
    expect(text.stdout).toBe('')
    expect(text.stderr).toContain(message)
    const json = await run(AuthDelete, [...argv, '--json'])
    expect(json.code).toBe(2)
    expect(json.document.error.message).toContain(message)
    expect(json.document.error.oclif.exit).toBe(2)
    expectNoSecret(json.stdout)
    expect(stored()).toEqual(['dev', 'qa'])
  })

  it('an alias that is not stored is the usual error document, exit 1', async () => {
    const result = await run(AuthDelete, ['nosuch', '--json'])
    expect(result.code).toBe(1)
    expect(result.document.error).toMatchObject({message: 'No such alias "nosuch".', oclif: {exit: 1}})
    expect(stored()).toEqual(['dev', 'qa'])
  })
})

describe('nex auth add --json', () => {
  const ADD = ['https://new.example.invalid', '--alias', 'new', '--type', 'basic', '--username', 'tester', '--password-stdin']
  /** What the store's CLI does on a successful sign-in: save the alias as the default, and say so on stdout. */
  const signsIn = (entry: Entry) => async (): Promise<number> => {
    seed({dev: basic('dev', false), [entry.alias]: {...entry, isDefault: true}, qa: oauth('qa', false)})
    process.stdout.write(`Saved "${entry.alias}" for ${entry.creds.instanceUrl} as the default alias.\n`)
    return 0
  }

  it('prints the saved alias, read back from the store, and not what the sign-in printed', async () => {
    runAuthCli.mockImplementation(signsIn(basic('new', true)))
    const result = await run(AuthAdd, [...ADD, '--json'])
    expect(runAuthCli).toHaveBeenCalledWith(['--add=https://new.example.invalid', '--alias=new', '--type=basic', '--username=tester', '--password-stdin'])
    expect(result.code).toBe(0)
    expect(expectDocument(result)).toEqual({alias: 'new', instanceUrl: 'https://new.example.invalid', isDefault: true, type: 'basic', username: 'tester'})
    expect(result.stdout).not.toContain('Saved "new"')
  })

  it('finds an alias that was asked for at a prompt: it is the default after the sign-in', async () => {
    runAuthCli.mockImplementation(signsIn(oauth('prompted', true)))
    const result = await run(AuthAdd, ['https://prompted.example.invalid', '--type', 'oauth', '--json'])
    expect(expectDocument(result)).toEqual({alias: 'prompted', expired: false, expiresAt: EXPIRES, instanceUrl: 'https://prompted.example.invalid', isDefault: true, type: 'oauth'})
  })

  it('keeps what the sign-in wrote to stderr on stderr, and nothing it wrote to stdout reaches stdout', async () => {
    runAuthCli.mockImplementation(async () => {
      process.stderr.write('Open this URL in a browser to sign in to ServiceNow:\nhttps://new.example.invalid/oauth_auth.do\n')
      // The store's CLI prints no secret. If it ever did, the document would still not carry it.
      process.stdout.write(`debug: ${SECRETS.password}\n`)
      return signsIn(basic('new', true))()
    })
    const result = await run(AuthAdd, [...ADD, '--json'])
    expect(result.stderr).toContain('Open this URL in a browser')
    expect(expectDocument(result).alias).toBe('new')
  })

  it('prints the same text as before without --json', async () => {
    runAuthCli.mockImplementation(signsIn(basic('new', true)))
    const result = await run(AuthAdd, ADD)
    expect(result).toMatchObject({code: 0, stderr: '', stdout: 'Saved "new" for https://new.example.invalid as the default alias.\n'})
  })

  it('a failed sign-in is the usual error document, with the exit code the text run has', async () => {
    runAuthCli.mockImplementation(async () => {
      process.stderr.write('sn-credstore: Basic login failed. Check the instance, username and password.\n')
      return 1
    })
    const text = await run(AuthAdd, ADD)
    expect(text).toMatchObject({code: 1, stdout: ''})
    const json = await run(AuthAdd, [...ADD, '--json'])
    expect(json.code).toBe(1)
    expect(json.document.error).toMatchObject({message: 'Basic login failed. Check the instance, username and password.', oclif: {exit: 1}})
    expect(json.stderr).toContain('Basic login failed')
    expectNoSecret(json.stdout)
  })

  it('a command line the store refuses is exit 2 in both modes, and a store error keeps its remediation', async () => {
    runAuthCli.mockImplementation(async () => { process.stderr.write('Invalid authentication options.\n'); return 2 })
    expect((await run(AuthAdd, ADD)).code).toBe(2)
    const refused = await run(AuthAdd, [...ADD, '--json'])
    expect(refused.code).toBe(2)
    expect(refused.document.error).toMatchObject({message: 'Invalid authentication options.', oclif: {exit: 2}})

    runAuthCli.mockImplementation(async () => { process.stderr.write('The credential store is locked.\n\nRemediation: Retry in a moment.\n'); return 1 })
    const locked = await run(AuthAdd, [...ADD, '--json'])
    expect(locked.code).toBe(1)
    expect(locked.document.error).toMatchObject({message: 'The credential store is locked.', suggestions: ['Retry in a moment.']})
  })

  it('puts stdout and stderr back as they were, after a failure too, and a failure with no words still says it failed', async () => {
    runAuthCli.mockImplementation(async () => 1)
    const failed = await run(AuthAdd, [...ADD, '--json'])
    expect(failed.document.error.message).toBe('The credential store command failed with exit code 1.')
    expect(failed.restored).toBe(true)
    runAuthCli.mockRejectedValue(new Error('The store module threw.'))
    const threw = await run(AuthAdd, [...ADD, '--json'])
    expect(threw.document.error.message).toBe('The store module threw.')
    expect(threw.restored).toBe(true)
  })
})

describe('nex auth backend --json', () => {
  const probes = () => [
    {available: true, description: `file (unencrypted, mode 600) at ${store}`, id: 'file', writable: true},
    {available: false, description: `systemd-creds --user (--with-key=host, --name=sn-credstore-v1) at ${store}`, error: 'systemd-creds is not usable in this session', id: 'systemd-creds', writable: true},
  ]
  /** The store's CLI: `backend --json` is its own document, `backend --set` and `backend` print text. */
  const backend = (active = 'file') => async (args: string[]): Promise<number> => {
    if (args.includes('--json')) {
      const config = {allowPlaintext: false, blobPath: store, disabled: false, lockTimeoutMs: 40_000, store: active, systemdKey: 'host'}
      process.stdout.write(`${JSON.stringify({active, config, probes: probes()}, null, 2)}\n`)
    } else if (args.includes('--set')) {
      process.stdout.write('Selected file storage. Credentials are stored in plaintext with owner-only permissions.\n')
    } else {
      process.stdout.write(`Active backend: file (unencrypted, mode 600) at ${store}\n\nAvailable backends:\n* file            available\n`)
    }

    return 0
  }

  it('prints the active backend and the state of each, without the store\'s configuration', async () => {
    runCredstoreCli.mockImplementation(backend())
    const result = await run(AuthBackend, ['--json'])
    expect(runCredstoreCli.mock.calls).toEqual([[['backend', '--json']]])
    expect(result.code).toBe(0)
    expect(expectDocument(result)).toEqual({active: 'file', backends: probes()})
  })

  it('--set saves the preference, then reports the backends and what was saved', async () => {
    runCredstoreCli.mockImplementation(backend())
    const result = await run(AuthBackend, ['--set', 'file', '--json'])
    expect(runCredstoreCli.mock.calls).toEqual([[['backend', '--set', 'file']], [['backend', '--json']]])
    expect(expectDocument(result)).toEqual({active: 'file', backends: probes(), saved: 'file'})
    expect(result.stdout).not.toContain('Selected file storage')
  })

  it('prints the same text as before without --json', async () => {
    runCredstoreCli.mockImplementation(backend())
    const shown = await run(AuthBackend, [])
    expect(runCredstoreCli.mock.calls).toEqual([[['backend']]])
    expect(shown.stdout).toBe(`Active backend: file (unencrypted, mode 600) at ${store}\n\nAvailable backends:\n* file            available\n`)
    const set = await run(AuthBackend, ['--set', 'file'])
    expect(set).toMatchObject({code: 0, stdout: 'Selected file storage. Credentials are stored in plaintext with owner-only permissions.\n'})
  })

  it('a refused --set is the usual error document, and the backends are not read after it', async () => {
    runCredstoreCli.mockImplementation(async () => {
      process.stderr.write('sn-credstore: Unset SN_CRED_STORE, SN_CRED_STORE_PATH and SN_CRED_STORE_KEY before saving a persistent backend.\n')
      return 1
    })
    const result = await run(AuthBackend, ['--set', 'file', '--json'])
    expect(result.code).toBe(1)
    expect(result.document.error.message).toBe('Unset SN_CRED_STORE, SN_CRED_STORE_PATH and SN_CRED_STORE_KEY before saving a persistent backend.')
    expect(runCredstoreCli).toHaveBeenCalledTimes(1)
  })

  it('a report that is not the expected document is an error, not a guess', async () => {
    runCredstoreCli.mockImplementation(async () => { process.stdout.write('Active backend: file\n'); return 0 })
    const result = await run(AuthBackend, ['--json'])
    expect(result.code).toBe(1)
    expect(result.document.error.message).toBe('The credential store did not report its backends in the expected form.')
  })
})

describe('nex auth import --json', () => {
  // What the ServiceNow SDK's store holds, secrets included, in this test's world.
  const source = (): Entry[] => [basic('sdkdev', true, SECRETS.sdkPassword), oauth('sdkqa', false), {...oauth('old', false), creds: {...oauth('old', false).creds, expires_at: 946_684_800}}]
  /** The line the store's CLI prints for an alias (cli/commands/import.js, describeEntry). */
  const line = (entry: Entry): string => {
    const {creds} = entry
    const detail = creds.type === 'oauth'
      ? `expires ${new Date(creds.expires_at * 1000).toISOString()}${creds.expires_at * 1000 < Date.now() ? ' (EXPIRED — will refresh on first use)' : ''}`
      : `username ${creds.username}`
    return `  ${entry.isDefault ? '*' : ' '} ${entry.alias.padEnd(20)} ${creds.type.padEnd(6)} ${creds.instanceUrl}  [${detail}]`
  }

  /** The store's CLI for an import: the notice on stderr, the report on stdout. */
  const imports = (skipped: string[] = []) => async (args: string[]): Promise<number> => {
    const entries = source()
    process.stderr.write('Reading the now-sdk store — this may prompt for your wallet password.\n')
    process.stdout.write(`Found ${entries.length} credential(s):\n`)
    for (const entry of entries) process.stdout.write(`${line(entry)}\n`)
    if (args.includes('--dry-run')) {
      process.stdout.write('\nDry run — nothing was written.\n')
      return 0
    }

    if (skipped.length > 0) process.stdout.write(`\nSkipping ${skipped.length} alias(es) already present: ${skipped.join(', ')}\nUse --overwrite to replace them.\n`)
    process.stdout.write(`\nImported ${entries.length - skipped.length} credential(s) into file (unencrypted, mode 600) at ${store}\nVerified ${entries.length} alias(es) readable.\n`)
    process.stdout.write('The now-sdk store was left intact as a rollback path; a bare `now-sdk` (without now-sdk-x) keeps using it.\n')
    return 0
  }

  const found = [
    {alias: 'sdkdev', instanceUrl: 'https://sdkdev.example.invalid', isDefault: true, type: 'basic', username: 'tester'},
    {alias: 'sdkqa', expired: false, expiresAt: EXPIRES, instanceUrl: 'https://sdkqa.example.invalid', isDefault: false, type: 'oauth'},
    {alias: 'old', expired: true, expiresAt: 946_684_800, instanceUrl: 'https://old.example.invalid', isDefault: false, type: 'oauth'},
  ]

  it('--dry-run lists the aliases found, as nex auth list shows an alias, and says nothing was written', async () => {
    runCredstoreCli.mockImplementation(imports())
    const result = await run(AuthImport, ['--from', 'now-sdk', '--dry-run', '--json'])
    expect(runCredstoreCli.mock.calls).toEqual([[['import', '--from', 'now-sdk', '--dry-run']]])
    expect(result.code).toBe(0)
    expect(expectDocument(result)).toEqual({dryRun: true, found, from: 'now-sdk'})
    expect(result.stderr).toContain('Reading the now-sdk store')
  })

  it('a real import adds how many were written and which were skipped', async () => {
    runCredstoreCli.mockImplementation(imports(['sdkqa', 'old']))
    const result = await run(AuthImport, ['--from', 'now-sdk', '--json'])
    expect(expectDocument(result)).toEqual({dryRun: false, found, from: 'now-sdk', imported: 1, skipped: ['sdkqa', 'old']})
  })

  it('--overwrite is passed on, and nothing is skipped', async () => {
    runCredstoreCli.mockImplementation(imports())
    const result = await run(AuthImport, ['--from', 'now-sdk', '--overwrite', '--json'])
    expect(runCredstoreCli.mock.calls).toEqual([[['import', '--from', 'now-sdk', '--overwrite']]])
    expect(expectDocument(result)).toEqual({dryRun: false, found, from: 'now-sdk', imported: 3, skipped: []})
  })

  it('prints the same text as before without --json', async () => {
    runCredstoreCli.mockImplementation(imports())
    const result = await run(AuthImport, ['--from', 'now-sdk', '--dry-run'])
    expect(result.code).toBe(0)
    expect(result.stdout).toBe(`Found 3 credential(s):\n${source().map(entry => line(entry)).join('\n')}\n\nDry run — nothing was written.\n`)
    expectNoSecret(result.stdout)
  })

  it('a source the store refuses is exit 2 in both modes, with the store\'s own words under --json', async () => {
    const refusal = 'now-sdk 4.14+ has saved its credential encryption key in the OS keyring: a now-sdk 4.14 or newer has taken over these credentials.\nTo import the older keyring copy anyway, add --allow-stale.\n'
    runCredstoreCli.mockImplementation(async () => { process.stderr.write(refusal); return 2 })
    expect((await run(AuthImport, ['--from', 'now-sdk'])).code).toBe(2)
    const json = await run(AuthImport, ['--from', 'now-sdk', '--json'])
    expect(json.code).toBe(2)
    expect(json.document.error).toMatchObject({message: refusal.trim(), oclif: {exit: 2}})
  })

  it('an empty source is exit 1 in both modes', async () => {
    runCredstoreCli.mockImplementation(async () => { process.stderr.write('Nothing to import: the source is empty.\n'); return 1 })
    expect((await run(AuthImport, ['--from', 'now-sdk'])).code).toBe(1)
    const json = await run(AuthImport, ['--from', 'now-sdk', '--json'])
    expect(json.code).toBe(1)
    expect(json.document.error.message).toBe('Nothing to import: the source is empty.')
  })

  it('a report in another form is an error that says so, never a document with aliases missing', async () => {
    runCredstoreCli.mockImplementation(async () => {
      process.stdout.write(`Found 2 credential(s):\n${line(basic('sdkdev', true, SECRETS.sdkPassword))}\n  sdkqa: oauth, password ${SECRETS.sdkPassword}\n\nDry run — nothing was written.\n`)
      return 0
    })
    const result = await run(AuthImport, ['--from', 'now-sdk', '--dry-run', '--json'])
    expect(result.code).toBe(1)
    expect(result.document.error.message).toContain('its report was not in the form nex reads')
    expectNoSecret(result.stdout)
  })
})

describe('help', () => {
  const commands = {'auth add': AuthAdd, 'auth backend': AuthBackend, 'auth delete': AuthDelete, 'auth import': AuthImport, 'auth use': AuthUse}

  it.each(Object.keys(commands))('nex %s takes --json, states the document\'s shape, and no longer says there is none', name => {
    const command = commands[name as keyof typeof commands]
    expect(command.enableJsonFlag).toBe(true)
    expect(command.guide.output).toMatch(/^\{/)
    expect(command.description).not.toMatch(/no --json output/i)
    expect(command.description).toContain('--json')
  })
})
