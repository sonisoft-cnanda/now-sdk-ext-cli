/**
 * What a command's help says beyond its flags: what it does to the instance, which tasks it is the right command
 * for, and which command to use instead for the tasks people bring to it by mistake.
 *
 * An agent that has never seen nex chooses a command from the one-line summaries and the first help page it
 * opens. Flags alone do not tell it whether to list a table's columns with `schema` or with `query` on
 * sys_dictionary, or that `log` never returns while `query syslog` does. This does.
 *
 * Declared as a static on the command class:
 *
 *   static summary = "Show the columns (fields) defined on a table: name, type, reference, mandatory."
 *   static guide: CommandGuide = {
 *     effect: 'read',
 *     useFor: ['what columns or fields a table has'],
 *     useInstead: [{command: 'query', for: 'the records in the table'}],
 *   }
 *
 * oclif copies a custom static into the manifest, so the help class reads it without loading the command.
 *
 * `effect` documents; it does not enforce. Whether a request is allowed is decided per request in core's policy
 * gate (--read-only, --deny-write, --deny-execute, NEX_POLICY_DENY). Do not gate on this field.
 */
export interface CommandGuide {
  /**
   * What the command can do to the instance.
   *   read     reads only
   *   write    changes records or configuration
   *   execute  runs code or automation on the instance (scripts, flows, tests)
   *   mixed    reads or writes depending on its flags; say which in the description
   *   local    works on this machine only (credentials, files); no instance change
   */
  effect: Effect
  /** Words a user might say for this task that are not in the command's name: columns, fields, dictionary. */
  keywords?: string[]
  /** The shape of the --json document, in one line: `{table, count, records[]}`. */
  output?: string
  /** Closely related commands, by name as typed: `schema field`. */
  seeAlso?: string[]
  /** Tasks this is the right command for, in the user's words. Two to four, each a short phrase. */
  useFor: string[]
  /** Tasks people bring here by mistake, with the command to use instead. */
  useInstead?: Array<{command: string; for: string}>
}

export type Effect = 'execute' | 'local' | 'mixed' | 'read' | 'write'

/** One line for the top of a command's help. */
export const EFFECT_LINE: Record<Effect, string> = {
  execute: 'Runs code or automation on the instance.',
  local: 'Works on this machine only; does not change the instance.',
  mixed: 'Reads or writes, depending on its flags.',
  read: 'Read-only: does not change the instance.',
  write: 'Writes to the instance.',
}

/** The guide a manifest entry or command class carries, if any. */
export function guideOf(command: unknown): CommandGuide | undefined {
  const guide = (command as undefined | {guide?: CommandGuide})?.guide
  return guide && typeof guide === 'object' && Array.isArray(guide.useFor) ? guide : undefined
}
