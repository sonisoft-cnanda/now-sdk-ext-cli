/**
 * `nex commands` and `--help --json` through the real binary (bin/run.js, which runs dist/), against an empty
 * throwaway credential store. Neither needs a credential; nothing here reaches an instance.
 *
 * Needs a dist/ built from the current source.
 */
import {afterAll, beforeAll, describe, expect, it} from '@jest/globals'
import {execFile} from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {promisify} from 'node:util'

import {validate} from '../help/schema-check.js'

const execFileAsync = promisify(execFile)
const REPO = process.cwd()
const RUN = path.join(REPO, 'bin', 'run.js')
const BUILT = fs.existsSync(path.join(REPO, 'dist', 'commands'))

let home: string

function childEnv(): NodeJS.ProcessEnv {
  // Jest sets NODE_ENV and JEST_*; oclif reads them and loads TypeScript sources instead of dist/.
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: home,
    SN_CRED_STORE: 'file',
    SN_CRED_STORE_CLIENT_ALIAS: '',
    SN_CRED_STORE_DISABLE: '',
    SN_CRED_STORE_PATH: path.join(home, 'credentials.json'),
    SN_SDK_CREDENTIALS_DIR: path.join(home, 'sdk'),
    XDG_CONFIG_HOME: path.join(home, 'config'),
  }
  delete env.NODE_ENV
  for (const key of Object.keys(env)) if (key.startsWith('JEST_')) delete env[key]
  return env
}

async function nex(args: string[]): Promise<{code: number; stderr: string; stdout: string}> {
  try {
    const {stderr, stdout} = await execFileAsync(process.execPath, [RUN, ...args], {cwd: home, env: childEnv(), maxBuffer: 64 * 1024 * 1024, timeout: 60_000})
    return {code: 0, stderr, stdout}
  } catch (error) {
    const failed = error as {code?: number; stderr?: string; stdout?: string}
    return {code: typeof failed.code === 'number' ? failed.code : 1, stderr: failed.stderr ?? '', stdout: failed.stdout ?? ''}
  }
}

const maybe = BUILT ? describe : describe.skip

maybe('nex commands and help --json, end to end', () => {
  beforeAll(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-commands-e2e-'))
  })

  afterAll(() => {
    fs.rmSync(home, {force: true, recursive: true})
  })

  it('lists every visible command on a line each, with no credential store at all', async () => {
    const run = await nex(['commands'])
    expect(run.code).toBe(0)
    expect(run.stderr).toBe('')
    const lines = run.stdout.trimEnd().split('\n')
    const catalog = await nex(['commands', '--json'])
    expect(catalog.code).toBe(0)
    const {commands} = JSON.parse(catalog.stdout) as {commands: Array<{id: string}>}
    // One header, one line per visible command and the plugin footer.
    expect(lines.slice(1, -1).map(line => line.trim().split(/\s{2,}/)[0])).toEqual(commands.map(command => command.id))
    expect(lines).toContainEqual(expect.stringMatching(/^ {2}update-set use +write +/))
    expect(lines.filter(line => /^ {2}\S+:\S/.test(line))).toEqual([])
    expect(lines.map(line => line.trim().split(/\s{2,}/)[0])).not.toContain('query columns')
    // Nothing was created where a credential store would be.
    expect(fs.readdirSync(home)).toEqual([])
  })

  it('guides ticket handoff from root help through creation and completion', async () => {
    const [root, create, notes] = await Promise.all([nex(['--help']), nex(['commands', '--search', 'update set description']), nex(['commands', '--search', 'completion notes'])])
    expect(root.stdout).toMatch(/update-set create.*--description/)
    expect(create.stdout.split('\n')[1]).toMatch(/^ {2}update-set create +write +/)
    expect(notes.stdout.split('\n')[1]).toMatch(/^ {2}update-set complete +write +.*--notes/)
  })

  it('--search columns returns schema first', async () => {
    const run = await nex(['commands', '--search', 'columns'])
    expect(run.code).toBe(0)
    expect(run.stdout.split('\n')[1]).toMatch(/^ {2}schema +read +/)
  })

  it('--json is one JSON document, with spaced ids', async () => {
    const run = await nex(['commands', '--json'])
    expect(run.code).toBe(0)
    expect(run.stderr).toBe('')
    const document = JSON.parse(run.stdout)
    expect(document.commands[0]).toEqual(expect.objectContaining({effect: expect.any(String), id: expect.any(String)}))
    expect(document.commands.filter((entry: {id: string}) => entry.id.includes(':'))).toEqual([])
  })

  it('no match exits 0 and names the closest; an unknown --effect exits 2, in text and --json mode', async () => {
    const [none, effect, effectJson] = await Promise.all([nex(['commands', '--search', 'qurey']), nex(['commands', '--effect', 'nope']), nex(['commands', '--effect', 'nope', '--json'])])
    expect(none.code).toBe(0)
    expect(none.stdout).toContain('Closest: nex query')
    expect(effect.code).toBe(2)
    expect(effect.stderr.replaceAll(/\s*\n ›\s+/g, ' ')).toContain('execute, local, mixed, read, write')
    expect(effectJson.code).toBe(2)
    expect(JSON.parse(effectJson.stdout).error.oclif.exit).toBe(2)
  })

  it('--help --json prints one document for the root, a topic and a command, and nex help <command> --json too', async () => {
    const runs = await Promise.all([['--help', '--json'], ['aggregate', '--help', '--json'], ['schema', '--help', '--json'], ['help', 'schema', '--json'], ['help', 'flags', '--json']].map(args => nex(args)))
    const kinds = runs.map(run => {
      expect(run.code).toBe(0)
      const document = JSON.parse(run.stdout)
      expect(validate(document)).toEqual([])
      return document.kind
    })
    expect(kinds).toEqual(['root', 'topic', 'command', 'command', 'flags'])
    expect(runs[3].stdout).toBe(runs[2].stdout)
  })

  it('text help is unchanged by --json support, and root help names nex commands', async () => {
    const [root, command, viaHelp] = await Promise.all([nex(['--help']), nex(['schema', '--help']), nex(['help', 'schema'])])
    expect(() => JSON.parse(command.stdout)).toThrow()
    expect(viaHelp.stdout).toBe(command.stdout)
    expect(root.stdout).toContain('$ nex commands ')
    expect(root.stdout).toMatch(/START HERE\n(.*\n)*? {2}commands {2,}/)
  })
})
