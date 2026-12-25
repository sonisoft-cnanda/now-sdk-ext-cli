/**
 * Paging for commands that read a list: where a page sits, whether more records match, and the command that reads
 * the next page. The rules are core's (RecordPages), which the MCP server uses too: the instance's total decides
 * whether more match, and the next page starts after the window asked for, not after the rows that came back, since
 * the instance leaves out rows the user may not read after it applied the limit.
 */
export {inStableOrder, type RecordPage as Page, pageOf} from '@sonisoft/now-sdk-ext-core'

/** A value as it is typed in a shell: quoted when it needs it. */
export function shellWord(value: string): string {
  return /^[\w.,:/@%+=-]+$/.test(value) ? value : `'${value.replaceAll("'", String.raw`'\''`)}'`
}
