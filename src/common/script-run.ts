import type {BackgroundScriptExecutionResult, ScriptRollbackPlan, ScriptStoppedError} from '@sonisoft/now-sdk-ext-core'

import {Errors, Flags} from '@oclif/core'

import {interruptGuard} from './interrupt-guard.js'

/** The `code` core puts on ScriptStoppedError and RollbackOutcomeUnknownError. */
const SCRIPT_STOPPED_CODE = 'NEX_SCRIPT_STOPPED'
const ROLLBACK_UNKNOWN_CODE = 'NEX_ROLLBACK_OUTCOME_UNKNOWN'

const code = (error: unknown): unknown => (error as null | undefined | {code?: unknown})?.code
export const isScriptStopped = (error: unknown): error is ScriptStoppedError => code(error) === SCRIPT_STOPPED_CODE
export const isRollbackUnknown = (error: unknown): error is Error => code(error) === ROLLBACK_UNKNOWN_CODE

/** `--timeout` in whole seconds, its range said in the help; out of range fails when the flags are parsed, before any request. */
export const timeoutFlag = (description: string, defaultSeconds?: number, max = 14_400) =>
  Flags.integer({description: `${description} 1 to ${max}.`, max, min: 1, ...(defaultSeconds === undefined ? {} : {default: defaultSeconds})})

/**
 * The result of a script that completed although it was stopped: the cancel came too late. It ran, so it is reported as
 * any other run and never as one to repeat. Undefined for every other error.
 */
export function finishedAnyway(error: unknown, note: (line: string) => void): BackgroundScriptExecutionResult | undefined {
  if (!isScriptStopped(error) || error.cancel.status !== 'finished' || !error.result) return undefined
  note(`${error.reason === 'timeout' ? 'The timeout passed' : 'Interrupted'}, but the script had already completed. Do not run it again.`)
  return error.result
}

/** What is known about a script that was stopped, in one sentence, with how to go on. */
export function stoppedError(error: ScriptStoppedError, connection: string): Errors.CLIError {
  const why = error.reason === 'timeout' ? `The script did not finish in ${(error.timeoutMs ?? 0) / 1000} s.` : 'Interrupted.'
  if (error.cancel.status === 'cancelled') return new Errors.CLIError(`${why} The instance cancelled it. Anything it wrote before that stays.`, {exit: 1})
  const cancel = error.cancel.status === 'failed' ? `The cancel request failed (${error.cancel.message}).` : 'The cancel was not confirmed.'
  return new Errors.CLIError(`${why} ${cancel} It may still be running: do not run it again yet.`, {exit: 1, suggestions: [`Look for it with: nex transaction list${connection}`]})
}

/**
 * Run `operation` with a signal that the first Ctrl-C (or SIGTERM) aborts, so the script is cancelled on the instance
 * instead of being left running. A second one ends nex at once.
 */
export async function cancelOnInterrupt<T>(log: (line: string) => void, operation: (signal: AbortSignal) => Promise<T>, doing = 'cancelling the script on the instance'): Promise<T> {
  const controller = new AbortController()
  const guard = interruptGuard(log, () => {
    if (controller.signal.aborted) process.exit(130) // eslint-disable-line n/no-process-exit, unicorn/no-process-exit
    log(`Interrupted: ${doing} (Ctrl-C again to quit without waiting).`)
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
