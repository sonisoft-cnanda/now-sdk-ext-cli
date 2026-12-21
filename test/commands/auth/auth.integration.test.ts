import { expect, describe, it, beforeEach, afterEach, beforeAll, afterAll } from '@jest/globals'
import { runCommand } from '@oclif/test'
import { loadConfig } from '@sonisoft/sn-credstore'
import { execFile } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

// Exercise the actual file backend using only fabricated aliases in a run-owned vault.
const execute = promisify(execFile)

// Seconds, the SDK's unit — and deliberately far in the future.
//
// The first version of this fixture expired a few hours out, which happened to
// land inside the vault's 15-minute refresh window while these tests were being
// written. Every vault read then took the refresh lease expecting a write to
// follow, and the reads that bail early left it held until the 30s timer fired —
// so one test took 30 seconds, and only when run at the wrong time of day.
const OAUTH_EXPIRES_AT = 2_000_000_000 // 2033-05-18

let dir: string
let blobPath: string
let savedEnv: Record<string, string | undefined>

async function runNex(args: string[], env: NodeJS.ProcessEnv = {}) {
  const {stdout} = await execute(process.execPath, [resolve('bin/run.js'), ...args], {
    env: {
      HOME: dir,
      PATH: process.env.PATH,
      SN_CRED_STORE: 'file',
      SN_CRED_STORE_PATH: blobPath,
      XDG_CONFIG_HOME: join(dir, 'config'),
      XDG_STATE_HOME: join(dir, 'state'),
      ...env,
    },
    timeout: 30_000,
  })
  return stdout
}

function seedStore(): void {
  writeFileSync(
    blobPath,
    JSON.stringify({
      dev206299: {
        alias: 'dev206299',
        creds: {
          access_token: 'not-a-real-access-token',
          expires_at: OAUTH_EXPIRES_AT,
          instanceUrl: 'https://dev206299.service-now.com',
          refresh_token: 'not-a-real-refresh-token',
          type: 'oauth',
        },
        isDefault: true,
      },
      sandbox: {
        alias: 'sandbox',
        creds: {
          instanceUrl: 'https://sandbox.service-now.com',
          password: 'not-a-real-password',
          type: 'basic',
          username: 'svc',
        },
        isDefault: false,
      },
    }),
    { mode: 0o600 },
  )
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nex-auth-test-'))
  blobPath = join(dir, 'credentials.json')

  // Force oclif to finish command discovery before any assertion depends on it.
  //
  // oclif.manifest.json is gitignored and only generated at publish time, so in a
  // dev tree oclif globs dist/commands instead. The first runCommand in a process
  // races that discovery and returns empty stdout — no error, just nothing — so
  // whichever test happens to run first fails on an empty string while the other
  // fourteen pass. Published installs ship the manifest and take the fast path.
  await runCommand(['--version'])
})

afterAll(() => {
  rmSync(dir, { force: true, recursive: true })
})

beforeEach(async () => {
  savedEnv = {
    SN_CRED_STORE: process.env.SN_CRED_STORE,
    SN_CRED_STORE_PATH: process.env.SN_CRED_STORE_PATH,
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
  }
  process.env.SN_CRED_STORE = 'file'
  process.env.SN_CRED_STORE_PATH = blobPath
  process.env.XDG_CONFIG_HOME = join(dir, 'config')
  seedStore()

  // Prove the sandbox took effect before any test is allowed to mutate.
  //
  // This is not paranoia. An earlier version of this file mocked the store
  // instead, the mock silently did not apply to the dynamic import, and
  // `auth delete --all` ran against the developer's REAL credential store and
  // wiped it. The redirection is the safety mechanism, so it gets verified
  // rather than assumed — and verified by asking the command itself, not by
  // re-reading the env var we just set.
  // Ask sn-credstore's own resolver, not a command. runCommand executes in this
  // process, so loadConfig() here reads exactly the environment the commands will
  // read — but it does not depend on oclif having finished command discovery.
  //
  // The first version probed via `runCommand(['auth', 'list', '--json'])` and
  // failed on the first test of the run with "command auth:list not found":
  // oclif.manifest.json is gitignored and only generated at publish time, so in
  // a dev tree oclif globs dist/commands instead, and the first call in a process
  // races that. Published installs have the manifest and take the fast path.
  const resolved = loadConfig().blobPath
  if (resolved !== blobPath) {
    throw new Error(
      `Refusing to run: the credential store resolved to ${resolved}, ` +
        `not the test sandbox at ${blobPath}. These tests mutate the store.`,
    )
  }
})

