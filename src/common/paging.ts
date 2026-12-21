/**
 * Paging for commands that read a list: where this page sits, whether more records match, and the command that
 * reads the next page.
 *
 * The Table API returns X-Total-Count, the number of records the query matches, with every page. That is what
 * says whether more exist. A page shorter than --limit does not mean the end: the instance leaves out rows the
 * user may not read after counting them. And a page that reaches --limit does not mean there are more.
 */

export interface Page {
  /** Records on this page. */
  count: number
  limit: number
  /** True when records after this page match the query. */
  more: boolean
  /** The --offset of the next page, when there is one. */
  nextOffset?: number
  offset: number
  /** Records the query matches, when the instance said. */
  total?: number
}

/** Where a page of `count` records read at `offset` with `limit` sits among `total`. */
export function pageOf(count: number, offset: number, limit: number, total: number | undefined): Page {
  // Without a total the only sign is a full page: more may match.
  const more = total === undefined ? count >= limit : offset + count < total && count > 0
  const page: Page = {count, limit, more, offset, ...(total === undefined ? {} : {total})}
  if (more) page.nextOffset = offset + Math.max(count, 1)
  return page
}

/** An encoded query with a sort order: ORDERBYsys_id is added when it has none, so that pages do not overlap. */
export function inStableOrder(query: string): string {
  if (/(?:^|\^)ORDERBY/.test(query)) return query
  return query ? `${query}^ORDERBYsys_id` : 'ORDERBYsys_id'
}

/** A value as it is typed in a shell: quoted when it needs it. */
export function shellWord(value: string): string {
  return /^[\w.,:/@%+=-]+$/.test(value) ? value : `'${value.replaceAll("'", String.raw`'\''`)}'`
}
