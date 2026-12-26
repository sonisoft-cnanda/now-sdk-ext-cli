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
 * The line says nothing the error itself does not, and the error is printed next, by oclif. In text mode that
 * was the failure twice; under --json it was a log line on stderr beside the JSON error document on stdout.
 * Seen on a real instance for a plain failure from core ("Resolution notes are required"), not only for the
 * errors the CLI raises on purpose.
 *
 * So a message that comes with an error object is logged at info: still in a log file, not on stderr. A
 * message with no error object, which nothing else reports, is logged at error as before.
 */
export function quietOnDeliberateErrors(logger: Logger): Logger {
  const error = logger.error.bind(logger)
  logger.error = (message: string, metadata?: unknown): void => {
    if (metadata instanceof Error || isDeliberate(metadata)) {
      logger.info(message, {code: (metadata as {code?: unknown}).code, message: isDeliberate(metadata) ? undefined : (metadata as Error).message, name: (metadata as Error).name})
    } else {
      error(message, metadata)
    }
  }

  return logger
}
