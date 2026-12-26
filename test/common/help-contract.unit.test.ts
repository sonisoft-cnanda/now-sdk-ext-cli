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

import {stale, unmapped} from '../../src/help/task-map.js'

const execFileAsync = promisify(execFile)

const REPO = process.cwd()
const RUN = path.join(REPO, 'bin', 'run.js')
const BUILT = fs.existsSync(path.join(REPO, 'dist', 'commands'))

/** Violations allowed today. These may only go down. */
const RATCHET = {
  // app --applicationId, app install --definitionPath, app uninstall --applicationId: renaming a flag is a
  // behaviour change, tracked as NSE-55.
  camelCaseFlags: 3,
  commandsWithFeatureLists: 0,
  commandsWithoutExamples: 0,
  commandsWithoutSummary: 0,
  firstLinesOver120: 0,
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

    it('a command with a guide meets the help standard', () => {
      const effects = new Set(['execute', 'local', 'mixed', 'read', 'write'])
      const filler = /\b(comprehensive|powerful|beautiful|seamless(ly)?|easily|robust)\b/i
      const exists = (name: string): boolean => ids.has(name.replaceAll(' ', ':'))
      const problems: string[] = []
      for (const command of commands.filter(candidate => candidate.guide)) {
        const guide = command.guide as {effect?: string; seeAlso?: string[]; useFor?: string[]; useInstead?: Array<{command: string; for: string}>}
        const name = spaced(command.id)
        const summary = command.summary ?? ''
        if (!summary) problems.push(`${name}: has a guide but no summary`)
        if (summary.length > 90) problems.push(`${name}: summary is ${summary.length} characters (90 at most)`)
        if (summary.includes('\n')) problems.push(`${name}: summary is more than one line`)
        if (summary && !/^[A-Z]/.test(summary)) problems.push(`${name}: summary does not start with a capital`)
        if (filler.test(`${summary} ${command.description ?? ''}`)) problems.push(`${name}: quality adjective in the summary or description`)
        if (/^\s*(Key )?Features:/m.test(command.description ?? '')) problems.push(`${name}: description still has a Features list`)
        if (command.description && summary && command.description.trim().startsWith(summary)) problems.push(`${name}: description repeats the summary`)
        if (!effects.has(guide.effect ?? '')) problems.push(`${name}: effect is ${guide.effect}`)
        if (!guide.useFor || guide.useFor.length === 0 || guide.useFor.length > 5) problems.push(`${name}: useFor needs one to five entries`)
        for (const other of [...(guide.useInstead ?? []).map(entry => entry.command), ...(guide.seeAlso ?? [])]) {
          if (!exists(other)) problems.push(`${name}: points to "nex ${other}", which does not exist`)
          if (other.replaceAll(' ', ':') === command.id) problems.push(`${name}: points to itself`)
        }
      }

      expect(problems).toEqual([])
    })

    it('every command has a guide', () => {
      // All 136 since NSE-47. A new command without one is listed in root help with no routing at all.
      expect(commands.filter(command => !command.guide).map(command => spaced(command.id))).toEqual([])
    })

    it('the commands agents confuse have a guide that names the alternative', () => {
      // The general commands, and the pairs where an agent has to choose.
      // query:columns left this list when it became a hidden, deprecated spelling of schema --search.
      const routed = ['query', 'exec', 'schema', 'schema:field', 'table', 'instance', 'behavior', 'log', 'query:syslog',
        'aggregate:count', 'search', 'task:find', 'update-set:use', 'update-set:current', 'bulk:update', 'batch:create']
      const unrouted = routed.filter(id => {
        const guide = commands.find(command => command.id === id)?.guide as undefined | {seeAlso?: unknown[]; useInstead?: unknown[]}
        return !guide || ((guide.useInstead ?? []).length === 0 && (guide.seeAlso ?? []).length === 0)
      })
      expect(unrouted).toEqual([])
    })

    it('every command has a place in the root task map', () => {
      // A command no row covers is still printed under MORE COMMANDS; this keeps that section empty.
      const own = commands.map(command => command.id)
      expect(unmapped(own)).toEqual([])
      expect(stale(own)).toEqual([])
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

    it('root help is the task map, and fits what an agent harness keeps of a command\'s output', async () => {
      // Codex has kept 256 lines or 10 KiB of a tool's output, head and tail; this stays well inside both.
      const {stdout} = await nex(['--help'])
      const lines = stdout.trimEnd().split('\n')
      expect(lines.length).toBeLessThanOrEqual(105)
      expect(Buffer.byteLength(stdout)).toBeLessThanOrEqual(8 * 1024)
      expect(lines.filter(line => line.length > 120)).toEqual([])
      expect(stdout).toContain('START HERE')
      expect(stdout).toContain('UNDERSTAND A TABLE (read-only)')
      expect(stdout).not.toContain('MORE COMMANDS')
      // The word an agent looks for is on the command that answers it.
      expect(lines.find(line => /^ {2}schema /.test(line))).toMatch(/columns/)
      expect(lines.find(line => /^ {2}query {2,}/.test(line))).not.toMatch(/columns/)
    })

    it('command help routes first and does not repeat the shared flags', async () => {
      const [query, viaHelp, flags] = await Promise.all([nex(['query', '--help']), nex(['help', 'query']), nex(['help', 'flags'])])
      expect(query.stdout).toContain('Read-only: does not change the instance.')
      expect(query.stdout).toMatch(/USE INSTEAD\n(.*\n)*? {2}nex schema /)
      expect(query.stdout.indexOf('USE INSTEAD')).toBeLessThan(query.stdout.indexOf('\nFLAGS'))
      expect(query.stdout).toContain('nex help flags describes them.')
      expect(query.stdout).not.toContain('Refuse background scripts')
      expect(query.stdout).toContain('OUTPUT (--json)')
      // The shared flags are described once, here.
      expect(flags.code).toBe(0)
      expect(flags.stdout).toContain('Refuse background scripts')
      expect(flags.stdout).toContain('--auth')
      // `nex help <command>` is the same page as `nex <command> --help`.
      expect(viaHelp.stdout).toBe(query.stdout)
    })

    it('an unknown command names the nearest one and exits 2', async () => {
      const typo = await nex(['querry', '--table', 'incident'])
      expect(typo.code).toBe(2)
      expect(typo.stderr).toContain('Did you mean: nex query')
      expect(typo.stderr).not.toContain('querry:')
    })

    it('a table is accepted as the first argument, on the commands that read a table', async () => {
      // Agents type the table first. It used to be a usage error that named the flag: one wasted call each time.
      const commands = [['schema'], ['schema', 'field'], ['query'], ['query', 'columns'], ['behavior'], ['acl', 'list'], ['aggregate', 'count']]
      const runs = await Promise.all(commands.map(words => nex([...words, 'incident', ...(words[1] === 'field' ? ['state'] : [])])))
      for (const [index, run] of runs.entries()) {
        // Past the command line: it stops at the credential, which this sandbox does not have.
        expect({command: commands[index].join(' '), exit: run.code}).toEqual({command: commands[index].join(' '), exit: 3})
        expect(run.stderr).not.toContain('is not a nex command')
      }
    })

    it('a misspelt subcommand is not taken for a table, and a table given twice is refused', async () => {
      const [typo, twice, same] = await Promise.all([nex(['schema', 'fiedl']), nex(['schema', 'incident', '--table', 'task']), nex(['schema', 'incident', '--table', 'incident'])])
      expect(typo.code).toBe(2)
      expect(typo.stderr.replaceAll(/\n ›\s+/g, ' ')).toContain('Did you mean: nex schema field')
      expect(twice.code).toBe(2)
      expect(twice.stderr.replaceAll(/\n ›\s+/g, ' ')).toContain('The table was given twice')
      expect(same.code).toBe(3)
    })

    it('help shows a table argument once, not as an argument and a required flag', async () => {
      const {stdout} = await nex(['schema', '--help'])
      expect(stdout).toMatch(/\$ nex schema TABLE \[/)
      expect(stdout).not.toMatch(/\$ nex schema \[TABLE\] -t/)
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
      expect(missing.stderr).toContain('Usage: nex query <table> [flags]')
      expect(missing.stderr).toContain('Example: nex query --table incident')
    })

    it('a failure is printed once, and --json and -j both put one JSON document on stdout', async () => {
      const [text, long, short] = await Promise.all([nex(['query', '--table', 'incident']), nex(['query', '--table', 'incident', '--json']), nex(['query', '--table', 'incident', '-j'])])
      // No credential in this sandbox: exit 3.
      expect(text.code).toBe(3)
      expect(text.stdout).toBe('')
      expect(text.stderr.match(/NEX_AUTH_ALIAS_NOT_FOUND/g)).toHaveLength(1)
      for (const run of [long, short]) {
        // stdout is one JSON document and nothing else: no progress line ahead of it, no log line beside it.
        const document = JSON.parse(run.stdout)
        expect(document.error.code).toBe('NEX_AUTH_ALIAS_NOT_FOUND')
        expect(run.stderr).toBe('')
        // The document says what the process exit code is.
        expect(run.code).toBe(document.error.oclif.exit)
        expect(run.code).toBe(text.code)
      }

      // -j is --json: same document, same exit code.
      expect(short.stdout).toBe(long.stdout)
    })

    it('exit codes mean the same in text and --json mode', async () => {
      const cases: Array<[string[], number]> = [
        [['query', '--table', 'incident'], 3], // no usable credential
        [['query'], 2], // missing required flag
        [['query', '--nope'], 2], // unknown flag
        [['exec', 'global'], 2], // a command line that cannot work without a terminal
        [['policy', 'status'], 0],
      ]
      const runs = await Promise.all(cases.flatMap(([args]) => [nex(args), nex([...args, '--json'])]))
      for (const [index, [args, expected]] of cases.entries()) {
        const [text, json] = [runs[index * 2], runs[index * 2 + 1]]
        expect({args, exit: text.code}).toEqual({args, exit: expected})
        expect({args, exit: json.code, json: true}).toEqual({args, exit: expected, json: true})
        if (expected !== 0) expect(JSON.parse(json.stdout).error.oclif.exit).toBe(expected)
      }
    })

    it('a usage error under --json is a small document, without the parser\'s internals', async () => {
      // oclif serialises the parse error's input, which holds its whole config: this was 2 MB.
      const {stdout} = await nex(['query', '--json'])
      expect(Buffer.byteLength(stdout)).toBeLessThan(2048)
      const {error} = JSON.parse(stdout)
      expect(error.parse).toBeUndefined()
      expect(error.suggestions).toEqual(expect.arrayContaining(['Usage: nex query <table> [flags]']))
    })

    it('help flags documents the exit codes', async () => {
      const {stdout} = await nex(['help', 'flags'])
      expect(stdout).toContain('EXIT CODES')
      for (const code of ['0', '1', '2', '3', '4']) expect(stdout).toMatch(new RegExp(`^ {2}${code} {2}\\S`, 'm'))
    })

    it('exec with no file and no terminal fails fast, before any credential is read', async () => {
      const repl = await nex(['exec', 'global'])
      expect(repl.code).toBe(2)
      expect(repl.stderr).toContain('needs a script file')
      expect(repl.stdout).not.toContain('REPL')
    })
  })
})
