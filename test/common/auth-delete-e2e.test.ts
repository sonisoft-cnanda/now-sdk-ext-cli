/**
 * nex auth delete, through the real binary, against a throwaway credential store.
 *
 * `nex auth delete dev --all` used to remove every stored credential: --all won over the alias, and nothing was
 * asked. Each test seeds a store of its own in a temporary directory with two made-up entries and checks what is
 * left. The store of the machine is never opened: SN_CRED_STORE_PATH points every command at the temporary file.
 */

import {afterEach, beforeEach, describe, expect, it} from '@jest/globals'
import {serializeKeyStore} from '@sonisoft/sn-credstore'
import {execFile} from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {promisify} from 'node:util'

const execFileAsync = promisify(execFile)
const REPO = process.cwd()
const RUN = path.join(REPO, 'bin', 'run.js')
const BUILT = fs.existsSync(path.join(REPO, 'dist', 'commands'))
let home: string
let store: string

const entry = (alias: string, isDefault: boolean) => ({
  alias, creds: {instanceUrl: `https://${alias}.example.invalid`, password: 'not-a-real-password', type: 'basic' as const, username: 'tester'}, isDefault,
})

async function nex(args: string[]): Promise<{code: number; stderr: string; stdout: string}> {
  const env: NodeJS.ProcessEnv = {...process.env, SN_CRED_STORE: 'file', SN_CRED_STORE_PATH: store, HOME: home, SN_SDK_CREDENTIALS_DIR: path.join(home, 'sdk'), XDG_CONFIG_HOME: home, XDG_STATE_HOME: path.join(home, 'state')}
  delete env.NODE_ENV
  for (const key of Object.keys(env)) if (key.startsWith('JEST_')) delete env[key]
  try {
    const {stderr, stdout} = await execFileAsync(process.execPath, [RUN, ...args], {env, timeout: 60_000})
    return {code: 0, stderr, stdout}
  } catch (error) {
    const failure = error as {code?: number; stderr?: string; stdout?: string}
    return {code: failure.code ?? -1, stderr: failure.stderr ?? '', stdout: failure.stdout ?? ''}
  }
}

/** The aliases in the temporary store, read from the file. */
const stored = (): string[] => Object.keys(JSON.parse(fs.readFileSync(store, 'utf8')) as object).sort()

const maybe = BUILT ? describe : describe.skip

maybe('nex auth delete', () => {
  beforeEach(async () => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-auth-delete-'))
    store = path.join(home, 'credentials.json')
    // A guard on the test itself: it must never be pointed at a store outside its own temporary directory.
    expect(store.startsWith(os.tmpdir())).toBe(true)
    fs.writeFileSync(store, serializeKeyStore({dev: entry('dev', true), qa: entry('qa', false)}), {mode: 0o600})
    // And on the CLI: ask it which store it resolved, in the environment the delete will run in, before any delete.
    // If the redirect ever stops working, every test here fails without touching the store of this machine.
    const doctor = await nex(['auth', 'doctor', '--json'])
    if (!doctor.stdout.includes(JSON.stringify(store).slice(1, -1))) throw new Error(`nex resolved another credential store than ${store}; nothing was deleted`)
  })
  afterEach(() => { fs.rmSync(home, {force: true, recursive: true}) })

  it('starts from a store the CLI can read', async () => {
    const list = await nex(['auth', 'list'])
    expect(list.stdout).toContain('dev.example.invalid')
    expect(list.stdout).toContain('qa.example.invalid')
  })

  it('refuses an alias together with --all, and removes nothing', async () => {
    const result = await nex(['auth', 'delete', 'dev', '--all'])
    expect(result.code).toBe(2)
    expect(result.stderr).toContain('Both an alias ("dev") and --all were given')
    expect(result.stderr).toContain('Nothing was removed')
    expect(stored()).toEqual(['dev', 'qa'])
  })

  it('refuses an alias together with --all even when --confirm is given', async () => {
    const result = await nex(['auth', 'delete', 'dev', '--all', '--confirm'])
    expect(result.code).toBe(2)
    expect(stored()).toEqual(['dev', 'qa'])
  })

  it('refuses --all without --confirm, and removes nothing', async () => {
    const result = await nex(['auth', 'delete', '--all'])
    expect(result.code).toBe(2)
    expect(result.stderr).toContain('--confirm')
    expect(stored()).toEqual(['dev', 'qa'])
  })

  it('removes every credential with --all --confirm', async () => {
    const result = await nex(['auth', 'delete', '--all', '--confirm'])
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('Removed all stored credentials.')
    expect((await nex(['auth', 'list'])).stdout).not.toContain('example.invalid')
  })

  it('removes one alias and leaves the other', async () => {
    const result = await nex(['auth', 'delete', 'qa'])
    expect(result.code).toBe(0)
    expect(stored()).toEqual(['dev'])
  })

  it('is a usage error with neither an alias nor --all, and with --confirm alone', async () => {
    expect((await nex(['auth', 'delete'])).code).toBe(2)
    expect((await nex(['auth', 'delete', 'dev', '--confirm'])).code).toBe(2)
    expect(stored()).toEqual(['dev', 'qa'])
  })

  it('fails with exit 1 for an alias that is not stored', async () => {
    const result = await nex(['auth', 'delete', 'nosuch'])
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('No such alias "nosuch"')
    expect(stored()).toEqual(['dev', 'qa'])
  })

  // --json: stdout is one JSON document, with no password in it, and the exit codes are those of the text run.
  it('--json prints the alias that was removed as one document', async () => {
    const result = await nex(['auth', 'delete', 'qa', '--json'])
    expect(result.code).toBe(0)
    expect(JSON.parse(result.stdout)).toEqual({alias: 'qa', all: false})
    expect(result.stdout).not.toContain('not-a-real-password')
    // The file store warns on stderr that it is not encrypted; nothing else belongs there.
    expect(result.stderr.split('\n').filter(line => line.trim() && !line.startsWith('[sn-credstore]'))).toEqual([])
    expect(stored()).toEqual(['dev'])
  })

  it('--json with --all --confirm says that every credential was removed', async () => {
    const result = await nex(['auth', 'delete', '--all', '--confirm', '--json'])
    expect(result.code).toBe(0)
    expect(JSON.parse(result.stdout)).toEqual({all: true})
    expect((await nex(['auth', 'list'])).stdout).not.toContain('example.invalid')
  })

  it('--json keeps the refusals: exit 2 as an error document, and nothing removed', async () => {
    for (const args of [['dev', '--all'], ['dev', '--all', '--confirm'], ['--all'], ['dev', '--confirm'], []]) {
      const result = await nex(['auth', 'delete', ...args, '--json'])
      expect({args, code: result.code}).toEqual({args, code: 2})
      expect(JSON.parse(result.stdout).error.oclif.exit).toBe(2)
      expect(result.stdout).not.toContain('not-a-real-password')
    }

    expect(stored()).toEqual(['dev', 'qa'])
  })

  it('--json fails with exit 1 and an error document for an alias that is not stored', async () => {
    const result = await nex(['auth', 'delete', 'nosuch', '--json'])
    expect(result.code).toBe(1)
    expect(JSON.parse(result.stdout).error).toMatchObject({message: 'No such alias "nosuch".', oclif: {exit: 1}})
    expect(stored()).toEqual(['dev', 'qa'])
  })
})
