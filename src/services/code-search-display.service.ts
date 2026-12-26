import type { CodeSearchGroup, CodeSearchResult } from '@sonisoft/now-sdk-ext-core';

import { mayHaveMore } from '../common/list-paging.js';
import { referenceText } from '../common/reference-value.js';

/** A matching line longer than this is cut in the text output: one line of minified code can be a whole file. */
export const MATCH_LINE_WIDTH = 200;

export class CodeSearchDisplayService {
  /**
   * Format add table result for display.
   * Returns lines to output, or a JSON string if jsonOutput is true.
   *
   * `group` is the search group the command resolved before the write. The record itself holds only a reference to
   * it, which the Table API returns as {link, value}: printed as is, that was "[object Object]".
   */
  formatAddTableResult(result: any, jsonOutput: boolean, group?: Pick<CodeSearchGroup, 'name' | 'sys_id'>): string[] {
    if (jsonOutput) {
      return [JSON.stringify(result, null, 2)];
    }

    const lines: string[] = [];

    if (result.error) {
      lines.push(`\n✗ Failed to add table: ${result.error}`);
      return lines;
    }

    lines.push('\n✓ Table added to search group successfully!');

    if (result.table) {
      lines.push(`  Table:          ${result.table}`);
    }

    if (result.search_fields) {
      lines.push(`  Search Fields:  ${result.search_fields}`);
    }

    const groupId = referenceText(result.search_group) || group?.sys_id || '';
    if (group?.name) {
      lines.push(`  Search Group:   ${group.name}${groupId ? ` (${groupId})` : ''}`);
    } else if (groupId) {
      lines.push(`  Search Group:   ${groupId}`);
    }

    if (result.sys_id) {
      lines.push(`  Sys ID:         ${referenceText(result.sys_id)}`);
    }

    return lines;
  }

  /**
   * Format search groups for display.
   * Returns lines to output, or a JSON string if jsonOutput is true.
   */
  formatSearchGroups(groups: any[], jsonOutput: boolean): string[] {
    if (jsonOutput) {
      return [JSON.stringify(groups, null, 2)];
    }

    const lines: string[] = [];

    if (groups.length === 0) {
      lines.push('No search groups found.');
      return lines;
    }

    lines.push(`\n=== Search Groups (${groups.length}) ===`);
    lines.push("─".repeat(80));

    for (const [index, group] of groups.entries()) {
      lines.push(`${index + 1}. ${group.name || group.label || 'Unnamed'}`);

      if (group.sys_id) {
        lines.push(`   Sys ID:       ${group.sys_id}`);
      }

      if (group.description) {
        lines.push(`   Description:  ${group.description}`);
      }

      if (group.order !== undefined) {
        lines.push(`   Order:        ${group.order}`);
      }

      lines.push("─".repeat(80));
    }

    lines.push(`\nTotal: ${groups.length} group(s)`);

    return lines;
  }

  /**
   * Format search results for display.
   * Returns lines to output, or a JSON string if jsonOutput is true.
   *
   * A result is core's CodeSearchResult: one record field that matched, with its matching lines. The text shows
   * the first of them. It used to read sys_id, match and context, which a result does not have, so it never
   * showed a line of code at all.
   */
  formatSearchResults(results: CodeSearchResult[], jsonOutput: boolean, options: {limit?: number} = {}): string[] {
    if (jsonOutput) {
      return [JSON.stringify(results, null, 2)];
    }

    const lines: string[] = [];

    if (results.length === 0) {
      lines.push('No search results found.');
      return lines;
    }

    lines.push(`\n=== Code Search Results (${results.length}) ===`);
    lines.push("─".repeat(80));

    let moreLines = false;

    for (const [index, result] of results.entries()) {
      lines.push(`${index + 1}. ${result.name || 'Unnamed'}`);

      if (result.table) {
        lines.push(`   Table:    ${withLabel(result.table, result.tableLabel)}`);
      }

      if (result.field) {
        lines.push(`   Field:    ${withLabel(result.field, result.fieldLabel)}`);
      }

      const matches = Array.isArray(result.lineMatches) ? result.lineMatches : [];
      const count = matches.length > 0 ? matches.length : (result.matchCount ?? 0);
      const first = matches[0] ?? (result.firstMatchContext ? { context: result.firstMatchContext, line: result.firstMatchLine } : undefined);

      if (count > 0) {
        lines.push(`   Matches:  ${count}`);
      }

      if (first) {
        const label = first.line > 0 ? `Line ${first.line}:` : 'Match:';
        lines.push(`   ${label.padEnd(9)} ${oneLine(first.context)}`);
      }

      if (count > 1) {
        moreLines = true;
      }

      lines.push("─".repeat(80));
    }

    lines.push(`\nTotal: ${results.length} result(s)`);

    if (moreLines) {
      lines.push('Only the first matching line of each result is shown. --json has every line.');
    }

    // --limit counts records, and a record can match in several fields, each a result here. The search returns
    // no total, so a search that came back with --limit records or more may have left some behind.
    const records = new Set(results.map(result => `${result.table}\u0000${result.name}`)).size;
    if (mayHaveMore(records, options.limit)) {
      lines.push(`Stopped at --limit ${options.limit} (${records} records); more may match. Raise --limit, or narrow the search with --scope, --search-group or --table.`);
    }

    return lines;
  }

  /**
   * Format tables for a search group for display.
   * Returns lines to output, or a JSON string if jsonOutput is true.
   */
  formatTablesForGroup(tables: any[], groupName: string, jsonOutput: boolean): string[] {
    if (jsonOutput) {
      return [JSON.stringify({ group: groupName, tables }, null, 2)];
    }

    const lines: string[] = [];

    if (tables.length === 0) {
      lines.push(`No tables found for search group "${groupName}".`);
      return lines;
    }

    lines.push(`\n=== Tables in Search Group "${groupName}" (${tables.length}) ===`);
    lines.push("─".repeat(80));

    for (const [index, table] of tables.entries()) {
      lines.push(`${index + 1}. ${table.name || table.label || 'Unnamed'}`);

      if (table.sys_id) {
        lines.push(`   Sys ID:          ${table.sys_id}`);
      }

      if (table.search_fields) {
        lines.push(`   Search Fields:   ${table.search_fields}`);
      }

      if (table.table) {
        lines.push(`   Table:           ${table.table}`);
      }

      lines.push("─".repeat(80));
    }

    lines.push(`\nTotal: ${tables.length} table(s)`);

    return lines;
  }
}

/** `name (Label)`, or the name alone when there is no label or it says the same. */
function withLabel(name: string, label: string | undefined): string {
  return label && label !== name ? `${name} (${label})` : name;
}

/** A matching line as one line of output: indentation and line breaks removed, and cut at MATCH_LINE_WIDTH. */
function oneLine(context: unknown): string {
  const text = (typeof context === 'string' ? context : '').replaceAll(/\s+/g, ' ').trim();
  return text.length > MATCH_LINE_WIDTH ? `${text.slice(0, MATCH_LINE_WIDTH)}…` : text;
}
