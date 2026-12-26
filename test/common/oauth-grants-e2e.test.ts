import {afterEach, beforeEach, describe, expect, it} from '@jest/globals'
import {equal} from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {promisify} from 'node:util'

const execute = promisify(execFile)
const bin = resolve('bin/run.js')
const origin = 'https://oauth-fixture.invalid'
const alias = 'fixture-user'
const machineAlias = 'fixture-machine'
const sdkClientId = '543e5655f77746a28228c6009a599dfb'
const row = {sys_id: '1'.repeat(32), number: 'INC-FIXTURE'}
const query = ['query', '--table', 'incident', '--limit', '1', '--json']
const mockSetCookie = 'JSESSIONID=fabricated-session-cookie; Path=/; Secure; HttpOnly'
const mockCookie = mockSetCookie.split(';', 1)[0]

const secrets = {
  expiredAccess: 'fabricated-expired-access',
  initialRefresh: 'fabricated-initial-refresh',
  userAccess: 'fabricated-user-access',
  rotatedRefresh: 'fabricated-rotated-refresh',
  nextAccess: 'fabricated-next-access',
  nextRefresh: 'fabricated-next-refresh',
  sdkFallbackAccess: 'fabricated-sdk-fallback-access',
  machineAccess: 'fabricated-machine-access',
  machineSecret: 'fabricated-machine-client-secret',
  sessionCookie: mockCookie.slice('JSESSIONID='.length),
  sessionToken: 'fabricated-session-token',
  endpointDetail: 'fabricated-endpoint-detail',
}

const storedUser = {
  type: 'oauth', instanceUrl: origin, token_type: 'Bearer',
  access_token: secrets.expiredAccess, refresh_token: secrets.initialRefresh, expires_at: 1,
}

function vault(credential = storedUser) {
  return {[alias]: {alias, isDefault: true, creds: credential}}
}

async function serveInstance() {
  const requests: string[] = []
  const grants: Record<string, string>[] = []
  let userAccess = ''
  let attached = false
  let rejectRefresh = false
  const server = createServer(async (request, response) => {
    const url = new URL(request.url!, origin)
    requests.push(`${request.method} ${url.pathname}`)
    response.setHeader('Connection', 'close')
    const send = (status: number, result: object) => {
      response.writeHead(status, {'Content-Type': 'application/json'})
      response.end(JSON.stringify(result))
    }
    const authorization = request.headers.authorization
    const hasCookie = request.headers.cookie === mockCookie

    if (request.method === 'POST' && url.pathname === '/oauth_token.do') {
      let body = ''
      for await (const chunk of request) body += chunk
      const grant = Object.fromEntries(new URLSearchParams(body))
      grants.push(grant)
      if (grant.grant_type === 'refresh_token' && grant.client_id === sdkClientId && !grant.client_secret) {
        if (rejectRefresh) return send(400, {error: 'invalid_grant', error_description: secrets.endpointDetail})
        const first = grant.refresh_token === secrets.initialRefresh && !userAccess
        const second = grant.refresh_token === secrets.rotatedRefresh && userAccess === secrets.userAccess
        if (first || second) {
          userAccess = first ? secrets.userAccess : secrets.nextAccess
          return send(200, {access_token: userAccess, token_type: 'Bearer', expires_in: 3600,
            refresh_token: first ? secrets.rotatedRefresh : secrets.nextRefresh})
        }
      }
      if (grant.grant_type === 'client_credentials' && grant.client_id === 'fixture-app' &&
          grant.client_secret === secrets.machineSecret) {
        return send(200, {access_token: secrets.machineAccess, token_type: 'Bearer', expires_in: 3600})
      }
      return send(401, {error: 'unexpected_grant'})
    }

    if (request.method === 'POST' && url.pathname === '/angular.do' &&
        url.searchParams.get('sysparm_type') === 'get_user' && !authorization) {
      if (!hasCookie) attached = false
      response.setHeader('Set-Cookie', mockSetCookie)
      if (hasCookie && attached) response.setHeader('x-usertoken-response', secrets.sessionToken)
      return send(401, {})
    }
    if (request.method === 'GET' && url.pathname === '/api/now/table/sys_scope' &&
        hasCookie && userAccess && authorization === `Bearer ${userAccess}`) {
      attached = true
      return send(200, {result: []})
    }
    if (request.method === 'GET' && url.pathname === '/api/now/table/incident' && url.searchParams.get('sysparm_limit') === '1' &&
        ((attached && hasCookie && !authorization && request.headers['x-usertoken'] === secrets.sessionToken) ||
          (!request.headers.cookie && !request.headers['x-usertoken'] && authorization === `Bearer ${secrets.machineAccess}`))) {
      return send(200, {result: [row]})
    }
    return send(403, {error: 'unexpected_request'})
  })
  await new Promise<void>((listening, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', listening)
  })
  const address = server.address() as {port: number}
  return {
    grants, requests,
    url: new URL(`http://127.0.0.1:${address.port}`),
    rejectRefresh: () => { rejectRefresh = true },
    allowUserToken: (value: string) => { userAccess = value },
    close: () => new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done())),
  }
}

