import {describe, expect, it} from '@jest/globals'
import {execFile} from 'node:child_process'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {promisify} from 'node:util'

import {syntheticFetchPreload, syntheticOAuthStore} from '../test_utils/synthetic-auth-preload.js'

describe('browser session command', () => {
  it('returns metadata JSON and writes cookie-only state without SDK stdout or secrets', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'nex-browser-e2e-'))
    const root = resolve(process.cwd())
    const statePath = join(directory, 'state.json')
    const preload = join(directory, 'fixture.mjs')
    try {
      await writeFile(preload, syntheticFetchPreload())
      const vault = join(directory, 'credentials.json')
      await writeFile(vault, syntheticOAuthStore('fixture'), {mode: 0o600})
      const env = {...process.env, HOME: directory, SN_CRED_STORE: 'file', SN_CRED_STORE_PATH: vault,
        SN_CRED_STORE_DISABLE: '', SN_CRED_STORE_CLIENT_ALIAS: '', XDG_CONFIG_HOME: join(directory, 'config')}
      delete env.NODE_ENV
      for (const key of Object.keys(env)) if (key.startsWith('JEST_')) delete env[key]
      const {stderr, stdout} = await promisify(execFile)(process.execPath,
        ['--import', preload, join(root, 'bin/run.js'), 'auth', 'browser-session', '-a', 'fixture',
          '--cred-store', '--output', statePath, '--json'],
        {env, timeout: 30_000})
      const metadata: unknown = JSON.parse(stdout)
      expect(JSON.stringify(metadata)).toContain(statePath)
      expect(stdout + stderr).not.toMatch(/synthetic-(access|refresh|cookie)/)
      expect(stdout).not.toContain('[now-sdk]')
      const state = JSON.parse(await readFile(statePath, 'utf8')) as {cookies: Array<{expires: number; httpOnly: boolean}>; origins: unknown[]}
      expect(state.cookies).toHaveLength(1)
      expect(state.cookies[0].expires).toBeGreaterThan(Date.now() / 1000)
      expect(state.cookies[0].httpOnly).toBe(true)
      expect(state.origins).toEqual([])
    } finally {
      await rm(directory, {recursive: true, force: true})
    }
  }, 40_000)
})
