/**
 * A field value as text. The Table API returns a reference as {link, value} (and {display_value, link} when display
 * values are asked for); printed as is, that is "[object Object]". Seen on a real instance in the result of
 * nex task assign and nex update-set create.
 */
export function referenceText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    const reference = value as {display_value?: unknown; value?: unknown}
    const inner = reference.display_value ?? reference.value
    return inner === null || inner === undefined || typeof inner === 'object' ? '' : String(inner as boolean | number | string)
  }

  return String(value as boolean | number | string)
}
