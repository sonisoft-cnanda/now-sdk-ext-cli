import {type Command, Errors, type Hook} from '@oclif/core'

import {nearest, usageLine, type UsageSource} from '../common/usage-errors.js'

/**
 * What to print when the words after `nex` name no command.
 *
 * oclif's default is one line, `command schema:incident not found`: a colon form that appears nowhere else, and
 * nothing to act on. @oclif/plugin-not-found is no better without a terminal, where it prints no suggestion at
 * all (it only offers one inside an interactive prompt).
 *
 * The suggestion is printed, never run, and the exit code stays 2.
 */

type Loadable = Command.Loadable & {guide?: {keywords?: string[]}}

const spaced = (id: string): string => id.replaceAll(':', ' ')

/** The lines to print under "Try this", for the words typed. Exported for tests. */
export function suggestionsFor(words: string[], commands: Loadable[], bin: string): string[] {
  const visible = commands.filter(command => !command.hidden)
  const byId = new Map(visible.map(command => [command.id, command]))
  const suggestions: string[] = []

  // A real command followed by a word that is not one of its subcommands. Most often a positional argument where
  // the command wants a flag: `nex schema incident`.
  for (let length = words.length - 1; length > 0; length--) {
    const prefix = words.slice(0, length).join(':')
    const command = byId.get(prefix)
    const children = [...new Set(visible.filter(other => other.id.startsWith(`${prefix}:`)).map(other => other.id.slice(prefix.length + 1).split(':')[0]))]
    if (!command && children.length === 0) continue
    const rest = words.slice(length)
    const close = nearest(rest[0], children, 2)
    if (close.length > 0) {
      for (const name of close) suggestions.push(`Did you mean: ${bin} ${spaced(prefix)} ${name}`)
    } else if (command) {
      const required = Object.entries(command.flags ?? {}).filter(([, flag]) => flag.required && flag.type !== 'boolean').map(([name]) => name)
      if (Object.keys(command.args ?? {}).length === 0 && required.length === 1 && rest.length === 1) {
        suggestions.push(`"${rest[0]}" is not a subcommand, and ${bin} ${spaced(prefix)} takes no positional arguments. Did you mean: ${bin} ${spaced(prefix)} --${required[0]} ${rest[0]}`)
      }

      suggestions.push(`Usage: ${usageLine(bin, command as unknown as UsageSource)}`)
    }

    if (children.length > 0) suggestions.push(`Commands under ${bin} ${spaced(prefix)}: ${children.sort().join(', ')}`)
    return suggestions
  }

  // No prefix matched: look for the nearest command names, then for commands whose last word or keywords match.
  const typed = words.join(' ')
  const names = visible.map(command => spaced(command.id))
  // Two edits at most on a whole name: at three, `table list` is "near" `acl list`.
  const found = new Set(nearest(typed, names, 3, 2))
  for (const word of words) {
    for (const command of visible) {
      if (found.size >= 5) break
      // A lone word may be the last word of a command (`nex columns`). With several words that match is noise:
      // `nex table list` would name every `list` command.
      const lastWord = words.length === 1 && command.id.split(':').at(-1) === word
      if (lastWord || (command.guide?.keywords ?? []).includes(word.toLowerCase())) found.add(spaced(command.id))
    }
  }

  for (const name of found) suggestions.push(`Did you mean: ${bin} ${name}`)
  return suggestions
}

const hook: Hook.CommandNotFound = async function ({config, id}) {
  const words = id.split(':').filter(Boolean)
  const suggestions = suggestionsFor(words, config.commands as Loadable[], config.bin)
  suggestions.push(`Every command, by task: ${config.bin} --help`)
  // Thrown, not returned: a command_not_found hook that returns normally makes oclif exit 0, and oclif only
  // rethrows a hook's error when it carries an exit code.
  throw new Errors.CLIError(`"${config.bin} ${words.join(' ')}" is not a ${config.bin} command.`, {exit: 2, suggestions})
}

export default hook
