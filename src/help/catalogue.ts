import type {Command} from '@oclif/core'

import {type CommandGuide, type Effect, EFFECT_LINE, guideOf} from '../common/command-guide.js'
import {nearest, usageLine} from '../common/usage-errors.js'
import {isGlobalFlag} from './command-help.js'
import {covers, type MapSection, TASK_MAP} from './task-map.js'
import {workflowSearch} from './workflows.js'

/**
 * The catalogue of nex's commands, for `nex commands`.
 *
 * Built from oclif's command list (`config.commands`), never from the command classes: in a packed install that
 * list is read from oclif.manifest.json, which carries every static a command declares, its guide included. In a
 * development tree oclif has already imported the classes to build the same list. Either way nothing here calls
 * `load()`.
 *
 * oclif's help rewrites `command.id` in place to the spaced form when it renders a page, so an entry in
 * `config.commands` may hold `update-set:use` or `update-set use` depending on what ran before. Ids are normalised
 * here, on the way in, and always printed with spaces.
 */

/** The effect values a guide declares, in the order the help explains them. */
export const EFFECTS = Object.keys(EFFECT_LINE).sort() as Effect[]

export interface CatalogueFlag {
  char?: string
  default?: unknown
  description?: string
  multiple?: boolean
  name: string
  options?: string[]
  required: boolean
  type: 'boolean' | 'option'
}

export interface CatalogueArgument {
  description?: string
  name: string
  options?: string[]
  required: boolean
}

export interface CatalogueExample {
  command: string
  description?: string
}

export interface CatalogueEntry {
  arguments: CatalogueArgument[]
  /** Set when the command is deprecated: what to use instead, when it says. */
  deprecated?: {to?: string}
  effect: Effect | null
  examples: CatalogueExample[]
  /** This command's own flags. The flags every command shares are named in sharedFlags and described once. */
  flags: CatalogueFlag[]
  /** The root help section (task map) the command is listed under. */
  group: null | string
  hidden: boolean
  id: string
  keywords: string[]
  output?: string
  seeAlso: string[]
  sharedFlags: string[]
  summary: string
  usage: string
  useFor: string[]
  useInstead: Array<{command: string; for: string}>
}

/** `update-set:use` or `update-set use`, as oclif may have left it, in the form nex prints. */
export const spacedId = (id: string): string => id.replaceAll(':', ' ')
/** The form oclif looks commands up by and the task map is written in. */
export const colonId = (id: string): string => id.replaceAll(' ', ':')

type Loadable = Command.Cached & {guide?: CommandGuide; positionalFlags?: Record<string, boolean>}

function render(text: string, bin: string, id: string): string {
  return text.replaceAll(/<%=\s*config\.bin\s*%>/g, bin).replaceAll(/<%=\s*command\.id\s*%>/g, spacedId(id))
}

function examplesOf(command: Loadable, bin: string): CatalogueExample[] {
  const raw = command.examples === undefined ? [] : Array.isArray(command.examples) ? command.examples : [command.examples]
  return raw.flatMap((example): CatalogueExample[] => {
    if (typeof example === 'string') {
      return example.split('\n').map(line => render(line.trim(), bin, command.id).replace(/^\$ /, '')).filter(Boolean).map(line => ({command: line}))
    }

    const description = example.description ? render(example.description, bin, command.id) : undefined
    return [{command: render(example.command.trim(), bin, command.id).replace(/^\$ /, ''), ...(description ? {description} : {})}]
  })
}

/** A flag as the catalogue and the help document describe it. */
export function describeFlag(name: string, flag: Command.Flag.Cached): CatalogueFlag {
  const out: CatalogueFlag = {name, required: Boolean(flag.required), type: flag.type === 'boolean' ? 'boolean' : 'option'}
  if (flag.char) out.char = flag.char
  const description = flag.summary ?? flag.description
  if (description) out.description = description
  if (flag.type === 'option') {
    if (flag.options?.length) out.options = [...flag.options]
    if (flag.multiple) out.multiple = true
  }

  if (flag.default !== undefined && typeof flag.default !== 'function') out.default = flag.default
  return out
}

