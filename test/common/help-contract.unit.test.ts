/**
 * The help contract (NSE-35).
 *
 * An agent that has never seen nex learns it from what the binary prints: its help, its errors and its output.
 * These tests hold that surface to a standard, so that it cannot drift the way it had: four examples that did not
 * parse, a short flag that never worked, five commands whose help hid --auth, a pointer to a command that does
 * not exist.
 *
 * Two kinds of check:
 *   - rules that hold today fail on any violation;
 *   - rules the older commands do not meet yet are ratchets: the count of violations may fall, never rise.
 *     Lower the number when you fix some. NSE-45 and NSE-47 take them to zero.
 *
 * The catalogue comes from scripts/help-contract/catalog.mjs in a child process, and the behaviour checks spawn
 * bin/run.js with an empty throwaway credential store. Nothing reaches an instance.
 */

import {beforeAll, describe, expect, it} from '@jest/globals'
import {execFile} from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {promisify} from 'node:util'

const execFileAsync = promisify(execFile)

const REPO = process.cwd()
const RUN = path.join(REPO, 'bin', 'run.js')
const BUILT = fs.existsSync(path.join(REPO, 'dist', 'commands'))

/** Violations allowed today. These may only go down. */
const RATCHET = {
  camelCaseFlags: 3,
  commandsWithFeatureLists: 39,
  commandsWithoutExamples: 2,
  commandsWithoutSummary: 136,
  firstLinesOver120: 10,
}

interface Flag {char: null | string; description: null | string; group: null | string; hidden: boolean; name: string; required: boolean; type: string}
interface CommandEntry {
  args: Array<{description: null | string; name: string; required: boolean}>
  description: null | string
  examples: Array<{error?: string; line: string; otherCommand?: boolean}>
  flags: Flag[]
  guide: null | Record<string, unknown>
  hidden: boolean
  id: string
  runtimeFlags: Array<{char: null | string; name: string}>
  summary: null | string
}
interface Catalog {bin: string; commands: CommandEntry[]; topics: Array<{description: null | string; hidden: boolean; name: string}>}

function childEnv(home: string): NodeJS.ProcessEnv {
  // Jest sets NODE_ENV and JEST_*; oclif reads them and loads TypeScript sources instead of dist/.
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: home,
    NEX_POLICY_DENY: 'write,execute',
    SN_CRED_STORE: 'file',
    SN_CRED_STORE_CLIENT_ALIAS: '',
    SN_CRED_STORE_DISABLE: '',
    SN_CRED_STORE_PATH: path.join(home, 'credentials.json'),
    XDG_CONFIG_HOME: path.join(home, 'config'),
  }
  delete env.NODE_ENV
  for (const key of Object.keys(env)) if (key.startsWith('JEST_')) delete env[key]
  return env
}

let home: string

async function nex(args: string[]): Promise<{code: number; stderr: string; stdout: string}> {
  try {
    const {stderr, stdout} = await execFileAsync(process.execPath, [RUN, ...args], {cwd: home, env: childEnv(home), timeout: 60_000})
    return {code: 0, stderr, stdout}
  } catch (error) {
    const failed = error as {code?: number; stderr?: string; stdout?: string}
    return {code: typeof failed.code === 'number' ? failed.code : 1, stderr: failed.stderr ?? '', stdout: failed.stdout ?? ''}
  }
}

const spaced = (id: string): string => id.replaceAll(':', ' ')
const firstLine = (command: CommandEntry): string => (command.summary ?? command.description ?? '').split('\n')[0]

// Requires dist/. `npm run test:unit` does not build, so skip rather than fail misleadingly on a clean checkout.
const maybe = BUILT ? describe : describe.skip

