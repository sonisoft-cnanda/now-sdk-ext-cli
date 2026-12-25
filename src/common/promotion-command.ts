import type {Command} from '@oclif/core'
import type {PreviewProblem, RetrievedContents, RetrievedUpdateSet, SkippedFinding} from '@sonisoft/now-sdk-ext-core'

import {Args, Errors} from '@oclif/core'
import {flushLogs, isRecordRevertError, isSkippedUpdateError, isUpdateSetPromotionError} from '@sonisoft/now-sdk-ext-core'

import {usageError} from './exit-codes.js'
import {clean, RecordCommand, SYS_ID} from './record-command.js'
import {cancelOnInterrupt} from './script-run.js'

export const setArg = Args.string({description: 'sys_id or exact name of the Retrieved Update Set.', required: true})

/** Base of the commands that move update sets and review upgrades: core's reason becomes the error code. */
export abstract class PromotionCommand<T extends typeof Command> extends RecordCommand<T> {
  protected async catch(error: Error & {exitCode?: number}): Promise<unknown> {
    if (!isUpdateSetPromotionError(error) && !isSkippedUpdateError(error) && !isRecordRevertError(error)) return super.catch(error)
    await flushLogs()
    return super.catch(new Errors.CLIError(error.message, {code: error.reason, exit: 1}))
  }

  /** Follow an operation of the platform. Ctrl-C and --timeout stop following it, not the operation. */
  protected follow<R>(operation: (options: {onProgress: (update: {message: string; percentComplete?: number}) => void; signal: AbortSignal; timeoutMs: number}) => Promise<R>, seconds: number): Promise<R> {
    return cancelOnInterrupt(line => this.note(line), signal => operation({
      onProgress: update => this.logToStderr(`${update.percentComplete === undefined ? '' : `${update.percentComplete}% `}${clean(update.message)}`), signal, timeoutMs: seconds * 1000,
    }), 'no longer following the operation, which carries on on the instance')
  }

  protected requireId(value: string, what: string): void {
    if (!SYS_ID.test(value)) throw usageError(`${what} must be a 32-character sys_id. Nothing was sent.`)
  }
}

export const setLine = (set: RetrievedUpdateSet): string =>
  `${clean(set.name)} (${set.sysId})  ${clean(set.state)}  ${clean(set.application)}${set.localUpdateSet ? `  local set ${set.localUpdateSet}` : ''}`

export const problemLine = (problem: PreviewProblem): string =>
  `${problem.sysId}  ${clean(problem.type)}  ${problem.decided ? clean(problem.status) : 'UNDECIDED'}  ${clean(problem.description)}${problem.update ? `  [${clean(problem.update.name)}]` : ''}`

/** What a commit applies and leaves out. */
export function contentLines({skipped, summary, truncated}: RetrievedContents): string[] {
  return [
    ...summary.map(entry => `  ${entry.count} ${clean(entry.type)}${entry.action === 'DELETE' ? ' (delete)' : ''}`),
    ...(skipped > 0 ? [`  ${skipped} update(s) left out, as decided`] : []),
    ...(truncated ? ['  and more: only the first 2000 updates were read'] : []),
  ]
}

export const findingLine = (finding: SkippedFinding): string =>
  `${finding.sysId}  ${clean(finding.dispositionLabel)}  ${clean(finding.type)} "${clean(finding.name)}"  [${clean(finding.updateName)}]  by ${clean(finding.upgrade.name)}`
