import {afterAll, beforeAll, describe, expect, it} from '@jest/globals'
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

async function nex(args: string[]): Promise<{code: number; stderr: string; stdout: string}> {
  const env: NodeJS.ProcessEnv = {...process.env, SN_CRED_STORE: 'file', SN_CRED_STORE_PATH: path.join(home, 'credentials.json'), SN_SDK_CREDENTIALS_DIR: path.join(home, 'sdk'), XDG_CONFIG_HOME: home}
  delete env.NODE_ENV
  for (const key of Object.keys(env)) if (key.startsWith('JEST_') || key === 'SN_INSTANCE_ALIAS') delete env[key]
  try {
    const {stderr, stdout} = await execFileAsync(process.execPath, [RUN, ...args], {env, timeout: 60_000})
    return {code: 0, stderr, stdout}
  } catch (error) {
    const failure = error as {code?: number; stderr?: string; stdout?: string}
    return {code: failure.code ?? -1, stderr: failure.stderr ?? '', stdout: failure.stdout ?? ''}
  }
}

const maybe = BUILT ? describe : describe.skip


maybe('a table name that contains a subcommand\'s name', () => {
  beforeAll(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-table-name-')) })
  afterAll(() => { fs.rmSync(home, {force: true, recursive: true}) })

  // `nex query sys_app` was refused as a misspelling of `nex query app`: the name contains the subcommand's.
  it.each([['query', 'sys_app'], ['query', 'syslog_transaction'], ['schema', 'sys_field_label']])('nex %s %s is a table, not a misspelt subcommand', async (command, table) => {
    const result = await nex([command, table])
    expect(result.stderr).not.toContain('is not a subcommand')
    // Past the command line: it stops at the credential, which this sandbox does not have.
    expect(result.code).toBe(3)
  })

  it('a misspelling is still caught', async () => {
    const result = await nex(['schema', 'fiedl'])
    expect(result.code).toBe(2)
    expect(result.stderr.replaceAll(/\n ›\s+/g, ' ')).toContain('Did you mean: nex schema field')
  })
})
