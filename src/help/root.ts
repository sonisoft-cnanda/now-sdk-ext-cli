import {INTRO, type MapSection, NOTES, TASK_MAP, unmapped} from './task-map.js'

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

/**
 * The root help page.
 *
 * `own` are this CLI's commands; they are checked against the task map so that one no row covers is still
 * listed. `extra` are commands that plugins add (shell completion, plugin management).
 */
export function renderRoot(options: {bin: string; extra: RootCommand[]; map?: MapSection[]; own: RootCommand[]; version: string; width: number}): string {
  const {bin, extra, own, version, width} = options
  const map = options.map ?? TASK_MAP
  const out: string[] = [...wrap(`${bin}: ${INTRO}`, width), '']

  out.push(
    'USAGE',
    `  $ ${bin} <command> [flags]`,
    `  $ ${bin} <command> --help    flags and examples for one command`,
    `  $ ${bin} help flags          flags every command takes: --auth, --json …`,
    '',
    ...NOTES.flatMap(note => wrap(note, width)),
  )

  for (const section of map) {
    out.push('', section.tag ? `${section.title} (${section.tag})` : section.title)
    for (const entry of section.rows) out.push(...row(entry.label, entry.text, width))
  }

  // A command the map does not place yet is never dropped: it is listed here until someone gives it a row.
  const visible = own.filter(command => !command.hidden)
  const missing = new Set(unmapped(visible.map(command => command.id), map))
  if (missing.size > 0) {
    out.push('', 'MORE COMMANDS')
    for (const command of visible.filter(candidate => missing.has(candidate.id))) {
      out.push(...row(command.id.replaceAll(':', ' '), command.summary ?? '', width))
    }
  }

  const others = extra.filter(command => !command.hidden && !command.id.includes(':')).map(command => `${bin} ${command.id}`).sort()
  out.push('', ...wrap(`${bin} ${version}${others.length > 0 ? `. Also: ${others.join(', ')}.` : ''}`, width))
  return out.join('\n')
}