function loopbackPreload(url: URL): string {
  // Preserve the synthetic HTTPS origin for validation and cookie handling. Only
  // the final transport is redirected to the test's loopback HTTP server.
  return `data:text/javascript,${encodeURIComponent(`
    import fs from 'node:fs';
    import {syncBuiltinESMExports} from 'node:module';
    if (['auto', 'systemd-creds'].includes(process.env.SN_CRED_STORE)) {
      // The fixture PATH has no systemd-creds. Hide the host support socket as
      // well so the simulated unavailable backend behaves the same in CI.
      const existsSync = fs.existsSync;
      fs.existsSync = path => path !== '/run/systemd/io.systemd.Credentials' && existsSync(path);
      syncBuiltinESMExports();
    }
    const realFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const url = new URL(input);
      if (url.origin !== ${JSON.stringify(origin)}) throw new Error('Unexpected test HTTP origin');
      return realFetch(new URL(url.pathname + url.search, ${JSON.stringify(url.origin)}), init);
    };
  `)}`
}

const userExchange = [
  'POST /angular.do', 'GET /api/now/table/sys_scope', 'POST /angular.do', 'GET /api/now/table/incident',
]

describe('nex OAuth grants in a headless process', () => {
  let instance: Awaited<ReturnType<typeof serveInstance>> | undefined
  let directory: string
  let store: string

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'nex-oauth-grants-'))
    store = join(directory, 'credentials.json')
    instance = await serveInstance()
    const doctor = await nex(['auth', 'doctor', '--json'])
    equal(doctor.exitCode, 0, doctor.stdout + doctor.stderr)
    expect(JSON.parse(doctor.stdout)).toMatchObject({store: 'file', path: store, source: 'sn-credstore'})
  })

  afterEach(async () => {
    try {
      await instance?.close()
    } finally {
      instance = undefined
      await rm(directory, {force: true, recursive: true})
    }
  })

  async function invoke(nodeArgs: string[], env: NodeJS.ProcessEnv = {}, stdin?: string) {
    const url = instance!.url
    const child = execute(process.execPath, ['--import', loopbackPreload(url), ...nodeArgs], {
      cwd: directory,
      // Supply only test-owned environment values. In particular, there is no
      // desktop, D-Bus, SDK override, or machine credential in a normal run.
      env: {HOME: directory, USERPROFILE: directory, NO_COLOR: '1', XDG_CONFIG_HOME: join(directory, 'config'),
        XDG_RUNTIME_DIR: join(directory, 'runtime'), XDG_STATE_HOME: join(directory, 'state'),
        SN_CRED_STORE: 'file', SN_CRED_STORE_PATH: store, ...env},
      timeout: 15_000,
    })
    child.child.stdin?.end(stdin)
    try {
      return {...await child, exitCode: 0}
    } catch (error) {
      const result = error as {code?: number; stdout?: string; stderr?: string}
      if (typeof result.code !== 'number') throw error
      return {exitCode: result.code, stdout: result.stdout ?? '', stderr: result.stderr ?? ''}
    }
  }

  async function nex(args: string[], env?: NodeJS.ProcessEnv) {
    const result = await invoke([bin, ...args], env)
    for (const secret of Object.values(secrets)) expect(result.stdout + result.stderr).not.toContain(secret)
    return result
  }

  async function seedSdk(creds = storedUser): Promise<NodeJS.ProcessEnv> {
    const env = {
      SN_SDK_CREDENTIALS_DIR: join(directory, 'sdk'),
      SN_SDK_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      SN_SDK_KEY_SOURCE: 'env',
    }
    // Resolve the SDK modules as the CLI sees them, while running with the
    // isolated environment. Seed the on-disk format produced by initial sign-in.
    const sdkRoot = resolve('node_modules/@servicenow/sdk-cli/dist/auth/credential-store')
    const result = await invoke(['--input-type=module', '--eval', `
      import {encrypt} from ${JSON.stringify(pathToFileURL(join(sdkRoot, 'crypto.js')).href)};
      import {writeEncryptedFileAtomic} from ${JSON.stringify(pathToFileURL(join(sdkRoot, 'file-store.js')).href)};
      const key = Buffer.from(process.env.SN_SDK_ENCRYPTION_KEY, 'base64');
      await writeEncryptedFileAtomic(await encrypt(key, ${JSON.stringify(JSON.stringify(vault(creds)))}));
    `], env)
    equal(result.exitCode, 0, result.stdout + result.stderr)
    return env
  }

  function expectQuery(result: Awaited<ReturnType<typeof nex>>) {
    equal(result.exitCode, 0, result.stdout + result.stderr)
    // The page fields (offset, limit, total, more, next) depend on the fixture's total; the records are the point here.
    expect(JSON.parse(result.stdout)).toMatchObject({table: 'incident', count: 1, records: [row]})
  }

  it('requires an explicit instance even when the password is piped to stdin', async () => {
    const result = await invoke([bin, 'auth', 'add', '--alias', alias, '--type', 'basic',
      '--username', 'fixture', '--password-stdin'], {}, 'fabricated-password-stdin\n')
    expect(result.exitCode).not.toBe(0)
    expect(result.stdout).toBe('')
    expect(result.stderr).toMatch(/missing required instance argument/i)
    expect(result.stdout + result.stderr).not.toContain('fabricated-password-stdin')
    expect(instance!.requests).toEqual([])
    await expect(readFile(store)).rejects.toMatchObject({code: 'ENOENT'})
  })

  const argvPassword = 'fabricated-password-argv'
  const instanceFirst = [origin, '--type', 'basic', '--password-stdin']
  it.each([
    ['an extra positional', [...instanceFirst, argvPassword]],
    ['an unknown long flag', [...instanceFirst, `--${argvPassword}`]],
    ['an unknown short flag', [...instanceFirst, `-${argvPassword}`]],
    ['an invalid separate option value', [origin, '--password-stdin', '--type', argvPassword]],
    ['an invalid inline option value', [origin, '--password-stdin', `--type=${argvPassword}`]],
    ['an extra positional after the flag and instance', ['--type', 'basic', '--password-stdin', origin, argvPassword]],
  ])('sanitizes a password-stdin parse error involving %s', async (_description, args) => {
    const result = await nex(['auth', 'add', '--alias', alias, '--username', 'fixture', ...args])

    expect(result.exitCode).not.toBe(0)
    expect(result.stdout).toBe('')
    expect(result.stderr).toContain('Invalid arguments for nex auth add')
    expect(result.stderr).toContain('compromised')
    expect(result.stderr).toContain('rotate')
    expect(result.stderr).not.toContain(argvPassword)
    expect(instance!.requests).toEqual([])
    await expect(readFile(store)).rejects.toMatchObject({code: 'ENOENT'})
  })

  it('rejects empty password stdin when the only positional looks like an instance', async () => {
    const result = await invoke([bin, 'auth', 'add', '--alias', alias, '--type', 'basic',
      '--username', 'fixture', '--password-stdin', argvPassword], {}, '')
    expect(result.exitCode).not.toBe(0)
    expect(result.stdout).toBe('')
    expect(result.stderr).toContain('Username and password are required')
    expect(result.stderr).not.toContain(argvPassword)
    expect(instance!.requests).toEqual([])
    await expect(readFile(store)).rejects.toMatchObject({code: 'ENOENT'})
  })

  it('explains migration for SDK-only aliases in queries and browser commands without falling back', async () => {
    const sdk = await seedSdk({...storedUser, access_token: secrets.sdkFallbackAccess,
      expires_at: Math.floor(Date.now() / 1000) + 3600})
    const sdkFile = join(sdk.SN_SDK_CREDENTIALS_DIR!, 'credentials.enc')
    const source = await readFile(sdkFile)
    const output = join(directory, 'browser-state.json')
    for (const args of [
      query,
      [...query, '--auth', alias],
      ['auth', 'open', '-a', alias, '--cdp', 'http://127.0.0.1:1', '--output', output, '--json'],
      ['auth', 'browser-session', '-a', alias, '--output', output, '--json'],
    ]) {
      const result = await nex(args, sdk)
      expect(result.exitCode).not.toBe(0)
      const {error} = JSON.parse(result.stdout)
      expect(error.code).toBe('NEX_AUTH_ALIAS_NOT_FOUND')
      expect(error.message).toContain('nex auth import --from now-sdk')
      expect(error.message).toContain('--from keyring')
      expect(error.message).toContain('nex auth backend --set file')
      expect(error.message).toContain('SN_CRED_STORE_DISABLE=1')
    }

    expect(instance!.requests).toEqual([])
    await expect(readFile(store)).rejects.toMatchObject({code: 'ENOENT'})
    await expect(readFile(output)).rejects.toMatchObject({code: 'ENOENT'})
    expect(await readFile(sdkFile)).toEqual(source)
  })

  it.each([
    {backend: 'auto', envelope: false, code: 'NEX_AUTH_STORE_UNAVAILABLE'},
    {backend: 'systemd-creds', envelope: false, code: 'NEX_AUTH_ALIAS_NOT_FOUND'},
    {backend: 'systemd-creds', envelope: true, code: 'NEX_AUTH_STORE_UNAVAILABLE'},
  ])('explains migration with unavailable systemd-creds ($backend, envelope=$envelope)', async ({backend, envelope, code}) => {
    const sdk = await seedSdk({...storedUser, access_token: secrets.sdkFallbackAccess,
      expires_at: Math.floor(Date.now() / 1000) + 3600})
    const sdkFile = join(sdk.SN_SDK_CREDENTIALS_DIR!, 'credentials.enc')
    const source = await readFile(sdkFile)
    const storedEnvelope = JSON.stringify({version: 1, ciphertext: 'synthetic-envelope'})
    if (envelope) await writeFile(store, storedEnvelope, {mode: 0o600})
    const result = await nex([...query, '--auth', alias], {...sdk, PATH: directory, SN_CRED_STORE: backend})
    expect(result.exitCode).toBe(3) // no usable credential
    const {error} = JSON.parse(result.stdout)
    expect(error.code).toBe(code)
    expect(error.message).toContain('Nex now uses the bundled store by default')
    expect(error.message).toContain('nex auth backend --set file')
    expect(error.message).toContain('unencrypted owner-only file')
    expect(error.message).toContain('SN_CRED_STORE_DISABLE=1')
    if (code === 'NEX_AUTH_STORE_UNAVAILABLE') expect(error.message).not.toContain('nex auth import')
    expect(instance!.requests).toEqual([])
    expect(await readFile(sdkFile)).toEqual(source)
    if (envelope) expect(await readFile(store, 'utf8')).toBe(storedEnvelope)
    else await expect(readFile(store)).rejects.toMatchObject({code: 'ENOENT'})
  })

  it('imports a signed-in SDK user, rotates its grant, and reuses it in separate CLI processes', async () => {
    const sdk = await seedSdk()
    const sdkFile = join(sdk.SN_SDK_CREDENTIALS_DIR!, 'credentials.enc')
    const source = await readFile(sdkFile)
    const imported = await nex(['auth', 'import', '--from', 'now-sdk'], sdk)
    equal(imported.exitCode, 0, imported.stdout + imported.stderr)
    expect(imported.stdout).toContain('Imported 1 credential')

    expectQuery(await nex([...query, '--auth', alias]))
    const rotated = JSON.parse(await readFile(store, 'utf8'))
    expect(rotated[alias]).toMatchObject({alias, isDefault: true, creds: {
      instanceUrl: origin, access_token: secrets.userAccess, refresh_token: secrets.rotatedRefresh,
    }})
    expect(rotated[alias].creds.expires_at).toBeGreaterThan(Date.now() / 1000)

    expectQuery(await nex(query))
    expect(instance!.grants).toEqual([{
      grant_type: 'refresh_token', client_id: sdkClientId, refresh_token: secrets.initialRefresh,
    }])

    // Simulate expiry without sleeping, then verify that the latest process
    // presents the rotated refresh token instead of the imported original.
    rotated[alias].creds.expires_at = 1
    await writeFile(store, JSON.stringify(rotated), {mode: 0o600})
    expectQuery(await nex([...query, '--auth', alias]))
    expect(instance!.grants.slice(1)).toEqual([{
      grant_type: 'refresh_token', client_id: sdkClientId, refresh_token: secrets.rotatedRefresh,
    }])
    expect(instance!.requests).toEqual([
      'POST /oauth_token.do', ...userExchange, ...userExchange, 'POST /oauth_token.do', ...userExchange,
    ])
    expect(JSON.parse(await readFile(store, 'utf8'))[alias].creds).toMatchObject({
      access_token: secrets.nextAccess, refresh_token: secrets.nextRefresh,
    })
    expect(await readFile(sdkFile)).toEqual(source)
  })

  it('reports a rejected user refresh safely and leaves both stores intact', async () => {
    const sdk = await seedSdk({...storedUser, access_token: secrets.sdkFallbackAccess,
      expires_at: Math.floor(Date.now() / 1000) + 3600})
    // The SDK alias is usable if explicitly selected. The native failure must
    // never try it, even when both stores contain the same alias.
    instance!.allowUserToken(secrets.sdkFallbackAccess)
    expectQuery(await nex([...query, '--auth', alias], {...sdk, SN_CRED_STORE_DISABLE: '1'}))
    const sdkFile = join(sdk.SN_SDK_CREDENTIALS_DIR!, 'credentials.enc')
    const source = await readFile(sdkFile)
    const original = JSON.stringify(vault())
    await writeFile(store, original, {mode: 0o600})
    instance!.rejectRefresh()
    const result = await nex([...query, '--auth', alias], sdk)
    // 3: no usable credential, the same in text and --json mode (src/common/exit-codes.ts).
    expect(result.exitCode).toBe(3)
    expect(instance!.requests).toEqual([...userExchange, 'POST /oauth_token.do'])
    expect(JSON.parse(result.stdout)).toMatchObject({error: {
      code: 'NEX_AUTH_REAUTH_REQUIRED', message: expect.stringContaining('nex auth add'),
    }})
    expect(instance!.grants).toEqual([{
      grant_type: 'refresh_token', client_id: sdkClientId, refresh_token: secrets.initialRefresh,
    }])
    expect(await readFile(store, 'utf8')).toBe(original)
    expect(await readFile(sdkFile)).toEqual(source)
  })

  it('queries with an explicitly selected environment client without a user session or a vault', async () => {
    const secretFile = join(directory, 'client-secret')
    await writeFile(secretFile, `${secrets.machineSecret}\n`, {mode: 0o600})
    const env = {
      SN_CRED_STORE_CLIENT_ALIAS: machineAlias,
      SN_CRED_STORE_CLIENT_ID: 'fixture-app',
      SN_CRED_STORE_CLIENT_SECRET_FILE: secretFile,
      SN_CRED_STORE_INSTANCE_URL: origin,
    }
    const noAlias = await nex(query, env)
    expect(noAlias.exitCode).toBe(3)
    expect(instance!.requests).toEqual([])

    expectQuery(await nex([...query, '--auth', machineAlias], env))
    expect(instance!.requests).toEqual(['POST /oauth_token.do', 'GET /api/now/table/incident'])
    expect(instance!.grants).toEqual([{
      grant_type: 'client_credentials', client_id: 'fixture-app', client_secret: secrets.machineSecret,
    }])
    await expect(readFile(store)).rejects.toMatchObject({code: 'ENOENT'})
  })
})
