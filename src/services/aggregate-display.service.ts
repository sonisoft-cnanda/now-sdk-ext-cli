/** A statistic's value as text; a {display_value, value} pair is shown by its display value. Never "[object Object]". */
function statText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value !== 'object') return String(value as boolean | number | string)
  const pair = value as {display_value?: unknown; value?: unknown}
  const inner = pair.display_value ?? pair.value
  return inner === null || inner === undefined || typeof inner === 'object' ? JSON.stringify(value) : String(inner as boolean | number | string)
}

/**
 * The statistics other than the count, one row each, named <function>.<field>.
 *
 * The Stats API nests them by function: {count: '42', avg: {reassignment_count: '2.5'}}. Each object was printed
 * with String(), so the line read "avg  [object Object]". A flat key (avg.reassignment_count) is kept as it is.
 */
export function statRows(stats: Record<string, unknown>): Array<[string, string]> {
  const rows: Array<[string, string]> = []
  for (const [key, value] of Object.entries(stats)) {
    if (key === 'count') continue
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [field, inner] of Object.entries(value)) rows.push([`${key}.${field}`, statText(inner)])
    } else {
      rows.push([key, statText(value)])
    }
  }

  return rows
}

export class AggregateDisplayService {
  /**
   * Format aggregate (non-grouped) result for display.
   * Returns lines for console output, or JSON string if jsonOutput is true.
   */
  formatAggregateResult(stats: any, tableName: string, jsonOutput: boolean): string[] {
    if (jsonOutput) {
      return [JSON.stringify({ stats, table: tableName }, null, 2)];
    }

    const lines: string[] = [];

    lines.push(`\nAggregate Results: ${tableName}`);
    lines.push("  " + "\u2500".repeat(50));

    if (stats.count !== undefined) {
      lines.push(`  Count:  ${stats.count}`);
    }

    // Display stat fields (avg.field, min.field, max.field, sum.field)
    const rows = statRows(stats);
    if (rows.length > 0) {
      lines.push("");
      lines.push("  " + "Metric".padEnd(35) + "Value");
      lines.push("  " + "\u2500".repeat(50));

      for (const [name, value] of rows) {
        lines.push("  " + name.padEnd(35) + value);
      }
    }

    lines.push("  " + "\u2500".repeat(50));

    return lines;
  }

  /**
   * Format count result for display.
   * Returns lines for console output, or JSON string if jsonOutput is true.
   */
  formatCountResult(count: number, tableName: string, query: string | undefined, jsonOutput: boolean): string[] {
    if (jsonOutput) {
      return [JSON.stringify({ count, query: query || '', table: tableName }, null, 2)];
    }

    const lines: string[] = [];
    const queryMsg = query ? ` (query: "${query}")` : '';
    lines.push(`\nRecord Count: ${tableName}${queryMsg}`);
    lines.push("  " + "\u2500".repeat(50));
    lines.push(`  Count:  ${count}`);
    lines.push("  " + "\u2500".repeat(50));

    return lines;
  }

  /**
   * Format grouped aggregate result for display.
   * Returns lines for console output, or JSON string if jsonOutput is true.
   */
  formatGroupedResult(groups: any[], tableName: string, jsonOutput: boolean): string[] {
    if (jsonOutput) {
      return [JSON.stringify({ groupCount: groups.length, groups, table: tableName }, null, 2)];
    }

    const lines: string[] = [];

    if (groups.length === 0) {
      lines.push(`\nNo grouped results for table "${tableName}".`);
      return lines;
    }

    lines.push(`\nGrouped Aggregate Results: ${tableName} (${groups.length} group${groups.length === 1 ? '' : 's'})`);
    lines.push("  " + "\u2500".repeat(90));

    for (const [index, group] of groups.entries()) {
      // Display group-by fields
      const groupLabel = (group.groupby_fields || [])
        .map((f: any) => `${f.field}=${f.display_value || f.value}`)
        .join(', ');

      lines.push(`  Group ${index + 1}: ${groupLabel}`);

      // Display stats for this group
      const stats = group.stats || {};
      if (stats.count !== undefined) {
        lines.push(`    Count:  ${stats.count}`);
      }

      for (const [name, value] of statRows(stats)) {
        lines.push(`    ${name}:  ${value}`);
      }

      if (index < groups.length - 1) {
        lines.push("");
      }
    }

    lines.push("  " + "\u2500".repeat(90));

    return lines;
  }
}
