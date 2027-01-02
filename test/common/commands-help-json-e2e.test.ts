/**
 * `nex commands` and `--help --json` through the real binary (bin/run.js, which runs dist/), against an empty
 * throwaway credential store. Neither needs a credential; nothing here reaches an instance.
 *
 * Needs a dist/ built from the current source.
 */
import {afterAll, beforeAll, describe, expect, it} from '@jest/globals'
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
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

describe('offline workflow interface (requires npm run build)', () => {
  it('rejects mixed export requests without printing Markdown', async () => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-format-'))
    try {
      for (const flag of ['diagnose-field', 'preflight-payload', '--json', '-j']) {
        const result = await nex(['skills', '--markdown', flag])
        expect(result.code).toBe(2)
        expect(result.stdout).not.toContain('nex-servicenow')
      }
    } finally {
      fs.rmdirSync(home)
    }
  }, 60_000)

  it('never needs the SDK, credentials or a network connection and leaves cwd empty', async () => {
    expect(BUILT).toBe(true)
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-guides-'))
    const guard = `
      import {registerHooks} from 'node:module'
      import {Socket} from 'node:net'
      Socket.prototype.connect = () => process.exit(91)
      registerHooks({resolve(id, context, next) {
        // Without a manifest oclif loads unrelated command classes to build the catalogue.
        if (context.parentURL?.endsWith('/commands/skills.js') && id.startsWith('@sonisoft/')) process.exit(92)
        return next(id, context)
      }})`
    const preload = `data:text/javascript;base64,${Buffer.from(guard).toString('base64')}`
    try {
      for (const args of [[], ['diagnose-field'], ['preflight-payload']]) {
        const result = execFileAsync(process.execPath, ['--import', preload, RUN, 'skills', ...args, '-j'], {
          cwd, env: {HOME: cwd, NEX_POLICY_DENY: 'write,execute', SN_CRED_STORE: 'file', SN_CRED_STORE_PATH: path.join(cwd, 'empty.json'), XDG_CONFIG_HOME: cwd},
        })
        result.child.stdin?.end('piped-input-must-not-be-a-guide-name\n')
        const {stderr, stdout} = await result
        expect(stdout).not.toContain('piped-input')
        expect(stderr).toBe('')
        expect(JSON.parse(stdout).kind).toBe(args.length ? 'skill' : 'skills')
      }
      const exported = execFileAsync(process.execPath, ['--import', preload, RUN, 'skills', '--markdown'], {
        cwd, env: {HOME: cwd, SN_CRED_STORE: 'file', SN_CRED_STORE_PATH: path.join(cwd, 'empty.json'), XDG_CONFIG_HOME: cwd},
      })
      exported.child.stdin?.end('not-a-workflow\n')
      const {stderr, stdout} = await exported
      expect(stderr).toBe('')
      expect(stdout).toMatch(/^---\nname: nex-servicenow\ndescription: [^\n]+\n---\n\n/)
      expect(createHash('sha256').update(stdout).digest('hex')).toBe('3097c13a2381fa89a319e68160e6dcf55570097599f46eac8e560049b7b0201d')
      expect(fs.readdirSync(cwd)).toEqual([])
    } finally {
      fs.rmdirSync(cwd)
    }
  }, 60_000)
})

const maybe = BUILT ? describe : describe.skip

