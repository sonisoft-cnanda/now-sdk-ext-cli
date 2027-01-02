import {type Command, CommandHelp} from '@oclif/core'

import {argumentsOf, deprecationOf, describeFlag} from './catalogue.js'
import {type CommandHelpDocument, guideModel, type HelpChild} from './document.js'

type CachedFlag = Command.Flag.Cached & {name: string}
type Section = ReturnType<CommandHelp['sections']>[number]

/** Global flags in the order the pointer line shows them; any other global flag follows. */
const GLOBAL_ORDER = ['auth', 'json', 'read-only', 'deny-write', 'deny-execute', 'elevate', 'log-level', 'log-file', 'log-dir', 'cred-store']

/** Colour codes, which oclif's theme may add to a usage line. */
const ANSI = new RegExp(`${String.fromCodePoint(27)}\\[[\\d;]*m`, 'g')
const strip = (text: string): string => text.replaceAll(ANSI, '')

/** A flag belongs to every command, not to this one. */
export function isGlobalFlag(flag: {helpGroup?: string; name?: string}): boolean {
  return flag.helpGroup === 'GLOBAL' || flag.name === 'auth'
}

/**
 * One command's help page.
 *
 * Three changes from oclif's page, all for a reader who is choosing a command, not browsing:
 *   - the guide comes first: what the command does to the instance, what to use it for, and what to use
 *     instead for the tasks brought to it by mistake;
 *   - the flags every command shares are one pointer line instead of a block that was half of every page;
 *   - the description is not repeated under the summary.
 */
export class NexCommandHelp extends CommandHelp {
  /** Usage without the shared flags, which were nine bracketed entries on every usage line. */
  protected defaultUsage(): string {
    const all = this.command.flags
    const allArgs = this.command.args
    // An argument that stands for a flag (`nex schema incident` for `--table incident`) is shown once, as the
    // argument. Listing both read as if both were needed.
    const mirrored = (this.command as {positionalFlags?: Record<string, boolean>}).positionalFlags ?? {}
    this.command.flags = Object.fromEntries(Object.entries(all ?? {}).filter(([name, flag]) => !(name in mirrored) && (!this.collapsed(all) || !isGlobalFlag({...flag, name}))))
    this.command.args = Object.fromEntries(Object.entries(allArgs ?? {}).map(([name, arg]) => [name, name in mirrored && all?.[name]?.required ? {...arg, required: true} : arg]))
    try {
      return super.defaultUsage()
    } finally {
      this.command.flags = all
      this.command.args = allArgs
    }
  }

  protected description(): string | undefined {
    const body = this.descriptionBody()
    return body ? this.wrap(this.render(body)) : undefined
  }

  /**
   * This page as a JSON document (`--help --json`). Made from what the text page is made from: the guide model,
   * the usage line this class renders, the flags, arguments and examples oclif holds. `subcommands` are the
   * entries the page lists below itself.
   */
  public document(subcommands: HelpChild[]): CommandHelpDocument {
    const {command} = this
    const guide = guideModel(command) ?? null
    const id = command.id.replaceAll(':', ' ')
    const usage = strip(this.render(this.usage())).split(/\n(?=\$ )/).map(line => line.replace(/^\$ /, '').replaceAll(/\s*\n\s*/g, ' ').trim())
    const examples = command.examples === undefined ? [] : Array.isArray(command.examples) ? command.examples : [command.examples]
    const doc: CommandHelpDocument = {
      arguments: argumentsOf(command),
      effect: guide?.effect ?? null,
      examples: examples.flatMap(example => typeof example === 'string'
        ? example.split('\n').map(line => this.render(line.trim()).replace(/^\$ /, '')).filter(Boolean).map(line => ({command: line}))
        : [{command: this.render(example.command.trim()).replace(/^\$ /, ''), ...(example.description ? {description: this.render(example.description)} : {})}]),
      flags: Object.entries(command.flags ?? {}).filter(([, flag]) => !flag.hidden).map(([name, flag]) => ({...describeFlag(name, flag), shared: isGlobalFlag({...flag, name})})),
      guide,
      hidden: Boolean(command.hidden),
      id,
      kind: 'command',
      subcommands,
      summary: (command.summary ?? command.description ?? '').split('\n')[0].trim(),
      usage,
    }
    const description = this.descriptionBody()
    if (description) doc.description = this.render(description)
    const deprecated = deprecationOf(command)
    if (deprecated) doc.deprecated = deprecated
    return doc
  }

