import {type CommandGuide, type Effect, EFFECT_LINE, guideOf} from '../common/command-guide.js'
import {type CatalogueArgument, type CatalogueExample, type CatalogueFlag} from './catalogue.js'
import {type RootModel} from './root.js'
import {relatedWorkflows} from './workflows.js'

/**
 * The help pages as JSON documents: `nex --help --json`, `nex help flags --json`, `nex <topic> --help --json`, `nex <command> --help --json`
 * and `nex help <command> --json`. One document on stdout; the schema is schemas/help.schema.json.
 *
 * Each document is made from the data its text page is made from (the root model, the command's guide, the flags
 * and examples oclif holds), not by reading the text back.
 */

/** A command or topic one level below the page's subject. */
export interface HelpChild {
  effect?: Effect | null
  id: string
  kind: 'command' | 'topic'
  summary: string
}

export interface HelpFlag extends CatalogueFlag {
  /** A flag every command shares (`nex help flags`); the text page collapses these into one line. */
  shared: boolean
}

/** What a command's guide adds to its page, in the order the page shows it. */
export interface GuideModel {
  effect: Effect
  /** The line the page starts with. */
  effectLine: string
  keywords: string[]
  output?: string
  seeAlso: string[]
  useFor: string[]
  useInstead: Array<{command: string; for: string}>
  workflows?: string[]
}

export interface CommandHelpDocument {
  arguments: CatalogueArgument[]
  deprecated?: {to?: string}
  description?: string
  effect: Effect | null
  examples: CatalogueExample[]
  flags: HelpFlag[]
  guide: GuideModel | null
  hidden: boolean
  id: string
  kind: 'command'
  subcommands: HelpChild[]
  summary: string
  usage: string[]
}

export interface TopicHelpDocument {
  description?: string
  id: string
  kind: 'topic'
  subcommands: HelpChild[]
  summary: string
  usage: string[]
}

export type RootHelpDocument = RootModel & {
  /** Where the full catalogue is. */
  catalogue: string
  kind: 'root'
  subcommands: HelpChild[]
  summary: string
}

/** `nex help flags --json`: the shared flags, in the groups the text page shows, and the exit codes. */
export interface FlagsHelpDocument {
  exitCodes: Array<{code: number; meaning: string}>
  groups: Array<{flags: HelpFlag[]; title: string}>
  kind: 'flags'
  summary: string
}

export type HelpDocument = CommandHelpDocument | FlagsHelpDocument | RootHelpDocument | TopicHelpDocument

/** The guide part of a command page. The text page renders this; the JSON document carries it. */
export function guideModel(command: {id: string}): GuideModel | undefined {
  const guide: CommandGuide | undefined = guideOf(command)
  if (!guide) return undefined
  const names = relatedWorkflows(command.id).map(workflow => workflow.name)
  return {
    effect: guide.effect,
    effectLine: EFFECT_LINE[guide.effect],
    keywords: guide.keywords ?? [],
    ...(guide.output ? {output: guide.output} : {}),
    seeAlso: guide.seeAlso ?? [],
    useFor: guide.useFor,
    useInstead: guide.useInstead ?? [],
    ...(names.length > 0 ? {workflows: names} : {}),
  }
}

/** Whether a help request asked for JSON: `--json` or `-j` before any `--`. */
export function wantsJson(argv: string[]): boolean {
  for (const arg of argv) {
    if (arg === '--') return false
    if (arg === '--json' || arg === '-j') return true
  }

  return false
}

/** The help request without its JSON flag. */
export function withoutJson(argv: string[]): string[] {
  const end = argv.indexOf('--')
  return argv.filter((arg, index) => (end !== -1 && index > end) || (arg !== '--json' && arg !== '-j'))
}