maybe('nex commands and help --json, end to end', () => {
  beforeAll(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-commands-e2e-'))
  })

  afterAll(() => {
    fs.rmSync(home, {force: true, recursive: true})
  })

  it('ranks rule inspection first without hiding explicit metadata writes', async () => {
    const args = ['commands', '--search', 'business rule']
    const text = await nex(args)
    expect(text.stdout.split('\n')[1]).toMatch(/^\s*behavior\s+read\s/)
    const search = async (flags: string[]) => JSON.parse((await nex(['commands', ...flags, '--json'])).stdout).commands
    const matches = await search(args.slice(1))
    expect(matches[0]).toMatchObject({effect: 'read', id: 'behavior'})
    expect(matches).toContainEqual(expect.objectContaining({id: 'metadata delete'}))
    const writes = await search([...args.slice(1), '--effect', 'write'])
    expect(writes).toEqual(matches.filter((entry: {effect: string}) => entry.effect === 'write'))
    expect((await search(['--search', 'metadata delete']))[0].id).toBe('metadata delete')
  }, 60_000)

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

  it('routes workflow questions through START HERE, local search and relevant text help only', async () => {
    const [root, json, field, policy, payload, count] = await Promise.all([
      ['--help'], ['--help', '--json'], ['schema', 'field', '--help'], ['behavior', 'field', '--help'],
      ['behavior', 'check-fields', '--help'], ['aggregate', 'count', '--help'],
    ].map(args => nex(args)))
    expect(root.stdout).toMatch(/START HERE\n(.*\n)*? {2}skills {2,}.*diagnose-field/)
    expect(JSON.parse(json.stdout).sections).toContainEqual(expect.objectContaining({
      rows: expect.arrayContaining([expect.objectContaining({commands: ['skills'], label: 'skills'})]), title: 'START HERE',
    }))
    expect(field.stdout).toContain('nex skills diagnose-field')
    expect(field.stdout).toContain('nex skills preflight-payload')
    expect(policy.stdout).toContain('nex skills diagnose-field')
    expect(policy.stdout).not.toContain('preflight-payload')
    expect(payload.stdout).toContain('nex skills preflight-payload')
    expect(payload.stdout).not.toContain('diagnose-field')
    expect(count.code).toBe(0)
    expect(count.stdout).not.toContain('nex skills')
    const choice = await nex(['metadata', 'choice', 'get', '--help'])
    expect(choice.stdout).toMatch(/nex skills\s+preflight-payload/)
    expect(policy.stdout).toMatch(/"yes",\s+"no"\s+or\s+"unknown"/)
    for (const term of ['workflow', 'field diagnosis', 'payload preflight', 'invalid keys', 'proposed data', 'validate payload', 'record creation']) {
      const local = await nex(['commands', '--search', term, '--effect', 'local'])
      expect(local.stdout).toMatch(/^ {2}skills +local +/m)
    }
    const read = await nex(['commands', '--search', 'workflow', '--effect', 'read', '--json'])
    expect(JSON.parse(read.stdout).commands).not.toContainEqual(expect.objectContaining({id: 'skills'}))
  }, 60_000)

  it('finds specialist reads by task without requiring installed skills', async () => {
    for (const [term, expected] of [
      ['inherited field', 'schema field'], ['field definition', 'schema field'], ['validate payload', 'behavior check-fields'],
      ['stored choice value', 'metadata choice get'], ['reconcile import', 'import-set show'], ['import timeout', 'import-set show'],
    ]) {
      const result = await nex(['commands', '--search', term, '--effect', 'read', '--json'])
      expect(result.code).toBe(0)
      expect(JSON.parse(result.stdout).commands[0]?.id).toBe(expected)
    }
  }, 60_000)

  it('routes exact investigations without claiming a new command or bypassing filters', async () => {
    const [field, payload, policy, plain, read, broad] = await Promise.all([
      ['commands', '--search', 'Mandatory_Field', '--json'], ['commands', '--search', 'unknown keys'],
      ['behavior', 'field', '--help', '--json'], ['aggregate', 'count', '--help', '--json'],
      ['commands', '--search', 'mandatory field', '--effect', 'read', '--json'], ['commands', '--search', 'field', '--json'],
    ].map(args => nex(args)))
    const result = JSON.parse(field.stdout)
    expect(result.workflows).toEqual(['diagnose-field'])
    expect(result.commands).toContainEqual(expect.objectContaining({id: 'skills', effect: 'local'}))
    expect(result.count).toBe(result.commands.length)
    expect(payload.stdout).toMatch(/^ {2}skills +local +nex skills preflight-payload$/m)
    expect(JSON.parse(policy.stdout).guide.workflows).toEqual(['diagnose-field'])
    expect(JSON.parse(plain.stdout).guide).not.toHaveProperty('workflows')
    for (const run of [read, broad]) expect(JSON.parse(run.stdout)).not.toHaveProperty('workflows')
  }, 60_000)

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
