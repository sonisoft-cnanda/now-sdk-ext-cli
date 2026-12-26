/**
 * A length of time as it is typed on a command line: a whole number and a unit, `15m`, `2h`, `1d`.
 *
 * One spelling only. `15 minutes`, `1.5h` and `PT15M` are refused, so that the error can list every accepted form
 * in one line and a caller does not have to find out which of several notations a flag takes.
 */

const UNIT_MS: Record<string, number> = {d: 86_400_000, h: 3_600_000, m: 60_000, s: 1000}

/** The accepted forms, as the end of a sentence: "Give ...". */
export const DURATION_FORMS = 'a whole number from 1 to 99999 and a unit, s (seconds), m (minutes), h (hours) or d (days): 90s, 15m, 2h, 1d'

/** The duration in milliseconds, or undefined when the text is not one of the accepted forms. */
export function parseDuration(text: string): number | undefined {
  const match = /^(\d{1,5})([dhms])$/.exec(text)
  if (!match) return undefined
  const amount = Number(match[1])
  return amount > 0 ? amount * UNIT_MS[match[2]] : undefined
}
