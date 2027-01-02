import {Command, Flags} from '@oclif/core'

import {type CommandGuide, type Effect} from '../common/command-guide.js'
import {explainUsageError, isUsageError, type UsageSource} from '../common/usage-errors.js'
import {buildCatalogue, type CatalogueResult, EFFECTS, queryCatalogue, renderCatalogue} from '../help/catalogue.js'

/** Properties of an error that are for oclif, not for the caller. */
const INTERNAL = new Set(['nexUsage', 'parse', 'showHelp'])

/**
 * `nex commands`: every command on one line, from the metadata oclif already holds (config.commands, read from
 * oclif.manifest.json in a packed install). No command class is loaded, no credential is looked for and no
 * instance is contacted, so it works before `nex auth add` and with no credential store at all.
 *
 * Extends oclif's Command, not NexCommand: NexCommand's exit-code table imports core (isPolicyRefusal), which
 * costs about 0.7 s to load and would put this command at 0.9 s instead of 0.1 s. The only way this command
 * fails is a command line the parser refuses, so its catch does NexCommand's part of that here: the usage hint,
 * exit 2 in text and --json mode, and no parser internals in the --json error.
 */
export default class Commands extends Command {
  static description =
    'Lists this CLI\'s commands from the metadata each one carries. It needs no credential and contacts no instance.\n\n' +
    'Text: one line per command, alphabetical: its name, what it may change (read, write, execute: runs code or ' +
    'automation on the instance, mixed: depends on its flags, local: this machine only), and its summary. Hidden ' +
    'and deprecated commands are left out; --all lists them, marked. Commands that plugins add (help, plugins, ' +
    'autocomplete) are named on the last line.\n\n' +
    '--search looks for the text, ignoring case, in each command\'s name, summary, keywords and the tasks it is for, ' +
    'and ranks the matches: a match in the name first, then a keyword, then the rest. When nothing matches it says ' +
    'so, names the closest commands and still exits 0. --effect keeps the commands with that effect.\n\n' +
    '--json returns the catalogue: for each command its id (with spaces), summary, effect, the root help section it ' +
    'is under (group), useFor, useInstead, seeAlso, keywords, usage, its own flags, arguments and examples. The ' +
    'flags every command shares are described once, in sharedFlags. Exact workflow searches also return workflows: names to open with nex skills NAME.'
  static enableJsonFlag = true
  static examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --search columns',
    '<%= config.bin %> <%= command.id %> --effect read --search "update set"',
    '<%= config.bin %> <%= command.id %> --json',
  ]
  static flags = {
    all: Flags.boolean({description: 'Include hidden and deprecated commands, marked as such.'}),
    effect: Flags.string({
      description: `Only commands with this effect: ${EFFECTS.join(', ')}. Repeat the flag for more than one.`,
      multiple: true,
      options: EFFECTS,
    }),
    search: Flags.string({description: 'Text to look for in command names, summaries, keywords and the tasks each is for. Best match first.'}),
  }
  static guide: CommandGuide = {
    effect: 'local',
    keywords: ['list commands', 'all commands', 'catalogue', 'catalog', 'index', 'which command', 'find a command', 'discover'],
    output: '{count, total, search, effect[], closest[], workflows?[], commands[{id, summary, effect, group, useFor[], useInstead[], seeAlso[], keywords[], usage, flags[], arguments[], examples[]}], sharedFlags[], plugins[]}',
    useFor: [
      'which command does a task, found by a word in its name or keywords',
      'every command and what it may change, one line each',
      'the whole command catalogue with flags and examples, as JSON',
    ],
  }
  static summary = 'List every command on one line with what it may change; --search finds one by task.'

  protected async catch(error: Error & {oclif?: {exit?: number}}): Promise<unknown> {
    if ((error as {code?: string}).code !== 'EEXIT') {
      explainUsageError(error, this.config.bin, this.ctor as unknown as UsageSource)
      const exit = isUsageError(error) ? 2 : 1
      error.oclif = {...error.oclif, exit}
      if (this.jsonEnabled()) process.exitCode = exit
    }

    return super.catch(error)
  }

  public async run(): Promise<CatalogueResult> {
    const {flags} = await this.parse(Commands)
    const catalogue = buildCatalogue(this.config.commands, {bin: this.config.bin, own: this.config.name})
    const result = queryCatalogue(catalogue, {all: flags.all, effects: flags.effect as Effect[] | undefined, search: flags.search})
    this.log(renderCatalogue(result, this.config.bin))
    return result
  }

  /** The --json error document, without the parser's input (its whole config). */
  protected toErrorJson(err: unknown): unknown {
    const document = super.toErrorJson(err) as {error?: Record<string, unknown>}
    if (document?.error && typeof document.error === 'object') {
      const error = Object.fromEntries(Object.entries(document.error).filter(([key]) => !INTERNAL.has(key)))
      return {...document, error}
    }

    return document
  }
}