afterEach(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

describe('auth commands', () => {
  describe('auth list', () => {
    it('lists stored aliases and marks the default', async () => {
      const { stdout } = await runCommand(['auth', 'list'])

      expect(stdout).toContain('dev206299')
      expect(stdout).toContain('sandbox')
      expect(stdout).toContain('* dev206299')
    })

    it('identifies the SDK connection source and the bundled alias list in SDK mode', async () => {
      const stdout = await runNex(['auth', 'list'], {SN_CRED_STORE_DISABLE: '1'})
      expect(stdout).toContain('Credential source: ServiceNow SDK (SN_CRED_STORE_DISABLE is set).')
      expect(stdout).toContain('Aliases in the bundled store:')
      expect(stdout).toContain('* dev206299')
      expect(stdout).not.toContain('not-a-real')
    })

    it('never prints a secret', async () => {
      const { stdout } = await runCommand(['auth', 'list'])

      expect(stdout).not.toContain('not-a-real-password')
      expect(stdout).not.toContain('not-a-real-access-token')
      expect(stdout).not.toContain('not-a-real-refresh-token')
    })

    it('renders oauth expiry as a date, not a raw epoch', async () => {
      // expires_at is UNIX SECONDS. Treating it as milliseconds renders 1970 and
      // reports every live token as expired.
      const { stdout } = await runCommand(['auth', 'list'])

      expect(stdout).toContain('2033-')
      expect(stdout).not.toContain(String(OAUTH_EXPIRES_AT))
    })

    it('reports an empty store without pretending it is an error', async () => {
      writeFileSync(blobPath, '{}', { mode: 0o600 })
      const { error, stdout } = await runCommand(['auth', 'list'])

      expect(error).toBeUndefined()
      expect(stdout).toContain('No credentials stored')
    })

    it('returns structured data for --json, with no secrets in it', async () => {
      const { result } = await runCommand(['auth', 'list', '--json'])
      const summary = result as { aliases: unknown[]; store: string }

      expect(summary.store).toBe('file')
      expect(summary.aliases).toHaveLength(2)
      // --json output is exactly what gets piped into a log file.
      expect(JSON.stringify(summary)).not.toContain('not-a-real')
    })
  })

  describe('auth use', () => {
    it('sets the default alias', async () => {
      await runCommand(['auth', 'use', 'sandbox'])
      const { result } = await runCommand(['auth', 'list', '--json'])

      const { aliases } = result as { aliases: Array<{ alias: string; isDefault: boolean }> }
      expect(aliases.find((a) => a.alias === 'sandbox')?.isDefault).toBe(true)
      // Exactly one default — two would make the SDK's choice arbitrary.
      expect(aliases.filter((a) => a.isDefault)).toHaveLength(1)
    })

    it('fails when the alias does not exist', async () => {
      const { error } = await runCommand(['auth', 'use', 'nope'])

      expect(error?.message).toContain('nope')
    })
  })

  describe('auth delete', () => {
    it('removes one alias and leaves the rest', async () => {
      await runCommand(['auth', 'delete', 'sandbox'])
      const { result } = await runCommand(['auth', 'list', '--json'])

      const { aliases } = result as { aliases: Array<{ alias: string }> }
      expect(aliases.map((a) => a.alias)).toEqual(['dev206299'])
    })

    it('promotes a survivor when the default is deleted', async () => {
      // Otherwise the SDK is left with a store in which nothing is default, and
      // every command without --auth fails.
      await runCommand(['auth', 'delete', 'dev206299'])
      const { result } = await runCommand(['auth', 'list', '--json'])

      const { aliases } = result as { aliases: Array<{ alias: string; isDefault: boolean }> }
      expect(aliases).toHaveLength(1)
      expect(aliases[0].isDefault).toBe(true)
    })

    it('requires an alias rather than silently removing everything', async () => {
      const { error } = await runCommand(['auth', 'delete'])
      expect(error?.message).toContain('Name the alias to remove')

      const { result } = await runCommand(['auth', 'list', '--json'])
      expect((result as { aliases: unknown[] }).aliases).toHaveLength(2)
    })

    it('removes everything with --all --confirm', async () => {
      await runCommand(['auth', 'delete', '--all', '--confirm'])
      const { result } = await runCommand(['auth', 'list', '--json'])

      expect((result as { aliases: unknown[] }).aliases).toHaveLength(0)
    })

    it('removes nothing with --all alone, or with --all and an alias', async () => {
      const unconfirmed = await runCommand(['auth', 'delete', '--all'])
      expect(unconfirmed.error?.message).toContain('--confirm')
      const both = await runCommand(['auth', 'delete', 'sandbox', '--all', '--confirm'])
      expect(both.error?.message).toContain('Both an alias')

      const { result } = await runCommand(['auth', 'list', '--json'])
      expect((result as { aliases: unknown[] }).aliases).toHaveLength(2)
    })

    it('fails on an unknown alias instead of reporting success', async () => {
      const { error } = await runCommand(['auth', 'delete', 'nope'])

      expect(error?.message).toContain('nope')
    })
  })

  describe('auth doctor', () => {
    it('reports the bundled source and vault when no opt-out is set', async () => {
      const report = JSON.parse(await runNex(['auth', 'doctor', '--json']))
      expect(report).toMatchObject({nativeSupported: true, path: blobPath, source: 'sn-credstore'})
      expect(report).not.toHaveProperty('shimActive')
    })

    it('reports the SDK source when SN_CRED_STORE_DISABLE is set', async () => {
      const report = JSON.parse(await runNex(['auth', 'doctor', '--json', '--cred-store'], {
        SN_CRED_STORE_DISABLE: '1',
      }))
      expect(report).toMatchObject({nativeSupported: true, path: blobPath, source: 'sdk'})
      expect(report).not.toHaveProperty('shimActive')
    })

    it('still reports when the store cannot be read', async () => {
      // The whole point of doctor: it has to run in exactly the situation that
      // breaks everything else.
      chmodSync(blobPath, 0o000)
      try {
        const { error, result } = await runCommand(['auth', 'doctor', '--json'])

        expect(error).toBeUndefined()
        expect(result).toHaveProperty('readError')
        // Backend probing must still happen — that is the diagnostic.
        expect((result as { backends: unknown[] }).backends.length).toBeGreaterThan(0)
      } finally {
        chmodSync(blobPath, 0o600)
      }
    })
  })
})
