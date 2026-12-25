import {Errors} from '@oclif/core'

/**
 * Turning a usage error into something the caller can act on.
 *
 * oclif's own parse errors say what was wrong and stop: "Nonexistent flag: --tabel", or "Missing required flag
 * table", followed by "See more help with --help". A person reads the help next; an agent tries another guess.
 * These helpers add the nearest valid name, a one-line usage and a working example, so the error is enough on
 * its own.
 */

/** The parts of a command these helpers read. A command class and a manifest entry both fit. */
export interface UsageSource {
  args?: Record<string, {required?: boolean}>
  examples?: unknown
  flags?: Record<string, {char?: string; hidden?: boolean; required?: boolean; type?: string}>
  id?: string
  /** Arguments that stand for a flag of the same name (NexCommand.positionalsToFlags). */
  positionalFlags?: Record<string, boolean>
}

const HELP_SUFFIX = '\nSee more help with --help'

/** Edit distance, for "did you mean". */
export function distance(a: string, b: string): number {
  const row = Array.from({length: b.length + 1}, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const current = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1))
      previous = current
    }
  }

  return row[b.length]
}

/**
 * The candidates closest to `input`, nearest first. A candidate counts when it is within a third of the input's
 * length (at least one edit, at most `maxEdits`), or when one contains the other.
 */
export function nearest(input: string, candidates: Iterable<string>, limit = 3, maxEdits = 3): string[] {
  const wanted = input.toLowerCase()
  const allowed = Math.min(maxEdits, Math.max(1, Math.ceil(wanted.length / 3)))
  const scored: Array<[number, string]> = []
  for (const candidate of candidates) {
    const name = candidate.toLowerCase()
    const edits = distance(wanted, name)
    if (edits <= allowed) scored.push([edits, candidate])
    else if (wanted.length >= 3 && (name.includes(wanted) || wanted.includes(name))) scored.push([allowed + 1, candidate])
  }

  return scored.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).slice(0, limit).map(([, name]) => name)
}

/** `nex query --table <value> [flags]`: the command, its arguments and its required flags. */
export function usageLine(bin: string, command: UsageSource): string {
  const words = [bin, ...(command.id ?? '').split(':').filter(Boolean)]
  // An argument that stands for a flag is shown once, as the argument: `nex schema <table>`.
  const mirrored = command.positionalFlags ?? {}
  for (const [name, arg] of Object.entries(command.args ?? {})) {
    const required = arg.required || (name in mirrored && command.flags?.[name]?.required)
    words.push(required ? `<${name}>` : `[${name}]`)
  }

  let optional = false
  for (const [name, flag] of Object.entries(command.flags ?? {})) {
    if (flag.hidden || name in mirrored) continue
    if (!flag.required) { optional = true; continue }
    words.push(flag.type === 'boolean' ? `--${name}` : `--${name} <value>`)
  }

  if (optional) words.push('[flags]')
  return words.join(' ')
}

/** The command's first example, with oclif's placeholders filled in. */
export function firstExample(bin: string, command: UsageSource): string | undefined {
  const examples = Array.isArray(command.examples) ? command.examples : command.examples ? [command.examples] : []
  const first = examples[0] as string | undefined | {command?: string}
  const text = typeof first === 'string' ? first : first?.command
  if (!text) return undefined
  return text
    .replaceAll('<%= config.bin %>', bin)
    .replaceAll('<%= command.id %>', (command.id ?? '').replaceAll(':', ' '))
    .split('\n').map(line => line.trim()).find(line => line.startsWith(`${bin} `))
}

type ParseError = Error & {args?: string[]; flags?: string[]; parse?: unknown; showHelp?: boolean; suggestions?: string[]}

/**
 * A flag whose value its own parser refused: `--limit abc`, or a number outside `min` and `max`. oclif rethrows
 * the flag's error with this prefix and without the `parse` property its other parse errors carry, so it was
 * taken for a failure of the command and left with exit code 1.
 */
const FLAG_VALUE = /^Parsing --([\w-]+) \n\t/

/**
 * What oclif's parser refuses while it reads the words, before it builds a parse error: a flag without its value,
 * and one given twice. They are plain CLIErrors, told apart from a command's own only by their wording.
 */
const FLAG_USE = /^Flag --[\w-]+ (?:can only be specified once|can only be read from stdin|expects one of these values|expects a value)/

/** Whether this is one of oclif's parse errors. Their classes are not exported, so they are recognised by shape. */
export function isUsageError(error: unknown): error is ParseError {
  return error instanceof Errors.CLIError && ('parse' in error || FLAG_VALUE.test(error.message) || FLAG_USE.test(error.message))
}

/**
 * Add the nearest flag, the usage line and an example to an oclif parse error, in place.
 *
 * Also turns off oclif's own follow-up, which prints the command's whole flag list (global flags included) after
 * "Nonexistent flag" and "Unexpected argument": forty lines where two are needed.
 */
export function explainUsageError(error: unknown, bin: string, command: UsageSource): boolean {
  if (!isUsageError(error)) return false
  const id = (command.id ?? '').replaceAll(':', ' ')
  const flags = command.flags ?? {}
  const names = Object.entries(flags).filter(([, flag]) => !flag.hidden).map(([name]) => name)
  const suggestions: string[] = []

  for (const unknown of error.flags ?? []) {
    const bare = unknown.replace(/^-+/, '').split('=')[0]
    const close = nearest(bare, names, 2)
    if (close.length > 0) suggestions.push(`${unknown} is not a flag of this command. Did you mean ${close.map(name => `--${name}`).join(' or ')}?`)
  }

  // `nex schema incident` reaches here only when the command takes no subcommand of that name and is strict.
  const stray = error.args ?? []
  if (stray.length > 0 && Object.keys(command.args ?? {}).length === 0) {
    const required = Object.entries(flags).filter(([, flag]) => flag.required && flag.type !== 'boolean').map(([name]) => name)
    suggestions.push(required.length === 1 && stray.length === 1
      ? `This command takes no positional arguments. Did you mean: ${bin} ${id} --${required[0]} ${stray[0]}`
      : 'This command takes no positional arguments; pass values with flags.')
  }

  suggestions.push(`Usage: ${usageLine(bin, command)}`)
  const example = firstExample(bin, command)
  if (example) suggestions.push(`Example: ${example}`)
  suggestions.push(`All flags: ${bin} ${id} --help`)

  // "Parsing --limit \n\tExpected an integer but received: abc" reads as one sentence about the flag. The message
  // is what told this error from a failure, so once it is rewritten the error is marked: the exit code is worked
  // out after this, and without the mark it was 1 again.
  if (FLAG_VALUE.test(error.message)) (error as {nexUsage?: boolean}).nexUsage = true
  error.message = error.message.replace(HELP_SUFFIX, '').replace(FLAG_VALUE, (_match, flag: string) => `The value of --${flag} was not accepted. `)
  error.suggestions = [...(error.suggestions ?? []), ...suggestions]
  error.showHelp = false
  return true
}