maybe('help contract', () => {
  let catalog: Catalog
  let commands: CommandEntry[]
  let ids: Set<string>

  beforeAll(async () => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-help-contract-'))
    const {stdout} = await execFileAsync(process.execPath, [path.join(REPO, 'scripts', 'help-contract', 'catalog.mjs')],
      {cwd: REPO, env: childEnv(home), maxBuffer: 64 * 1024 * 1024, timeout: 120_000})
    catalog = JSON.parse(stdout)
    commands = catalog.commands.filter(command => !command.hidden)
    ids = new Set(catalog.commands.map(command => command.id))
  }, 150_000)

  describe('examples', () => {
    it('every example parses against its own command', () => {
      // Agents copy examples verbatim. Four did not parse before this test existed.
      const broken = commands.flatMap(command => command.examples.filter(example => example.error).map(example => `${spaced(command.id)}: ${example.line}  ->  ${example.error}`))
      expect(broken).toEqual([])
    })

    it('an example shows its own command', () => {
      const strays = commands.flatMap(command => command.examples.filter(example => example.otherCommand).map(example => `${spaced(command.id)}: ${example.line}`))
      expect(strays).toEqual([])
    })
  })

  describe('flags', () => {
    it('help shows every flag the command accepts', () => {
      // oclif builds the help from a walk up the class chain that stops at a base class with no static property of
      // its own. Five ACL commands accepted --auth and the policy flags while their help showed none of them.
      const hiding = commands.flatMap(command => {
        const shown = new Set(command.flags.map(flag => flag.name))
        return command.runtimeFlags.filter(flag => !shown.has(flag.name)).map(flag => `${spaced(command.id)} accepts --${flag.name} but its help does not list it`)
      })
      expect(hiding).toEqual([])
    })

    it('a short letter means one thing within a command', () => {
      // -a was declared for --app-id, --active and --activity on nine commands, and always resolved to --auth.
      const clashes = commands.flatMap(command => {
        const byChar = new Map<string, string[]>()
        for (const flag of command.runtimeFlags) if (flag.char) byChar.set(flag.char, [...(byChar.get(flag.char) ?? []), flag.name])
        return [...byChar].filter(([, names]) => names.length > 1).map(([char, names]) => `${spaced(command.id)}: -${char} is ${names.map(name => `--${name}`).join(' and ')}`)
      })
      expect(clashes).toEqual([])
    })

    it('every flag and argument is described', () => {
      const bare = commands.flatMap(command => [
        ...command.flags.filter(flag => !flag.hidden && !flag.description).map(flag => `${spaced(command.id)} --${flag.name}`),
        ...command.args.filter(arg => !arg.description).map(arg => `${spaced(command.id)} <${arg.name}>`),
      ])
      expect(bare).toEqual([])
    })
  })

  describe('text', () => {
    it('names no command that does not exist', () => {
      // `query syslog` told the reader to use the "log tail" command; an agent ran it.
      const known = (words: string[]): boolean => {
        const id = words.join(':')
        return ids.has(id) || catalog.topics.some(topic => topic.name === id)
      }

      const builtIn = new Set(['autocomplete', 'commands', 'guide', 'help', 'plugins'])
      const dangling: string[] = []
      for (const command of commands) {
        const text = `${command.summary ?? ''}\n${command.description ?? ''}`
        for (const match of text.matchAll(/"([a-z][a-z-]*(?: [a-z][a-z-]*){0,2})" command/g)) {
          if (!known(match[1].replace(/^nex /, '').split(' '))) dangling.push(`${spaced(command.id)}: "${match[1]}" command`)
        }

        // "nex <word>" where it reads as a command: quoted, or after run/use/with/see. Bare prose ("nex reads the
        // file") is left alone.
        for (const match of text.matchAll(/(?:[`"']|\b(?:run|use|with|see) )nex ([a-z][a-z-]*)/gi)) {
          if (!known([match[1]]) && !builtIn.has(match[1])) dangling.push(`${spaced(command.id)}: nex ${match[1]}`)
        }
      }

      expect(dangling).toEqual([])
    })

    it('every topic has a description of its own', () => {
      // A topic with no oclif.topics entry shows the description of its first command.
      const borrowed = catalog.topics.filter(topic => !topic.hidden && !ids.has(topic.name)).filter(topic => {
        const children = catalog.commands.filter(command => command.id.startsWith(`${topic.name}:`))
        return !topic.description || children.some(command => (command.summary ?? command.description) === topic.description)
      }).map(topic => spaced(topic.name))
      expect(borrowed).toEqual([])
    })

    it('ratchet: summaries, first lines, feature lists, examples, flag names', () => {
      const counts = {
        camelCaseFlags: commands.flatMap(command => command.flags.filter(flag => /[A-Z]/.test(flag.name))).length,
        commandsWithFeatureLists: commands.filter(command => /Features:/.test(command.description ?? '')).length,
        commandsWithoutExamples: commands.filter(command => command.examples.length === 0).length,
        commandsWithoutSummary: commands.filter(command => !command.summary).length,
        firstLinesOver120: commands.filter(command => firstLine(command).length > 120).length,
      }
      for (const [rule, allowed] of Object.entries(RATCHET)) {
        const found = counts[rule as keyof typeof counts]
        // Went up: a new command broke the rule. Went down: lower RATCHET so it cannot creep back.
        expect({found, rule}).toEqual({found: allowed, rule})
      }
    })
  })

  describe('behaviour without a terminal', () => {
    it('-h is --help, at the root and on a command', async () => {
      const [long, short, command, nested] = await Promise.all([nex(['--help']), nex(['-h']), nex(['query', '-h']), nex(['schema', 'field', '-h'])])
      expect(short).toEqual(long)
      expect(long.code).toBe(0)
      expect(command.code).toBe(0)
      expect(command.stdout).toContain('--table')
      expect(nested.stdout).toContain('--field')
    })

    it('root help fits a harness budget and lists each name once', async () => {
      const {stdout} = await nex(['--help'])
      const lines = stdout.trimEnd().split('\n')
      expect(lines.length).toBeLessThanOrEqual(100)
      expect(Buffer.byteLength(stdout)).toBeLessThanOrEqual(6 * 1024)
      const names = lines.filter(line => /^ {2}\S/.test(line)).map(line => line.trim().split(/\s{2,}/)[0])
      expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([])
    })

    it('an unknown command names the nearest one and exits 2', async () => {
      const typo = await nex(['querry', '--table', 'incident'])
      expect(typo.code).toBe(2)
      expect(typo.stderr).toContain('Did you mean: nex query')
      expect(typo.stderr).not.toContain('querry:')
    })

    it('a positional table name is answered with the flag', async () => {
      const positional = await nex(['schema', 'incident'])
      expect(positional.code).toBe(2)
      expect(positional.stderr.replaceAll(/\n ›\s+/g, ' ')).toContain('Did you mean: nex schema --table incident')
    })

    it('an unknown flag gets the nearest flag, not the whole flag list', async () => {
      const unknown = await nex(['schema', '--tabel', 'incident'])
      expect(unknown.code).toBe(2)
      expect(unknown.stderr).toContain('Did you mean --table?')
      expect(unknown.stderr).not.toContain('GLOBAL FLAGS')
      expect(unknown.stderr.trimEnd().split('\n').length).toBeLessThanOrEqual(15)
    })

    it('a missing flag gets the usage and an example', async () => {
      const missing = await nex(['query'])
      expect(missing.code).toBe(2)
      expect(missing.stderr).toContain('Usage: nex query --table <value> [flags]')
      expect(missing.stderr).toContain('Example: nex query --table incident')
    })

    it('a failure is printed once, and --json and -j both put one JSON document on stdout', async () => {
      const [text, long, short] = await Promise.all([nex(['query', '--table', 'incident']), nex(['query', '--table', 'incident', '--json']), nex(['query', '--table', 'incident', '-j'])])
      expect(text.code).toBe(2)
      expect(text.stdout).toBe('')
      expect(text.stderr.match(/NEX_AUTH_ALIAS_NOT_FOUND/g)).toHaveLength(1)
      for (const run of [long, short]) {
        // stdout is one JSON document and nothing else: no progress line ahead of it, no log line beside it.
        const document = JSON.parse(run.stdout)
        expect(document.error.code).toBe('NEX_AUTH_ALIAS_NOT_FOUND')
        expect(run.stderr).toBe('')
        expect(run.code).not.toBe(0)
      }

      // -j is --json: same document, same exit code.
      expect(short.stdout).toBe(long.stdout)
      expect(short.code).toBe(long.code)
    })

    it('exec with no file and no terminal fails fast, before any credential is read', async () => {
      const repl = await nex(['exec', 'global'])
      expect(repl.code).toBe(2)
      expect(repl.stderr).toContain('needs a script file')
      expect(repl.stdout).not.toContain('REPL')
    })
  })
})
