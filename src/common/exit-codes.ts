import {Errors} from '@oclif/core'
import {isPolicyRefusal} from '@sonisoft/now-sdk-ext-core'

import {isUsageError} from './usage-errors.js'

/**
 * What a non-zero exit code from nex means.
 *
 * One table, the same in text and --json mode, so that a caller can branch on `$?` without parsing the message:
 *
 *   0  the command did what was asked
 *   1  the command ran and failed: the instance refused or errored, a record was not found, an operation failed
 *   2  the command line was wrong: fix it and run again (unknown command or flag, missing or invalid value)
 *   3  no usable credential: nothing about the command line will help (`nex auth list`, `nex auth doctor`)
 *   4  refused by policy (--read-only, --deny-write, --deny-execute, NEX_POLICY_DENY): do not retry as is
 *
 * It used to depend on how the error was raised and on the output mode. oclif gives an error without an explicit
 * code exit 2, so in text mode almost every failure exited 2, usage or not; with --json oclif's own catch exits 1
 * whatever the error says, so the same failure exited 1 while its JSON document said `"exit": 2`.
 */
export const EXIT = {CREDENTIALS: 3, FAILED: 1, REFUSED: 4, USAGE: 2} as const

type Classified = Error & {code?: unknown; nexUsage?: boolean; oclif?: {exit?: number}}

/**
 * An error for a command line that cannot work: a missing argument the parser could not catch, a value that was
 * checked and refused before the command did anything. Exits 2, like a parse error.
 */
export function usageError(message: string, suggestions?: string[]): Errors.CLIError {
  return Object.assign(new Errors.CLIError(message, {exit: EXIT.USAGE, suggestions}), {nexUsage: true})
}

/** The exit code for an error, by what kind of failure it is, not by how it was thrown. */
export function exitCodeFor(error: unknown): number {
  const err = error as Classified | undefined
  const code = typeof err?.code === 'string' ? err.code : ''
  // this.exit(n): the command chose its code.
  if (code === 'EEXIT') return err?.oclif?.exit ?? 0
  if (isPolicyRefusal(error) || code === 'policy_refused') return EXIT.REFUSED
  // NEX_AUTH_*: nex could not resolve a credential. STORE_* and PLAINTEXT_NOT_PERMITTED: the store itself failed.
  if (/^(NEX_AUTH_|STORE_|PLAINTEXT_NOT_PERMITTED$)/.test(code)) return EXIT.CREDENTIALS
  // An explicit SIGINT after session teardown is not an ordinary command failure.
  if (err?.oclif?.exit === 130) return 130
  if (isUsageError(error) || err?.nexUsage === true) return EXIT.USAGE
  return EXIT.FAILED
}

/**
 * Give the error its exit code, for both of oclif's exits: text mode reads `error.oclif.exit` when it prints the
 * error; --json mode prints the error document and leaves with `process.exitCode`, which it would otherwise set
 * to 1. The document carries `oclif.exit`, so the two always agree.
 */
export function applyExitCode(error: unknown, jsonEnabled: boolean): number {
  const exit = exitCodeFor(error)
  if (error && typeof error === 'object') {
    const err = error as Classified
    err.oclif = {...err.oclif, exit}
  }

  if (jsonEnabled && (error as Classified | undefined)?.code !== 'EEXIT') process.exitCode = exit
  return exit
}
