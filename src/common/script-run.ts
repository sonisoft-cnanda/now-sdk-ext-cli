import type {ScriptRollbackPlan, ScriptStoppedError} from '@sonisoft/now-sdk-ext-core'

import {Errors, Flags} from '@oclif/core'

import {interruptGuard} from './interrupt-guard.js'

/** The `code` core puts on ScriptStoppedError and RollbackOutcomeUnknownError. */
const SCRIPT_STOPPED_CODE = 'NEX_SCRIPT_STOPPED'
const ROLLBACK_UNKNOWN_CODE = 'NEX_ROLLBACK_OUTCOME_UNKNOWN'

const code = (error: unknown): unknown => (error as null | undefined | {code?: unknown})?.code
export const isScriptStopped = (error: unknown): error is ScriptStoppedError => code(error) === SCRIPT_STOPPED_CODE
export const isRollbackUnknown = (error: unknown): error is Error => code(error) === ROLLBACK_UNKNOWN_CODE

/** `--timeout` in whole seconds; out of range fails when the flags are parsed, before any request. */
export const timeoutFlag = (description: string, defaultSeconds?: number) =>
  Flags.integer({description, max: 14_400, min: 1, ...(defaultSeconds === undefined ? {} : {default: defaultSeconds})})

/** What is known about a script that was stopped, in one sentence, with how to go on. */
export function stoppedError(error: ScriptStoppedError, connection: string): Errors.CLIError {
  const outcome = {
    cancelled: 'The instance cancelled it. Anything it wrote before that stays.',
    failed: `The cancel request failed (${error.cancel.message}). It may still be running: do not run it again yet.`,
    finished: 'It finished before it could be cancelled; its output is above.',
    not_confirmed: 'The cancel was not confirmed. It may still be running: do not run it again yet.',
  }[error.cancel.status]
  const why = error.reason === 'timeout' ? `The script did not finish in ${(error.timeoutMs ?? 0) / 1000} s.` : 'Interrupted.'
  const running = error.cancel.status === 'failed' || error.cancel.status === 'not_confirmed'
  return new Errors.CLIError(`${why} ${outcome}`, {exit: 1, ...(running ? {suggestions: [`Look for it with: nex transaction list${connection}`]} : {})})
}

/**
 * Run `operation` with a signal that the first Ctrl-C (or SIGTERM) aborts, so the script is cancelled on the instance
 * instead of being left running. A second one ends nex at once.
 */
export async function cancelOnInterrupt<T>(log: (line: string) => void, operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  const guard = interruptGuard(log, () => {
    if (controller.signal.aborted) process.exit(130) // eslint-disable-line n/no-process-exit, unicorn/no-process-exit
    log('Interrupted: cancelling the script on the instance (Ctrl-C again to quit without waiting).')
    controller.abort()
  })
  try {
    return await operation(controller.signal)
  } finally {
    guard.release()
  }
}

const clean = (text: string): string => text.replaceAll(/\p{Cc}/gu, ' ')

/** The plan of a rollback as lines. */
export function rollbackLines(plan: ScriptRollbackPlan): string[] {
  return [
    `Script execution ${plan.executionId}, run by ${clean(plan.executedBy)} at ${clean(plan.started)} UTC (rollback context ${clean(plan.rollbackContext.number)})`,
    `Recorded operations: ${plan.total}`,
    ...plan.operations.map(entry => `  ${clean(entry.table)}: ${entry.count} ${clean(entry.operation)}`),
  ]
}
