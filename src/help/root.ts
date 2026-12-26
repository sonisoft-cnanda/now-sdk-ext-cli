import {covers, INTRO, type MapSection, NOTES, TASK_MAP, unmapped} from './task-map.js'

/** A command as the root help needs it. */
export interface RootCommand {
  hidden?: boolean
  id: string
  summary?: string
}

const LABEL_WIDTH = 30

function wrap(text: string, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line)
      line = word
    } else {
      line = line ? `${line} ${word}` : word
    }
  }

  if (line) lines.push(line)
  return lines
}

/** One row: the label, then its text in a column, wrapped under itself. A long label takes a line of its own. */
function row(label: string, text: string, width: number): string[] {
  const column = 2 + LABEL_WIDTH
  const lines = wrap(text, Math.max(20, width - column))
  if (label.length > LABEL_WIDTH - 2) {
    // A long label keeps its text beside it when the two fit on one line, and otherwise takes a line of its own.
    if (2 + label.length + 2 + text.length <= width) return [`  ${label}  ${text}`]
    return [`  ${label}`, ...lines.map(line => ' '.repeat(column) + line)]
  }

  return lines.map((line, index) => (index === 0 ? `  ${label.padEnd(LABEL_WIDTH)}` : ' '.repeat(column)) + line)
}

/** A USAGE line: what to type, and what it gives. */
export interface UsageLine {
  command: string
  text?: string
}

/** The root help as data. The text page and `nex --help --json` are both made from this. */
export interface RootModel {
  /** Top-level commands that plugins add: `nex plugins`. */
  also: string[]
  bin: string
  intro: string
  /** Commands no row covers, listed so that nothing is unreachable. Empty when the map is complete. */
  more: Array<{id: string; summary: string}>
  notes: string[]
  sections: Array<{
    rows: Array<{
      /** The commands the row covers, as typed (spaced ids). */
      commands: string[]
      label: string
      text: string
    }>
    tag?: string
    title: string
  }>
  usage: UsageLine[]
  version: string
}

/**
 * The root help's content.
 *
 * `own` are this CLI's commands; they are checked against the task map so that one no row covers is still
 * listed. `extra` are commands that plugins add (shell completion, plugin management).
 */
export function rootModel(options: {bin: string; extra: RootCommand[]; map?: MapSection[]; own: RootCommand[]; version: string}): RootModel {
  const {bin, extra, own, version} = options
  const map = options.map ?? TASK_MAP
  const visible = own.filter(command => !command.hidden)
  const missing = new Set(unmapped(visible.map(command => command.id), map))
  return {
    also: extra.filter(command => !command.hidden && !command.id.includes(':')).map(command => `${bin} ${command.id}`).sort(),
    bin,
    intro: INTRO,
    more: visible.filter(candidate => missing.has(candidate.id)).map(command => ({id: command.id.replaceAll(':', ' '), summary: command.summary ?? ''})),
    notes: NOTES,
    sections: map.map(section => ({
      rows: section.rows.map(entry => ({
        commands: visible.filter(command => entry.ids.some(pattern => covers(pattern, command.id))).map(command => command.id.replaceAll(':', ' ')),
        label: entry.label,
        text: entry.text,
      })),
      ...(section.tag ? {tag: section.tag} : {}),
      title: section.title,
    })),
    usage: [
      {command: `${bin} <command> [flags]`},
      {command: `${bin} <command> --help`, text: 'flags and examples for one command'},
      {command: `${bin} help flags`, text: 'flags every command takes: --auth, --json …'},
      {command: `${bin} commands`, text: 'every command on one line; --search finds one'},
    ],
    version,
  }
}

/** The root help page, as text. */
export function renderRoot(options: {bin: string; extra: RootCommand[]; map?: MapSection[]; own: RootCommand[]; version: string; width: number}): string {
  const {width} = options
  const model = rootModel(options)
  const out: string[] = [...wrap(`${model.bin}: ${model.intro}`, width), '']

  out.push(
    'USAGE',
    ...model.usage.map(line => (line.text ? `  $ ${line.command.padEnd(24)}${line.text}` : `  $ ${line.command}`)),
    '',
    ...model.notes.flatMap(note => wrap(note, width)),
  )

  for (const section of model.sections) {
    out.push('', section.tag ? `${section.title} (${section.tag})` : section.title)
    for (const entry of section.rows) out.push(...row(entry.label, entry.text, width))
  }

  // A command the map does not place yet is never dropped: it is listed here until someone gives it a row.
  if (model.more.length > 0) {
    out.push('', 'MORE COMMANDS')
    for (const command of model.more) out.push(...row(command.id, command.summary, width))
  }

  const {also} = model
  out.push('', ...wrap(`${model.bin} ${model.version}${also.length > 0 ? `. Also: ${also.join(', ')}.` : ''}`, width))
  return out.join('\n')
}
