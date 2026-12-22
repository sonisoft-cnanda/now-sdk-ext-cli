/**
 * Whether more records exist, for the list commands whose reader returns no total.
 *
 * Most core readers drop the response headers, so the X-Total-Count the Table API sends with every page does not
 * reach the command. Without it the only sign is a full page: a read that returned as many records as it was
 * allowed may have left some behind, and one that returned fewer did not. That is all these commands can say, and
 * they say it; the ones that do know the total go by `pageOf` in paging.ts.
 */

/** True when a read capped at `limit` returned `count` records, which is as many as it was allowed. */
export function mayHaveMore(count: number, limit: number | undefined): boolean {
  return limit !== undefined && limit > 0 && count >= limit
}

/** "1 application", "2 applications": a count with its noun. */
export function counted(count: number, noun: string, plural = `${noun}s`): string {
  return `${count} ${count === 1 ? noun : plural}`
}
