import {usageError} from './exit-codes.js'

/** The JSON object a flag holds. Anything else is a usage error that names the flag and never quotes its value. */
export function jsonObjectFlag(flag: string, text: string, example: string): Record<string, unknown> {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw usageError(`--${flag} is not valid JSON.`, [`A JSON object, for example --${flag} '${example}'`])
  }

  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw usageError(`--${flag} must be a JSON object.`, [`For example --${flag} '${example}'`])
  }

  return value as Record<string, unknown>
}
