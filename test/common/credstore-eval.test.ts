/**
 * NEX-110 tooling eval: exercise the published nex binary against an
 * isolated @sonisoft/sn-credstore file backend.
 *
 * Every fixture value is fabricated. Each test owns its store path, which is
 * passed explicitly so this suite can never read or mutate a developer's real
 * credential store.
 */

import {afterEach, beforeAll, describe, expect, it} from '@jest/globals'
import {execFile} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {pathToFileURL} from 'node:url'
import {promisify} from 'node:util'

const execFileAsync = promisify(execFile)
const REPO = process.cwd()
const RUN = path.join(REPO, 'bin', 'run.js')
const SECRET = 'fabricated-password-never-print'

interface NexResult {
  exitCode: number
  stderr: string
  stdout: string
}

function cleanChildEnv(overrides: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env = {...process.env}
  // Scrub credential settings and startup hooks before adding run-owned overrides.
  delete env.NODE_ENV
  delete env.NODE_OPTIONS
  delete env.DBUS_SESSION_BUS_ADDRESS
  for (const key of Object.keys(env)) {
    if (/^(?:JEST_|SN_CRED_STORE|SN_SDK_|SDK_OAUTH_|NOW_SDK_KEYCHAIN_PATCHED)/.test(key)) delete env[key]
  }

  return {...env, ...overrides}
}

async function nex(args: string[], env: NodeJS.ProcessEnv, stdin?: string): Promise<NexResult> {
  try {
    const child = execFileAsync(process.execPath, [RUN, ...args], {
      env: cleanChildEnv(env),
      timeout: 60_000,
    })
    if (stdin !== undefined) child.child.stdin?.end(stdin)
    return {...await child, exitCode: 0}
  } catch (error) {
    const result = error as {code?: number; stderr?: string; stdout?: string}
    return {
      exitCode: result.code ?? 1,
      stderr: result.stderr ?? '',
      stdout: result.stdout ?? '',
    }
  }
}

function writeFixture(storePath: string): void {
  fs.writeFileSync(storePath, JSON.stringify({
    'eval-alias': {
      alias: 'eval-alias',
      creds: {
        instanceUrl: 'https://example.invalid',
        password: SECRET,
        type: 'basic',
        username: 'fabricated-user',
      },
      isDefault: true,
    },
  }), {mode: 0o600})
}

