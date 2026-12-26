import { Errors } from '@oclif/core'
import { isPolicyRefusal, type Logger } from '@sonisoft/now-sdk-ext-core'

/**
 * Whether an error is one the caller is told about anyway: a policy refusal, or an error the CLI raised on
 * purpose (a usage error, a command's own this.error(message)). oclif prints those, or returns them as the
 * --json error document.
 */
export function isDeliberate(error: unknown): boolean {
  return isPolicyRefusal(error) || error instanceof Errors.CLIError
}

/**
 * Fifty-odd commands end with `catch (error) { this._logger.error('Error occurred when …', error); this.error(error) }`.
 * For a deliberate error that printed the failure twice in text mode, and under --json it put a log line on
 * stderr next to the JSON error document on stdout. Such an error is logged at info instead: still in a log
 * file, not on stderr. Anything unexpected is logged at error as before.
 */
export function quietOnDeliberateErrors(logger: Logger): Logger {
  const error = logger.error.bind(logger)
  logger.error = (message: string, metadata?: unknown): void => {
    if (isDeliberate(metadata)) logger.info(message, {code: (metadata as {code?: unknown}).code, name: (metadata as Error).name})
    else error(message, metadata)
  }

  return logger
}
