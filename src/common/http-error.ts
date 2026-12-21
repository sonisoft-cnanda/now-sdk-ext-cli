/**
 * An instance's refusal, as a sentence.
 *
 * Core raises `Error during request. Status: 403 Body: {"error":{"message":"Operation Failed","detail":"Operation
 * against file 'incident' was aborted by Business Rule 'Abort changes on group^<sys_id>'. Business Rule
 * Stack:Abort changes on group"},"status":"failure"}` for a response that is not a success. Printed as it is, the
 * reason is at the end of a line of JSON. Seen on a real instance, when a business rule aborted an assignment.
 *
 * The message is rewritten in place; the status and the instance's own text are kept on the error as `http`, so
 * the --json error document has them as data.
 */
const HTTP_ERROR = /^Error during request\. Status: (\d{3}) Body: ([\s\S]*)$/
/** A sys_id after a caret, which the platform appends to the name of a business rule. */
const RULE_ID = /\^[0-9a-f]{32}/g
const MEANING: Record<string, string> = {
  400: 'did not accept the request',
  401: 'did not accept the credential',
  403: 'refused the request',
  404: 'did not find what was asked for',
  409: 'reported a conflict',
  429: 'is limiting requests',
}

export interface HttpFailure {
  /** The instance's detail, when its error body had one. */
  detail?: string
  /** The instance's message, when its error body had one. */
  message?: string
  status: number
}

/** The status and the instance's own text from core's HTTP error message; undefined for any other message. */
export function parseHttpError(message: string): HttpFailure | undefined {
  const match = HTTP_ERROR.exec(message)
  if (!match) return undefined
  const failure: HttpFailure = {status: Number(match[1])}
  try {
    const body = JSON.parse(match[2]) as {error?: string | {detail?: unknown; message?: unknown}}
    const error = typeof body?.error === 'string' ? {message: body.error} : body?.error
    if (typeof error?.message === 'string' && error.message.trim()) failure.message = error.message.trim()
    if (typeof error?.detail === 'string' && error.detail.trim()) failure.detail = error.detail.trim().replaceAll(RULE_ID, '')
  } catch {
    // Not JSON: an HTML error page, or nothing. The status is all there is to say.
  }

  return failure
}

/** "The instance refused the request (HTTP 403): Operation Failed. Operation against file ..." */
export function describeHttpFailure(failure: HttpFailure): string {
  const meaning = MEANING[failure.status] ?? (failure.status >= 500 ? 'failed' : 'did not complete the request')
  const said = [failure.message, failure.detail].filter(Boolean).map(text => (/[.!?]$/.test(text as string) ? text : `${text}.`)).join(' ')
  return `The instance ${meaning} (HTTP ${failure.status})${said ? `: ${said}` : '.'}`
}

/** Rewrite an HTTP error from core in place. Returns whether it was one. Any other error is left alone. */
export function explainHttpError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const failure = parseHttpError(error.message)
  if (!failure) return false
  error.message = describeHttpFailure(failure)
  Object.assign(error, {http: failure})
  return true
}