/** A command's arguments as the catalogue and the help document describe them. */
export function argumentsOf(command: Command.Cached): CatalogueArgument[] {
  const mirrored = (command as Loadable).positionalFlags ?? {}
  return Object.entries(command.args ?? {}).filter(([, arg]) => !arg.hidden).map(([name, arg]) => ({
    name,
    // An argument that stands for a required flag (`nex schema incident`) is required in one of its two forms.
    required: Boolean(arg.required || (name in mirrored && command.flags?.[name]?.required)),
    ...(arg.description ? {description: arg.description} : {}),
    ...(arg.options?.length ? {options: [...arg.options]} : {}),
  }))
}

/** Whether a command is deprecated, and what it names instead. */
export function deprecationOf(command: Command.Cached): undefined | {to?: string} {
  if (command.state !== 'deprecated' && !command.deprecationOptions) return undefined
  return command.deprecationOptions?.to ? {to: command.deprecationOptions.to} : {}
}

/** The section of the root help a command is listed under. */
export function groupOf(id: string, map: MapSection[] = TASK_MAP): null | string {
  const colon = colonId(id)
  return map.find(section => section.rows.some(row => row.ids.some(pattern => covers(pattern, colon))))?.title ?? null
}

/** One command's catalogue entry. Reads only what config.commands carries; the class is not loaded. */
export function catalogueEntry(command: Loadable, bin: string): CatalogueEntry {
  const id = spacedId(command.id)
  const guide = guideOf(command)
  const flags = Object.entries(command.flags ?? {}).filter(([, flag]) => !flag.hidden)
  const entry: CatalogueEntry = {
    arguments: argumentsOf(command),
    effect: guide?.effect ?? null,
    examples: examplesOf(command, bin),
    flags: flags.filter(([name, flag]) => !isGlobalFlag({...flag, name})).map(([name, flag]) => describeFlag(name, flag)),
    group: groupOf(command.id),
    hidden: Boolean(command.hidden),
    id,
    keywords: guide?.keywords ?? [],
    seeAlso: guide?.seeAlso ?? [],
    sharedFlags: flags.filter(([name, flag]) => isGlobalFlag({...flag, name})).map(([name]) => name),
    summary: (command.summary ?? command.description ?? '').split('\n')[0].trim(),
    usage: usageLine(bin, {...command, id: colonId(command.id)}),
    useFor: guide?.useFor ?? [],
    useInstead: guide?.useInstead ?? [],
  }
  if (guide?.output) entry.output = guide.output
  const deprecated = deprecationOf(command)
  if (deprecated) entry.deprecated = deprecated
  return entry
}

export interface Catalogue {
  /** Every entry of this CLI, hidden and deprecated ones included, sorted by id. */
  entries: CatalogueEntry[]
  /** Top-level commands that plugins add (help, plugins, autocomplete). */
  plugins: string[]
  /** The flags every command working against an instance shares, described once. */
  sharedFlags: CatalogueFlag[]
}

/** The catalogue of `commands` (oclif's config.commands); `own` is the CLI's plugin name. */
export function buildCatalogue(commands: Command.Loadable[], options: {bin: string; own: string}): Catalogue {
  const seen = new Set<string>()
  const entries: CatalogueEntry[] = []
  const plugins = new Set<string>()
  let sharedSource: Command.Loadable | undefined
  let sharedCount = -1
  for (const command of commands) {
    const id = spacedId(command.id)
    if (command.pluginName !== options.own) {
      if (!command.hidden && !id.includes(' ')) plugins.add(id)
      continue
    }

    if (seen.has(id)) continue
    seen.add(id)
    entries.push(catalogueEntry(command, options.bin))
    const count = Object.entries(command.flags ?? {}).filter(([name, flag]) => !flag.hidden && isGlobalFlag({...flag, name})).length
    if (count > sharedCount) {
      sharedCount = count
      sharedSource = command
    }
  }

  const sharedFlags = Object.entries(sharedSource?.flags ?? {})
    .filter(([name, flag]) => !flag.hidden && isGlobalFlag({...flag, name}))
    .map(([name, flag]) => describeFlag(name, flag))
    .sort((a, b) => a.name.localeCompare(b.name))
  return {entries: entries.sort((a, b) => a.id.localeCompare(b.id)), plugins: [...plugins].sort(), sharedFlags}
}

