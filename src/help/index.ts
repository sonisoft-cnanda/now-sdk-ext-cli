import {type Command, Help, type Interfaces} from '@oclif/core'

import {guideOf} from '../common/command-guide.js'
import {describeFlag} from './catalogue.js'
import {isGlobalFlag, NexCommandHelp} from './command-help.js'
import {type FlagsHelpDocument, type HelpChild, type HelpDocument, type RootHelpDocument, type TopicHelpDocument, wantsJson, withoutJson} from './document.js'
import {renderRoot, type RootCommand, rootModel} from './root.js'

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
 * - any of them with `--json` (or `-j`): the same page as one JSON document on stdout (document.ts).
 */
export default class NexHelp extends Help {
  protected CommandHelpClass = NexCommandHelp
  /** This request asked for JSON. */
  private json = false

  public async showCommandHelp(command: Command.Loadable): Promise<void> {
    if (!this.json) return super.showCommandHelp(command)
    // A copy with the spaced id: oclif renders `<%= command.id %>` from it, and config.commands is left alone.
    const helper = new NexCommandHelp({...command, id: command.id.replaceAll(':', ' ')}, this.config, this.opts)
    this.emit(helper.document(this.children(command.id)))
  }

  public async showHelp(argv: string[]): Promise<void> {
    if (wantsJson(argv)) {
      this.json = true
      argv = withoutJson(argv)
    }

    const words = argv.filter(arg => !arg.startsWith('-'))
    if (words.length === 1 && words[0] === 'flags' && !this.config.findCommand('flags') && !this.config.findTopic('flags')) {
      this.showGlobalFlags()
      return
    }

    return super.showHelp(argv)
  }

  protected async showRootHelp(): Promise<void> {
    const commands = this.config.commands.map(command => ({hidden: command.hidden, id: command.id.replaceAll(' ', ':'), pluginName: command.pluginName, summary: this.summary(command)}))
    const options = {
      bin: this.config.bin,
      extra: commands.filter(command => command.pluginName !== this.config.name) as RootCommand[],
      own: commands.filter(command => command.pluginName === this.config.name) as RootCommand[],
      version: this.config.version,
    }
    if (this.json) {
      const model = rootModel(options)
      const document: RootHelpDocument = {...model, catalogue: `${this.config.bin} commands --json`, kind: 'root', subcommands: this.children(''), summary: model.intro}
      this.emit(document)
      return
    }

    const terminal = Boolean(process.stdout.isTTY)
    this.log(renderRoot({...options, width: terminal ? this.opts.maxWidth ?? 80 : Math.max(this.opts.maxWidth ?? 0, CAPTURED_WIDTH)}))
  }

  protected async showTopicHelp(topic: Interfaces.Topic): Promise<void> {
    if (!this.json) return super.showTopicHelp(topic)
    const name = topic.name.replaceAll(' ', ':')
    const description = this.render(topic.description ?? '')
    const [summary, ...rest] = description.split('\n')
    const document: TopicHelpDocument = {
      id: name.replaceAll(':', ' '),
      kind: 'topic',
      subcommands: this.children(name),
      summary: summary.trim(),
      usage: [`${this.config.bin} ${name.replaceAll(':', ' ')} COMMAND`],
    }
    const body = rest.join('\n').trim()
    if (body) document.description = body
    this.emit(document)
  }

  /**
   * The topics and commands one level below `parent` (the root when empty), as the text pages list them: oclif's
   * sortedTopics and sortedCommands, hidden ones left out unless --all. oclif rewrites ids and topic names to the
   * spaced form as it renders, so both forms are read.
   */
  private children(parent: string): HelpChild[] {
    const prefix = parent ? `${parent}:` : ''
    const depth = parent ? parent.split(':').length + 1 : 1
    const below = (id: string): boolean => id.startsWith(prefix) && id.split(':').length === depth
    const out = new Map<string, HelpChild>()
    for (const topic of this.sortedTopics) {
      const name = topic.name.replaceAll(' ', ':')
      if (below(name)) out.set(name, {id: name.replaceAll(':', ' '), kind: 'topic', summary: this.render(topic.description ?? '').split('\n')[0].trim()})
    }

    for (const command of this.sortedCommands) {
      const id = command.id.replaceAll(' ', ':')
      if (!below(id)) continue
      // A command that is also a topic (`nex schema`, with `nex schema field` below it) is listed as the command.
      out.set(id, {effect: guideOf(command)?.effect ?? null, id: id.replaceAll(':', ' '), kind: 'command', summary: (command.summary ?? command.description ?? '').split('\n')[0].trim()})
    }

    return [...out.values()].sort((a, b) => a.id.localeCompare(b.id))
  }

  /** One JSON document on stdout. */
  private emit(document: HelpDocument): void {
    this.log(JSON.stringify(document, null, 2))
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
    const exitCodes: Array<[string, string]> = [
      ['0', 'The command did what was asked.'],
      ['1', 'It ran and failed: the instance refused or errored, a record was not found, an operation failed.'],
      ['2', 'The command line was wrong: fix it and run again.'],
      ['3', `No usable credential. Nothing about the command line will help: see ${bin} auth list.`],
      ['4', 'Refused by policy (--read-only, --deny-write, --deny-execute, NEX_POLICY_DENY). Do not retry as is.'],
    ]
    if (this.json) {
      const document: FlagsHelpDocument = {
        exitCodes: exitCodes.map(([code, meaning]) => ({code: Number(code), meaning})),
        groups: groups.filter(([, group]) => group.length > 0).map(([title, group]) => ({flags: group.map(flag => ({...describeFlag(flag.name, flag), shared: true})), title})),
        kind: 'flags',
        summary: `Flags that every ${bin} command working against an instance accepts.`,
      }
      this.emit(document)
      return
    }

    this.log(`Flags that every ${bin} command working against an instance accepts.\n`)
    for (const [title, group] of groups) {
      const body = helper.flagList(group)
      if (body) this.log(`${this.section(title, body)}\n`)
    }

    this.log(`${this.section('EXIT CODES', exitCodes)}\nThe same in text and --json mode. With --json, a failure prints {"error": {code, message, suggestions, oclif: {exit}}} on stdout.\n`)

    this.log(`${this.section('HINTS', [
      ['hint: …', `After some results ${bin} prints a line on stderr naming a related command: what else exists for a table, the command built for a system table, the commands that follow a flow run.`],
      ['NEX_HINTS=0', 'Turns them off. stdout is never affected, with or without --json.'],
    ])}\n`)

    this.log(this.section('SEE ALSO', `${bin} policy status   what this invocation may change, and which setting decided\n${bin} auth list       the aliases --auth accepts, and the default`))
  }
}