  /**
   * Examples with each command on one line.
   *
   * oclif wraps a long example at the page width and joins the pieces with a backslash, also in the middle of a
   * quoted argument. Pasted into a shell, the space before the backslash and the indent of the next line land
   * inside the quotes: `--query "level=2^…@ago@ \` / `      15^ORDERBY…"` is a different query. An example is
   * there to be copied, so it is never broken.
   */
  protected examples(examples: Command.Example[] | string | string[] | undefined): string | undefined {
    const list = examples === undefined ? [] : Array.isArray(examples) ? examples : [examples]
    if (list.length === 0) return undefined
    return list.map(example => {
      if (typeof example === 'string') return example.split('\n').filter(Boolean).map(line => this.commandLine(line)).join('\n')
      return `${this.wrap(this.render(example.description), this.indentSpacing * 2)}\n\n  ${this.commandLine(example.command)}`
    }).join('\n\n')
  }

  /** The flags as oclif lists them, for `nex help flags`. */
  public flagList(flags: CachedFlag[]): [string, string | undefined][] | undefined {
    return this.flags(flags)
  }

  public generate(): string {
    const guide = guideModel(this.command)
    const body = super.generate()
    return guide ? `${guide.effectLine}\n\n${body}` : body
  }

  protected sections(): Section[] {
    const guide = guideModel(this.command)
    const {bin} = this.config
    const out: Section[] = []
    for (const section of super.sections()) {
      if (section.header === 'FLAGS') {
        if (guide) out.push(...this.guideSections(bin))
        out.push({generate: ({flags}, header) => this.flagSections(flags as CachedFlag[], header), header: 'FLAGS'})
        continue
      }

      out.push(section)
      if (section.header === 'EXAMPLES' && guide) {
        if (guide.output) out.push({generate: () => guide.output, header: 'OUTPUT (--json)'})
        if (guide.seeAlso.length > 0) out.push({generate: () => guide.seeAlso.map(name => `${bin} ${name}`).join(', '), header: 'SEE ALSO'})
      }
    }

    return out
  }

  /** Whether this command's shared flags are worth collapsing. The auth commands have one or two; they stay. */
  private collapsed(flags: Command.Loadable['flags'] | undefined): boolean {
    return Object.entries(flags ?? {}).filter(([name, flag]) => !flag.hidden && isGlobalFlag({...flag, name})).length > 2
  }

  /** An example line with its placeholders filled in, marked `$` when it is a command. */
  private commandLine(line: string): string {
    const text = this.render(line.trim())
    return text.startsWith(`${this.config.bin} `) ? `$ ${text}` : text
  }

  /** The description as the page shows it, before wrapping. */
  private descriptionBody(): string | undefined {
    const {description, summary} = this.command
    if (!description) return undefined
    // With a summary, the description is written not to repeat it. Without one, the page's first line IS the
    // description's first line, so it is not printed a second time here.
    const body = summary ? description : description.split('\n').slice(1).join('\n').trim()
    return body || undefined
  }

  private flagSections(flags: CachedFlag[], header: string): Array<{body: [string, string | undefined][] | string | undefined; header: string}> {
    if (!this.collapsed(this.command.flags)) {
      const {flagGroups, mainFlags} = this.groupFlags(flags)
      return [
        {body: this.flags(mainFlags), header},
        ...Object.entries(flagGroups).map(([name, group]) => ({body: this.flags(group), header: `${name.toUpperCase()} ${header}`})),
      ].filter(section => section.body)
    }

    const own = flags.filter(flag => !isGlobalFlag(flag))
    const shared = flags.filter(flag => isGlobalFlag(flag))
      .sort((a, b) => (GLOBAL_ORDER.indexOf(a.name) + 1 || 99) - (GLOBAL_ORDER.indexOf(b.name) + 1 || 99))
      .map(flag => flag.type === 'boolean' ? `--${flag.name}` : `--${flag.name} <${flag.name === 'auth' ? 'alias' : flag.name === 'elevate' ? 'role' : 'value'}>`)
    // Wrapped between flags, so that a flag and its value stay on one line.
    const lines: string[] = []
    for (const item of shared) {
      const last = lines.at(-1)
      if (last !== undefined && last.length + 2 + item.length <= this.opts.maxWidth - this.indentSpacing) lines[lines.length - 1] = `${last}  ${item}`
      else lines.push(item)
    }

    const pointer = `${lines.join('\n')}\n${this.config.bin} help flags describes them.`
    return [{body: this.flags(own), header}, {body: pointer, header: `GLOBAL ${header}`}].filter(section => section.body)
  }

  private guideSections(bin: string): Section[] {
    const guide = guideModel(this.command)!
    const out: Section[] = [{generate: () => guide.useFor.map(task => `- ${task}`).join('\n'), header: 'USE THIS FOR'}]
    if (guide.useInstead.length > 0) {
      out.push({generate: (_, header) => [{body: guide.useInstead.map(entry => [`${bin} ${entry.command}`, entry.for] as [string, string]), header}], header: 'USE INSTEAD'})
    }

    const routes = guide.workflows
    if (routes) {
      out.push({generate: () => routes.map(name => `${bin} skills ${name}`).join('\n'), header: 'WORKFLOWS'})
    }

    return out
  }
}