/** Lower case, with `-` and `_` read as spaces: `update-set` finds `update set use`, `list_layout` finds `list-layout`. */
const fold = (text: string): string => text.toLowerCase().replaceAll(/[-_]+/g, ' ').replaceAll(/\s+/g, ' ').trim()

interface Score {
  exact: number
  keywordAt: number
  prefix: number
  tier: number
}

/** How well an entry matches one needle, or undefined when it does not. */
function scoreOf(entry: CatalogueEntry, needle: string): Score | undefined {
  const id = fold(entry.id)
  if (id.includes(needle)) return {exact: id === needle ? 0 : 1, keywordAt: 0, prefix: id.startsWith(needle) ? 0 : 1, tier: 0}
  const keywords = entry.keywords.map(keyword => fold(keyword))
  const keywordAt = keywords.findIndex(keyword => keyword.includes(needle))
  if (keywordAt !== -1) return {exact: keywords.includes(needle) ? 0 : 1, keywordAt: keywords.includes(needle) ? keywords.indexOf(needle) : keywordAt, prefix: 1, tier: 1}
  if ([entry.summary, ...entry.useFor].some(text => fold(text).includes(needle))) return {exact: 1, keywordAt: 0, prefix: 1, tier: 2}
  return undefined
}

/**
 * The entries that match `text`, best first.
 *
 * The text is looked for as a phrase in the id, the guide keywords, the summary and the useFor lines, ignoring
 * case. A match in the id ranks first, then a keyword, then the rest. Within the id tier an exact id comes first,
 * then ids that start with the text, shorter first. Within the keyword tier an exact keyword comes before one that
 * only contains the text, and a command that lists the keyword earlier comes first: a guide lists what the command
 * is most about first. When no entry holds the phrase, entries holding every word of it follow, ranked after.
 */
export function searchCatalogue(entries: CatalogueEntry[], text: string): CatalogueEntry[] {
  const phrase = fold(text)
  if (!phrase) return entries
  const words = phrase.split(' ')
  const scored: Array<[Score, CatalogueEntry]> = []
  for (const entry of entries) {
    const score = scoreOf(entry, phrase)
    if (score) {
      scored.push([score, entry])
      continue
    }

    if (words.length > 1) {
      const each = words.map(word => scoreOf(entry, word))
      if (each.every(Boolean)) scored.push([{exact: 1, keywordAt: 0, prefix: 1, tier: 3 + Math.max(...each.map(one => one!.tier))}, entry])
    }
  }

  return scored.sort(([a, x], [b, y]) =>
    a.tier - b.tier || a.exact - b.exact || a.prefix - b.prefix || a.keywordAt - b.keywordAt
    || (a.tier === 0 ? x.id.length - y.id.length : 0) || x.id.localeCompare(y.id)).map(([, entry]) => entry)
}

/** The ids closest to a text that matched nothing: by spelling of the id or of a keyword. */
export function closestIds(entries: CatalogueEntry[], text: string, limit = 3): string[] {
  const phrase = fold(text)
  const byId = nearest(phrase, entries.map(entry => entry.id), limit)
  const byLastWord = nearest(phrase, entries.map(entry => entry.id.split(' ').at(-1)!), limit)
    .flatMap(word => entries.filter(entry => entry.id.split(' ').at(-1) === word).map(entry => entry.id))
  const keywordOwners = new Map<string, string[]>()
  for (const entry of entries) for (const keyword of entry.keywords) keywordOwners.set(fold(keyword), [...(keywordOwners.get(fold(keyword)) ?? []), entry.id])
  const byKeyword = nearest(phrase, keywordOwners.keys(), limit).flatMap(keyword => keywordOwners.get(keyword) ?? [])
  return [...new Set([...byId, ...byKeyword, ...byLastWord])].slice(0, limit)
}

