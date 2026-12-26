/**
 * The encoded query `nex query syslog` sends: its flags turned into conditions on the syslog table.
 *
 * Everything here is plain data. The time window is an absolute timestamp, not `javascript:gs.minutesAgo(15)`:
 * a script in a query is evaluated on the instance, and a caller should not need to know the relative-date
 * operators to ask for the last fifteen minutes.
 */

/**
 * The value the syslog table stores in `level` for each name, as the choice list of syslog.level has them on a
 * real instance: Error 2, Warning 1, Information 0, Debug -1, Trace -2. The Table API returns the stored value
 * because core reads syslog with sysparm_display_value=false.
 */
export const SYSLOG_LEVELS: Record<string, string> = {debug: '-1', error: '2', info: '0', trace: '-2', warning: '1'}

/** Other spellings of the same levels: the label the instance shows, and the short form loggers use. */
const ALIASES: Record<string, string> = {information: 'info', warn: 'warning'}

/** "error (stored as 2), warning (1), info (0), debug (-1)": for help and for the error that refuses a name. */
export const SYSLOG_LEVEL_LIST = ['error', 'warning', 'info', 'debug', 'trace']
  .map((name, index) => (index === 0 ? `${name} (stored as ${SYSLOG_LEVELS[name]})` : `${name} (${SYSLOG_LEVELS[name]})`)).join(', ')

/** The level a name stands for, in any case, or undefined when it is not a level. */
export function syslogLevel(name: string): undefined | {name: string; value: string} {
  const typed = name.trim().toLowerCase()
  const level = Object.hasOwn(ALIASES, typed) ? ALIASES[typed] : typed
  return Object.hasOwn(SYSLOG_LEVELS, level) ? {name: level, value: SYSLOG_LEVELS[level]} : undefined
}

/** A moment as the instance stores one: `2026-12-21 03:05:00`, in UTC. */
export function glideDateTime(moment: Date): string {
  return moment.toISOString().slice(0, 19).replace('T', ' ')
}

/**
 * The operators of an encoded query, by position. A caret that belongs to a value is written twice (`^^`), so the
 * text cannot be split on `^` alone.
 */
function operators(query: string): Array<{at: number; text: string}> {
  const found: Array<{at: number; text: string}> = []
  if (!query.startsWith('^')) found.push({at: -1, text: query})
  for (let index = 0; index < query.length; index++) {
    if (query[index] !== '^') continue
    if (query[index + 1] === '^') {
      index++
      continue
    }

    found.push({at: index, text: query.slice(index + 1)})
  }

  return found
}

/**
 * The query for one read of the syslog table: the window, the level and the caller's own query, all applied, newest
 * first.
 *
 * `^NQ` starts a new alternative in an encoded query, so the window and the level are put into every alternative:
 * added once, they would hold for the first only. A query that carries its own ORDERBY keeps it.
 */
export function syslogQuery(options: {level?: string; query?: string; since?: Date}): string {
  const terms: string[] = []
  if (options.since) terms.push(`sys_created_on>=${glideDateTime(options.since)}`)
  if (options.level !== undefined) terms.push(`level=${options.level}`)

  const given = (options.query ?? '').trim()
  const found = operators(given)
  const alternatives: string[] = []
  let start = 0
  for (const operator of found) {
    if (operator.at < 0 || !operator.text.startsWith('NQ')) continue
    alternatives.push(given.slice(start, operator.at))
    start = operator.at + 3
  }

  alternatives.push(given.slice(start))
  const filtered = alternatives
    // A query that starts with a single caret already has its separator.
    // One that ends in a single caret would join the next condition to its value: two carets are a caret in a value.
    .map(alternative => alternative.replace(/^\^(?!\^)/, '').replace(/(?<!\^)((?:\^\^)*)\^$/, '$1'))
    // An empty alternative ("a=1^NQ") would match every entry once the window is added to it.
    .filter((alternative, _index, all) => alternative !== '' || all.length === 1)
    .map(alternative => [...terms, alternative].filter(Boolean).join('^'))
    .join('^NQ')
  const ordered = found.some(operator => operator.text.startsWith('ORDERBY'))
  return ordered ? filtered : [filtered, 'ORDERBYDESCsys_created_on'].filter(Boolean).join('^')
}