describe('credential-store tooling eval', () => {
  let runDir: string
  let storePath: string

  beforeAll(() => {
    expect(process.version).toMatch(/^v2[6-9]\./)
  })

  afterEach(() => {
    if (runDir) fs.rmSync(runDir, {force: true, recursive: true})
  })

  function isolatedEnv(): NodeJS.ProcessEnv {
    runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-credstore-eval-'))
    storePath = path.join(runDir, 'credentials.json')
    return {
      HOME: runDir,
      SN_CRED_STORE: 'file',
      SN_CRED_STORE_ALLOW_PLAINTEXT: '1',
      SN_CRED_STORE_PATH: storePath,
      // The SDK's own store is run-owned and
      // keyed from the environment, so it still never touches the OS keyring.
      SN_SDK_CREDENTIALS_DIR: path.join(runDir, 'now-sdk'),
      SN_SDK_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      SN_SDK_KEY_SOURCE: 'env',
      XDG_CONFIG_HOME: path.join(runDir, 'config'),
      XDG_STATE_HOME: path.join(runDir, 'state'),
    }
  }

  it('selects the bundled file store by default without claiming the SDK is patched', async () => {
    const env = isolatedEnv()
    writeFixture(storePath)

    const result = await nex(['auth', 'doctor', '--json'], {...env, NOW_SDK_KEYCHAIN_PATCHED: '1'})

    expect(result.exitCode).toBe(0)
    const report = JSON.parse(result.stdout) as {nativeSupported: boolean; path: string; source: string; store: string}
    expect(report.source).toBe('sn-credstore')
    expect(report.nativeSupported).toBe(true)
    expect(report).not.toHaveProperty('shimActive')
    expect(report.store).toBe('file')
    expect(report.path).toBe(storePath)
    expect(result.stdout + result.stderr).not.toContain(SECRET)
  })

  it('discovers a fabricated alias through the real nex binary without exposing its secret', async () => {
    const env = isolatedEnv()
    writeFixture(storePath)

    const result = await nex(['auth', 'list', '--json', '--cred-store'], env)

    expect(result.exitCode).toBe(0)
    const report = JSON.parse(result.stdout) as {aliases: Array<{alias: string}>; path: string}
    expect(report.aliases.map(({alias}) => alias)).toEqual(['eval-alias'])
    expect(report.path).toBe(storePath)
    expect(result.stdout + result.stderr).not.toContain(SECRET)
  })

  it.each([['list'], ['use', 'eval-alias'], ['delete', 'eval-alias']])(
    'auth %s says how to choose a backend when the default one cannot read the store', async (...command) => {
      const env = isolatedEnv()
      writeFixture(storePath)

      const result = await nex(['auth', ...command], {...env, SN_CRED_STORE: 'systemd-creds'})

      expect(result.exitCode).not.toBe(0)
      expect(result.stderr.replaceAll(/\s+/g, ' ')).toContain('nex auth backend --set file')
      expect(result.stdout + result.stderr).not.toContain(SECRET)
    })

  it('does not suggest another backend for a corrupt store', async () => {
    const env = isolatedEnv()
    fs.writeFileSync(storePath, '{not valid json', {mode: 0o600})

    const result = await nex(['auth', 'list'], env)

    expect(result.exitCode).not.toBe(0)
    expect(result.stderr).toContain('Preserve the store')
    expect(result.stderr).not.toContain('--set file')
  })

  // A global install starts through a symlink outside the package. No D-Bus: this never reaches a real keyring.
  const onLinux = process.platform === 'linux' ? it : it.skip
  onLinux('auth import finds the bundled keyring module when started through a symlink', async () => {
    const env = isolatedEnv()
    const launcher = path.join(runDir, 'nex')
    fs.symlinkSync(RUN, launcher)

    const child = await execFileAsync(process.execPath, [launcher, 'auth', 'import', '--from', 'keyring', '--dry-run'], {
      cwd: runDir,
      env: cleanChildEnv({...env, DBUS_SESSION_BUS_ADDRESS: 'unix:path=/nonexistent'}),
      timeout: 60_000,
    }).catch((error: unknown) => error as {stderr: string; stdout: string})

    expect(child.stdout + child.stderr).toMatch(/keyring/i)
    expect(child.stdout + child.stderr).not.toContain('could not load @napi-rs/keyring')
  })

  it('fails closed with remediation when the isolated store is corrupt', async () => {
    const env = isolatedEnv()
    fs.writeFileSync(storePath, '{not valid json', {mode: 0o600})

    const result = await nex(['health', 'check', '--auth', 'eval-alias', '--cred-store'], env)

    expect(result.exitCode).not.toBe(0)
    // Core forwards sn-credstore's own remediation for a store failure
    // (NEX_AUTH_STORE_UNAVAILABLE) instead of a generic "retry".
    expect(result.stderr).toContain('Preserve the store')
    expect(result.stderr).toContain('sn-credstore doctor')
    expect(result.stderr).not.toContain('Credential lookup or renewal failed')
    expect(result.stderr).toContain('nex auth doctor')
    expect(result.stderr).not.toContain('Reauthenticate')
    expect(fs.readFileSync(storePath, 'utf8')).toBe('{not valid json')
    expect(fs.readdirSync(runDir).some((name) => name.startsWith('credentials.json.corrupt.'))).toBe(true)
    expect(result.stdout + result.stderr).not.toContain(SECRET)
  })

  it('gives a --json caller the store failure code, not only its message', async () => {
    const env = isolatedEnv()
    // Malformed, and holding the fabricated secret, so a failure that echoed the
    // file would show up below.
    const malformed = `{"eval-alias": {"creds": {"password": "${SECRET}"} not valid json`
    fs.writeFileSync(storePath, malformed, {mode: 0o600})

    const result = await nex(['health', 'check', '--auth', 'eval-alias', '--cred-store', '--json'], env)

    expect(result.exitCode).not.toBe(0)
    const report = JSON.parse(result.stdout) as {error: {code?: string}}
    expect(report.error.code).toBe('NEX_AUTH_STORE_UNAVAILABLE')
    // The code came from reading this fixture: the store quarantined a copy of it.
    expect(fs.readdirSync(runDir).some((name) => name.startsWith('credentials.json.corrupt.'))).toBe(true)
    expect(fs.readFileSync(storePath, 'utf8')).toBe(malformed)
    expect(result.stdout + result.stderr).not.toContain(SECRET)
  })

  const emptyHealthCheck = [
    'health', 'check', '--json', '--no-include-version', '--no-include-cluster',
    '--no-include-stuck-jobs', '--no-include-semaphores', '--no-include-operational-counts',
  ]

  function mockFetch(script: string): string {
    const preload = path.join(runDir, 'fetch.mjs')
    fs.writeFileSync(preload, script)
    return `--import=${pathToFileURL(preload).href}`
  }

  it('pins the native default for the command and its credential provider', async () => {
    const env = isolatedEnv()
    writeFixture(storePath)
    const fixture = JSON.parse(fs.readFileSync(storePath, 'utf8'))
    fixture.second = {
      alias: 'second', isDefault: false,
      creds: {...fixture['eval-alias'].creds, instanceUrl: 'https://second.invalid'},
    }
    fs.writeFileSync(storePath, JSON.stringify(fixture), {mode: 0o600})

    const {stdout, stderr} = await execFileAsync(process.execPath, ['--input-type=module', '--eval', `
      import './bin/credstore-boot.js';
      import {AuthenticatedCommand} from './dist/common/authenticated-command.js';
      import {setDefaultAlias} from '@sonisoft/sn-credstore';
      class Fixture extends AuthenticatedCommand {
        async run() {
          await setDefaultAlias('second');
          const renewed = await this.instance.credentialProvider();
          return {alias: this.instance.getAlias(), renewedOrigin: renewed.instanceUrl};
        }
      }
      process.stdout.write(JSON.stringify(await Fixture.run([], process.cwd())));
    `], {env: cleanChildEnv(env), timeout: 30_000})
    expect(JSON.parse(stdout)).toEqual({alias: 'eval-alias', renewedOrigin: 'https://example.invalid'})
    expect(stdout + stderr).not.toContain(SECRET)
  })

  it('uses the same native default for scope autocomplete', async () => {
    const env = isolatedEnv()
    writeFixture(storePath)
    const {stdout, stderr} = await execFileAsync(process.execPath, ['--input-type=module', '--eval', `
      import './bin/credstore-boot.js';
      import {queryScopes} from './dist/common/scope-autocomplete.js';
      globalThis.fetch = async (url, {headers}) => {
        if (!String(url).startsWith('https://example.invalid/api/now/table/sys_app?') ||
            headers.Authorization !== 'Basic ' + Buffer.from('fabricated-user:' + ${JSON.stringify(SECRET)}).toString('base64')) {
          return new Response(null, {status: 401});
        }
        return Response.json({result: [{scope: 'x_fixture'}]});
      };
      process.stdout.write(JSON.stringify(await queryScopes(undefined, 'x_fixture')));
    `], {env: cleanChildEnv(env), timeout: 30_000})
    expect(JSON.parse(stdout)).toEqual(['x_fixture'])
    expect(stdout + stderr).not.toContain(SECRET)
  })

  it.each(['before', 'after'] as const)('accepts a piped password with the instance %s the flags', async (position) => {
    const env = isolatedEnv()
    env.NODE_OPTIONS = mockFetch(`
      globalThis.fetch = async (url, {body}) => {
        if (String(url) === 'https://example.invalid/angular.do?sysparm_type=view_form.login' &&
            body.get('user_name') === 'fixture-user' && body.get('user_password') === ${JSON.stringify(SECRET)}) {
          return Response.json({status: 'success'}, {headers: {'Set-Cookie': 'JSESSIONID=fixture-cookie'}});
        }
        if (String(url) === 'https://example.invalid/angular.do?sysparm_type=get_user') {
          return new Response(null, {headers: {'X-Is-Logged-In': 'true'}});
        }
        return new Response(null, {status: 403});
      };
    `)
    const instanceUrl = 'https://example.invalid'
    const flags = ['--type', 'basic', '--alias', 'fixture', '--username', 'fixture-user', '--password-stdin']
    const args = position === 'before' ? [instanceUrl, ...flags] : [...flags, instanceUrl]
    const result = await nex(['auth', 'add', ...args], env, `${SECRET}\n`)
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Saved "fixture"')
    expect(result.stdout + result.stderr).not.toMatch(/fabricated-password-never-print|fixture-cookie/)
    expect(JSON.parse(fs.readFileSync(storePath, 'utf8'))).toMatchObject({
      fixture: {isDefault: true, creds: {password: SECRET, username: 'fixture-user', type: 'basic'}},
    })
  })

  it('rejects a password on argv without echoing it or creating a vault', async () => {
    const result = await nex(['auth', 'add', 'dev12345', '--password', SECRET], isolatedEnv())
    expect(result.exitCode).not.toBe(0)
    expect(result.stderr).toContain('rotate')
    expect(result.stdout + result.stderr).not.toContain(SECRET)
    expect(fs.existsSync(storePath)).toBe(false)
  })

  it('previews and imports an isolated SDK store without changing the source', async () => {
    const env = isolatedEnv()
    const caller = await execFileAsync(process.execPath, ['--input-type=module', '--eval', `
      import {encrypt} from '@servicenow/sdk-cli/dist/auth/credential-store/crypto.js';
      import {writeEncryptedFileAtomic} from '@servicenow/sdk-cli/dist/auth/credential-store/file-store.js';
      const key = Buffer.from(process.env.SN_SDK_ENCRYPTION_KEY, 'base64');
      const fixture = JSON.stringify({'import-fixture': {alias: 'import-fixture', isDefault: true, creds: {
        type: 'basic', instanceUrl: 'https://example.invalid', username: 'fixture-user',
        password: ${JSON.stringify(SECRET)}
      }}});
      await writeEncryptedFileAtomic(await encrypt(key, fixture));
    `], {env: cleanChildEnv(env), timeout: 30_000})
    expect(caller.stderr).toBe('')
    const sourcePath = path.join(env.SN_SDK_CREDENTIALS_DIR!, 'credentials.enc')
    const source = fs.readFileSync(sourcePath)
    const preview = await nex(['auth', 'import', '--from', 'now-sdk', '--dry-run'], env)
    expect(preview.exitCode).toBe(0)
    expect(preview.stdout).toContain('Dry run')
    expect(preview.stdout).toContain('import-fixture')
    expect(fs.existsSync(storePath)).toBe(false)

    const imported = await nex(['auth', 'import', '--from', 'now-sdk'], env)
    expect(imported.exitCode).toBe(0)
    expect(imported.stdout).toContain('Imported 1 credential')
    expect(fs.readFileSync(sourcePath)).toEqual(source)
    expect(preview.stdout + preview.stderr + imported.stdout + imported.stderr).not.toContain(SECRET)
  })

  it('uses an environment client only for its explicit alias and keeps secrets out of the vault and output', async () => {
    const env = isolatedEnv()
    const secretPath = path.join(runDir, 'client-secret')
    fs.writeFileSync(secretPath, SECRET + '\n', {mode: 0o600})
    Object.assign(env, {
      SN_CRED_STORE_CLIENT_ALIAS: 'fixture-machine',
      SN_CRED_STORE_CLIENT_ID: 'fixture-app',
      SN_CRED_STORE_CLIENT_SECRET_FILE: secretPath,
      SN_CRED_STORE_INSTANCE_URL: 'https://example.invalid',
      NODE_OPTIONS: mockFetch(`
        globalThis.fetch = async (url, {body}) => {
          const form = new URLSearchParams(body);
          if (String(url) === 'https://example.invalid/oauth_token.do' && form.get('grant_type') === 'client_credentials' &&
              form.get('client_id') === 'fixture-app' && form.get('client_secret') === ${JSON.stringify(SECRET)}) {
            return Response.json({access_token: 'synthetic-client-access', token_type: 'Bearer', expires_in: 3600});
          }
          return new Response(null, {status: 401});
        };
      `),
    })
    const omitted = await nex(emptyHealthCheck, env)
    expect(omitted.exitCode).not.toBe(0)
    expect(omitted.stdout).toContain('No default credential')
    const list = await nex(['auth', 'list', '--json'], env)
    expect(list.exitCode).toBe(0)
    expect(JSON.parse(list.stdout)).toMatchObject({
      aliases: [],
      clientAlias: {alias: 'fixture-machine', instanceUrl: 'https://example.invalid', isDefault: false},
    })
    const explicit = await nex([...emptyHealthCheck, '--auth', 'fixture-machine'], env)
    expect(explicit.exitCode).toBe(0)
    expect(list.stdout + list.stderr + explicit.stdout + explicit.stderr).not.toMatch(/fabricated-password-never-print|synthetic-client-access/)
    expect(fs.existsSync(storePath)).toBe(false)
  })

  it('reports the configured backend', async () => {
    const result = await nex(['auth', 'backend'], isolatedEnv())
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Active backend')
    expect(result.stdout).toContain(storePath)
  })

  it('persists an explicit file preference from the CLI', async () => {
    const env = isolatedEnv()
    delete env.SN_CRED_STORE
    delete env.SN_CRED_STORE_PATH
    const result = await nex(['auth', 'backend', '--set', 'file'], env)
    expect(result.exitCode).toBe(0)
    const report = await nex(['auth', 'doctor', '--json'], env)
    expect(report.exitCode).toBe(0)
    expect(JSON.parse(report.stdout)).toMatchObject({
      store: 'file',
      path: path.join(env.XDG_STATE_HOME!, 'sn-credstore', 'credentials.json'),
    })
  })

  it('honours the hard-disable switch ahead of the enable switch', async () => {
    const env = {...isolatedEnv(), SN_CRED_STORE_DISABLE: '1', SN_CRED_STORE_ENABLE: '1'}
    writeFixture(storePath)

    const result = await nex(['auth', 'doctor', '--json', '--cred-store'], env)

    expect(result.exitCode).toBe(0)
    const report = JSON.parse(result.stdout) as {source: string}
    expect(report.source).toBe('sdk')
    const lookup = await nex([...emptyHealthCheck, '--auth', 'eval-alias'], env)
    expect(lookup.exitCode).not.toBe(0)
    expect(lookup.stdout).toContain('NEX_AUTH_ALIAS_NOT_FOUND')
    expect(result.stdout + result.stderr).not.toContain(SECRET)
  })
})