export interface CatalogueQuery {
  /** Include hidden and deprecated commands. */
  all?: boolean
  effects?: Effect[]
  search?: string
}

export interface CatalogueResult {
  /** Set when a search matched nothing: the ids closest to it. */
  closest?: string[]
  commands: CatalogueEntry[]
  count: number
  effect?: Effect[]
  plugins: string[]
  search?: string
  sharedFlags: CatalogueFlag[]
  /** Commands listed with no filter: what count is out of. */
  total: number
  /** Exact workflow names for the local skills match, never extra command rows. */
  workflows?: string[]
}

/** Apply `nex commands`' flags to the catalogue. */
export function queryCatalogue(catalogue: Catalogue, query: CatalogueQuery): CatalogueResult {
  const visible = catalogue.entries.filter(entry => query.all || (!entry.hidden && !entry.deprecated))
  const effects = query.effects?.length ? query.effects : undefined
  const filtered = effects ? visible.filter(entry => entry.effect !== null && effects.includes(entry.effect)) : visible
  const search = query.search?.trim() || undefined
  const commands = search ? searchCatalogue(filtered, search) : filtered
  const result: CatalogueResult = {commands, count: commands.length, plugins: catalogue.plugins, sharedFlags: catalogue.sharedFlags, total: visible.length}
  if (effects) result.effect = effects
  if (search) {
    result.search = search
    if (commands.some(entry => entry.id === 'skills')) {
      const phrase = fold(search)
      const names = Object.keys(workflowSearch).filter(name => workflowSearch[name].includes(phrase))
      if (names.length > 0) result.workflows = names
    }
  }

  if (search && commands.length === 0) result.closest = closestIds(filtered.length > 0 ? filtered : visible, search)
  return result
}

function searchSummary(entry: CatalogueEntry, bin: string, names?: string[]): string {
  if (entry.id !== 'skills' || !names?.length) return entry.summary
  return names.map(name => `${bin} skills ${name}`).join(', ')
}

/** `nex commands` as text: one line per command, then the plugins' commands. */
export function renderCatalogue(result: CatalogueResult, bin: string): string {
  const filters = [result.effect ? `with effect ${result.effect.join(' or ')}` : ''].filter(Boolean).join(' ')
  if (result.count === 0) {
    const what = result.search ? `matches "${result.search}"` : 'is listed'
    const lines = [`No command ${what}${filters ? ` ${filters}` : ''}.`]
    lines.push(result.closest?.length ? `Closest: ${result.closest.map(id => `${bin} ${id}`).join(', ')}.` : `${bin} commands lists them all.`)
    return lines.join('\n')
  }

  const head = result.search
    ? `${result.count} of ${result.total} commands match "${result.search}"${filters ? ` ${filters}` : ''}, best first.`
    : filters
      ? `${result.count} of ${result.total} commands ${filters}.`
      : `${result.count} commands: name, what it may change, summary. ${bin} <command> --help shows one.`
  const width = Math.min(30, Math.max(...result.commands.map(entry => entry.id.length)))
  const lines = [head]
  for (const entry of result.commands) {
    const marks = [entry.hidden ? 'hidden' : '', entry.deprecated ? (entry.deprecated.to ? `deprecated, use ${bin} ${entry.deprecated.to}` : 'deprecated') : ''].filter(Boolean)
    const text = searchSummary(entry, bin, result.workflows)
    const summary = marks.length > 0 ? `[${marks.join('; ')}] ${text}` : text
    lines.push(`  ${entry.id.padEnd(width)}  ${(entry.effect ?? '-').padEnd(7)}  ${summary}`.trimEnd())
  }

  if (!result.search && !result.effect && result.plugins.length > 0) lines.push(`Also, from plugins: ${result.plugins.map(id => `${bin} ${id}`).join(', ')}.`)
  return lines.join('\n')
}
