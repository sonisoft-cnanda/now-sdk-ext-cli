/**
 * What the command line accepts, through the real binary, with no credential anywhere.
 *
 * Every case runs against an empty, throwaway credential store, so the furthest a command gets is "no
 * credential" (exit 3). That is the point: exit 3 means the command line was accepted, and exit 2 means it was
 * refused before a credential was looked for.
 */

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
  // Whatever the caller's shell has set: no store but this one, and nothing that could change an instance.
  const env: NodeJS.ProcessEnv = {...process.env, NEX_POLICY_DENY: 'write,execute', SN_CRED_STORE: 'file', SN_CRED_STORE_DISABLE: '', SN_CRED_STORE_PATH: path.join(home, 'credentials.json'), SN_SDK_CREDENTIALS_DIR: path.join(home, 'sdk'), XDG_CONFIG_HOME: home}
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

maybe('the command line, before any credential', () => {
  beforeAll(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-input-')) })
  afterAll(() => { fs.rmSync(home, {force: true, recursive: true}) })

  describe('accepted (reaches the credential step, exit 3)', () => {
    // Each of these was typed by a model in an eval and refused, at the cost of a failed call and a --help.
    it.each([
      ['metadata choice get incident state'],
      ['metadata choice get --table incident --column state'],
      ['metadata choice get --table incident --field state'],
      ['schema field incident state'],
      ['schema field --table incident --column state'],
      ['schema field --table incident --field state'],
      ['metadata layout get --table incident'],
      ['metadata layout get --table incident --view ess'],
      ['metadata layout get --section 0123456789abcdef0123456789abcdef'],
      ['table incident --show acls,form'],
      ['schema incident --search state'],
      ['schema incident -s state --own'],
      ['query columns incident --search state'],
      ['instance'],
    ])('nex %s', async line => {
      const result = await nex(line.split(' '))
      expect(result.stderr).toMatch(/credential/i)
      expect(result.code).toBe(3)
    })
  })

  it('nex query columns still runs, and says what replaces it', async () => {
    const result = await nex(['query', 'columns', 'incident', '--search', 'state'])
    expect(result.code).toBe(3)
    // oclif wraps the notice and marks each line; read it as one sentence.
    const notice = result.stderr.replaceAll(/\s*›\s*/g, ' ').replaceAll(/\s+/g, ' ')
    expect(notice).toContain('The "query columns" command has been deprecated. Use "schema --search" instead.')
  })

  it('nex query columns is not in the root help, and nex schema names --search', async () => {
    const root = await nex(['--help'])
    expect(root.stdout).not.toMatch(/^ {2}query columns/m)
    expect(root.stdout).toMatch(/^ {2}schema .*--search/m)
  })

  describe('refused as a usage error (exit 2), without asking for a credential', () => {
    it('nex metadata layout get with neither a section nor a table', async () => {
      const result = await nex(['metadata', 'layout', 'get'])
      expect(result.code).toBe(2)
      expect(result.stderr).toContain('Name a form section with --section <sys_id>, or a table with')
      expect(result.stderr).toContain('nex metadata layout get --table incident')
      expect(result.stderr).not.toMatch(/credential/i)
    })

    it('nex metadata layout get with both a section and a table', async () => {
      const result = await nex(['metadata', 'layout', 'get', '--section', '0123456789abcdef0123456789abcdef', '--table', 'incident'])
      expect(result.code).toBe(2)
      expect(result.stderr).toContain('Use one or the other')
    })

    it('nex table with a part that does not exist', async () => {
      const result = await nex(['table', 'incident', '--show', 'rules'])
      expect(result.code).toBe(2)
      expect(result.stderr).toContain('"rules" is not a part of a table')
      expect(result.stderr).not.toMatch(/credential/i)
    })

    it('a flag value its parser refuses, in text and in --json mode', async () => {
      const text = await nex(['query', 'incident', '--limit', 'abc'])
      expect(text.code).toBe(2)
      // The terminal wraps the message, so it is compared without the line breaks and their margin.
      expect(text.stderr.replaceAll(/\s*\n\s*›\s*/g, ' ')).toContain('The value of --limit was not accepted. Expected an integer but received: abc')
      expect(text.stderr).toContain('Usage: nex query')
      const json = await nex(['query', 'incident', '--limit', 'abc', '--json'])
      expect(json.code).toBe(2)
      expect(JSON.parse(json.stdout).error.message).toContain('The value of --limit was not accepted')
    })

    it.each([
      [['flow', 'debug', 'run', '--flow', 'x.y', '--inputs', '{}'], '--break is required'],
      [['flow', 'debug', 'run', '--flow', 'x.y', '--break', '3', '--inputs', '{bad'], '--inputs is not valid JSON'],
      [['flow', 'debug', 'start', '--flow', 'x.y', '--break', 'zz'], 'Steps must be whole numbers'],
      [['flow', 'debug', 'start', '--flow', 'x.y', '--input', 'novalue'], 'expected name=value'],
      [['flow', 'debug', 'break', '--context', 'a'.repeat(32), '--add', 'zz'], 'Steps must be whole numbers'],
      [['flow', 'run', '--name', 'global.x', '--inputs', '{bad'], '--inputs is not valid JSON'],
      [['flow', 'subflow', '--name', 'global.x', '--inputs', '[1]'], '--inputs must be a JSON object'],
      [['flow', 'action', '--name', 'global.x', '--inputs', '{bad'], '--inputs is not valid JSON'],
      [['flow', 'test', '--flow-id', 'a'.repeat(32), '--output-map', '{bad'], '--output-map is not valid JSON'],
      [['query', 'incident', '--limit', '20000', '--all'], 'at most 10000: 20000 was given'],
      [['table', '--search', 'a^b'], '--search takes 1 to 80 characters'],
      [['atf'], 'Say what to run'],
    ])('%j: an input that cannot be read, with no credential to look for', async (argv, message) => {
      const result = await nex(argv)
      expect(result.stderr.replaceAll(/\s*\n\s*›\s*/g, ' ')).toContain(message)
      expect(result.code).toBe(2)
    })

    it.each([
      [['schema', '--table'], 'Flag --table expects a value'],
      [['schema', '--table', 'incident', '--table', 'task'], 'Flag --table can only be specified once'],
    ])('%j, which the parser refuses while it reads the words', async (argv, message) => {
      const text = await nex(argv)
      expect(text.code).toBe(2)
      expect(text.stderr).toContain(message)
      expect(text.stderr).toContain('Usage: nex schema')
      const json = await nex([...argv, '--json'])
      expect(json.code).toBe(2)
      expect(JSON.parse(json.stdout).error.oclif.exit).toBe(2)
    })

    it('nex task assign with neither a user nor a group', async () => {
      const result = await nex(['task', 'assign', '--number', 'INC0010001'])
      expect(result.code).toBe(2)
      expect(result.stderr).toContain('Give --user, --group, or both')
      expect(result.stderr).not.toMatch(/credential/i)
    })

    it('nex table with neither a table nor --search, and with both', async () => {
      const neither = await nex(['table'])
      expect(neither.code).toBe(2)
      expect(neither.stderr).toContain('Name a table, or search for one.')
      const both = await nex(['table', 'incident', '--search', 'inc'])
      expect(both.code).toBe(2)
      expect(both.stderr).toContain('--search finds tables')
    })

    it.each([['resolve'], ['close']])('nex task %s with empty notes', async verb => {
      const result = await nex(['task', verb, '--number', 'INC0010001', '--notes', ''])
      expect(result.code).toBe(2)
      expect(result.stderr).toContain('--notes is empty')
      expect(result.stderr).not.toMatch(/credential/i)
      // One error, and no log lines ahead of it.
      expect(result.stderr).not.toMatch(/^\d{4}-\d{2}-\d{2} /m)
    })

    it('nex metadata choice get with the table and no column', async () => {
      const result = await nex(['metadata', 'choice', 'get', 'incident'])
      expect(result.code).toBe(2)
      expect(result.stderr).toMatch(/column/)
    })
  })
})
