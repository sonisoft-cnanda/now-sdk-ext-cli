import {type Command, Help} from '@oclif/core'

import {isGlobalFlag, NexCommandHelp} from './command-help.js'
import {renderRoot} from './root.js'

type CachedFlag = Command.Flag.Cached & {name: string}

/** Width for the root page when nobody is looking at a terminal. oclif would wrap at 80 and double its length. */
const CAPTURED_WIDTH = 120

/**
 * nex's help.
 *
 * - `nex --help`: every command, grouped by task (see task-map.ts), for everyone. One page to maintain, and a
 *   person benefits from the grouping as much as an agent does.
 * - `nex <command> --help`: see NexCommandHelp.
 * - `nex help flags`: the flags every command shares, described once.
 */
export default class NexHelp extends Help {
  protected CommandHelpClass = NexCommandHelp

  public async showHelp(argv: string[]): Promise<void> {
    const words = argv.filter(arg => !arg.startsWith('-'))
    if (words.length === 1 && words[0] === 'flags' && !this.config.findCommand('flags') && !this.config.findTopic('flags')) {
      this.showGlobalFlags()
      return
    }

    return super.showHelp(argv)
  }

  protected async showRootHelp(): Promise<void> {
    const commands = this.config.commands.map(command => ({hidden: command.hidden, id: command.id.replaceAll(' ', ':'), pluginName: command.pluginName, summary: this.summary(command)}))
    const terminal = Boolean(process.stdout.isTTY)
    this.log(renderRoot({
      bin: this.config.bin,
      extra: commands.filter(command => command.pluginName !== this.config.name),
      own: commands.filter(command => command.pluginName === this.config.name),
      version: this.config.version,
      width: terminal ? this.opts.maxWidth ?? 80 : Math.max(this.opts.maxWidth ?? 0, CAPTURED_WIDTH),
    }))
  }

  /** `nex help flags`. Read from the command that carries the most shared flags, so it cannot drift from them. */
  private showGlobalFlags(): void {
    const shared = (command: Command.Loadable): CachedFlag[] =>
      Object.entries(command.flags ?? {}).map(([name, flag]) => ({...flag, name}) as CachedFlag).filter(flag => !flag.hidden && isGlobalFlag(flag))
    const [source] = [...this.config.commands].sort((a, b) => shared(b).length - shared(a).length)
    const flags = source ? shared(source) : []
    const helper = new NexCommandHelp(source, this.config, this.opts)
    const pick = (...names: string[]): CachedFlag[] => names.flatMap(name => flags.filter(flag => flag.name === name))
    const groups: Array<[string, CachedFlag[]]> = [
      ['WHICH INSTANCE', pick('auth')],
      ['WHAT THE COMMAND MAY CHANGE', pick('read-only', 'deny-write', 'deny-execute', 'elevate')],
      ['OUTPUT AND LOGGING', pick('json', 'log-level', 'log-file', 'log-dir')],
    ]
    const placed = new Set(groups.flatMap(([, group]) => group.map(flag => flag.name)))
    groups.push(['OTHER', flags.filter(flag => !placed.has(flag.name))])

    const {bin} = this.config
    this.log(`Flags that every ${bin} command working against an instance accepts.\n`)
    for (const [title, group] of groups) {
      const body = helper.flagList(group)
      if (body) this.log(`${this.section(title, body)}\n`)
    }

    this.log(`${this.section('EXIT CODES', [
      ['0', 'The command did what was asked.'],
      ['1', 'It ran and failed: the instance refused or errored, a record was not found, an operation failed.'],
      ['2', 'The command line was wrong: fix it and run again.'],
      ['3', `No usable credential. Nothing about the command line will help: see ${bin} auth list.`],
      ['4', 'Refused by policy (--read-only, --deny-write, --deny-execute, NEX_POLICY_DENY). Do not retry as is.'],
    ])}\nThe same in text and --json mode. With --json, a failure prints {"error": {code, message, suggestions, oclif: {exit}}} on stdout.\n`)

    this.log(`${this.section('HINTS', [
      ['hint: …', `After some results ${bin} prints a line on stderr naming a related command: what else exists for a table, the command built for a system table, the commands that follow a flow run.`],
      ['NEX_HINTS=0', 'Turns them off. stdout is never affected, with or without --json.'],
    ])}\n`)

    this.log(this.section('SEE ALSO', `${bin} policy status   what this invocation may change, and which setting decided\n${bin} auth list       the aliases --auth accepts, and the default`))
  }
}
