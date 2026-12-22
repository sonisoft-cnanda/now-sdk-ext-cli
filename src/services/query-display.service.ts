import {type Page} from '../common/paging.js'
import {describeFormat, type RecordFileFormat} from '../common/record-file.js'

 

/** Pads to a column width, and keeps one space when the value is as wide as the column or wider. */
const fit = (value: string, width: number): string => (value.length >= width ? `${value} ` : value.padEnd(width))

/** A reference arrives as {link, value} (or {display_value, value}): print what it holds, not "[object Object]". */
const cell = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return String(value);
  const reference = value as {display_value?: unknown; value?: unknown};
  if (typeof reference.display_value === 'string' && reference.display_value) return reference.display_value;
  if (typeof reference.value === 'string') return reference.value;
  return JSON.stringify(value);
};

/**
 * "3 records", or "20 of 1432 records" when the instance reported a total (X-Total-Count): how many matched,
 * of which this many came back.
 */
const counted = (count: number, total: number | undefined, noun: string): string => {
  const plural = (n: number): string => `${noun}${n === 1 ? '' : 's'}`
  return total === undefined ? `${count} ${plural(count)}` : `${count} of ${total} ${plural(total)}`
}

/** The longest value printed for one column of a single record; longer ones are cut and marked. */
const RECORD_VALUE_WIDTH = 100

export class QueryDisplayService {
  /**
   * Format app search results for display.
   * Returns lines for console output, or JSON string if jsonOutput is true.
   *
   * With a page, where it sits and whether more applications match: as data in JSON (more, total, next), and in
   * the text as a count and the command for the next page.
   */
  formatAppResults(apps: any[], searchTerm: string, jsonOutput: boolean, options: {next?: string; page?: Page; total?: number} = {}): string[] {
    const {page} = options;
    if (jsonOutput) {
      return [JSON.stringify({
        apps, count: apps.length, search: searchTerm,
        ...(page ? {
          limit: page.limit, more: page.more, offset: page.offset, ...(page.total === undefined ? {} : {total: page.total}),
          ...(page.more && options.next ? {next: {command: options.next, offset: page.nextOffset}} : {}),
        } : {}),
      }, null, 2)];
    }

    const lines: string[] = [];

    if (apps.length === 0) {
      // Past the end, or a page of applications this user may not read: the total says which.
      if (page && page.total !== undefined && page.total > 0) {
        lines.push(`\nNo applications on this page (--offset ${page.offset}); "${searchTerm}" matches ${page.total} in all.`);
        if (page.more && options.next) lines.push(`  Next page: ${options.next}`);
        return lines;
      }

      lines.push(`\nNo applications found matching "${searchTerm}".`);
      return lines;
    }

    // "results 21-40 of 59" on a page after the first; "20 of 59 results" on the first.
    const span = page && page.total !== undefined && page.offset > 0
      ? `results ${page.offset + 1}-${page.offset + apps.length} of ${page.total}`
      : counted(apps.length, options.total, 'result');
    lines.push(`\nApplication Search: "${searchTerm}" (${span})`);
    lines.push("  " + "\u2500".repeat(90));
    lines.push(
      "  " +
        "Name".padEnd(30) +
        "Scope".padEnd(30) +
        "Version".padEnd(12) +
        "Active".padEnd(10) +
        "Source"
    );
    lines.push("  " + "\u2500".repeat(90));

    for (const app of apps) {
      const name = String(app.name || app.title || '');
      const scope = String(app.scope || '');
      const version = String(app.version || '');
      const active = String(app.active ?? '');
      const source = String(app.source || '');

      lines.push(
        "  " +
          (name.length > 28 ? name.slice(0, 25) + '...' : name).padEnd(30) +
          (scope.length > 28 ? scope.slice(0, 25) + '...' : scope).padEnd(30) +
          version.padEnd(12) +
          active.padEnd(10) +
          source
      );
    }

    lines.push("  " + "\u2500".repeat(90));

    if (page?.more) {
      const rest = page.total === undefined
        ? 'More applications may match'
        : `${page.total - page.offset - apps.length} more of ${page.total} matching applications are not on this page`;
      lines.push(`  ${rest}. Next page: ${options.next ?? `--offset ${page.nextOffset}`}`);
    } else if (page && page.offset > 0) {
      lines.push(`  This is the last page: no applications after ${page.offset + apps.length}${page.total === undefined ? '' : ` of ${page.total}`}.`);
    }

    return lines;
  }

  /**
   * Format column listing results for display.
   * Returns lines for console output, or JSON string if jsonOutput is true.
   */
  formatColumnsResults(fields: any[], tableName: string, searchTerm: string | undefined, jsonOutput: boolean): string[] {
    if (jsonOutput) {
      return [JSON.stringify({ count: fields.length, fields, search: searchTerm, table: tableName }, null, 2)];
    }

    const lines: string[] = [];

    if (fields.length === 0) {
      const searchMsg = searchTerm ? ` matching "${searchTerm}"` : '';
      lines.push(`\nNo columns found on table "${tableName}"${searchMsg}.`);
      return lines;
    }

    const searchMsg = searchTerm ? ` matching "${searchTerm}"` : '';
    lines.push(`\nColumns on "${tableName}"${searchMsg} (${fields.length} field${fields.length === 1 ? '' : 's'})`);
    lines.push("  " + "\u2500".repeat(90));
    lines.push(
      "  " +
        "Name".padEnd(25) +
        "Label".padEnd(25) +
        "Type".padEnd(15) +
        "Max Length".padEnd(12) +
        "Mandatory".padEnd(12) +
        "Read Only"
    );
    lines.push("  " + "\u2500".repeat(90));

    for (const field of fields) {
      lines.push(
        "  " +
          fit(field.name || "", 25) +
          fit(field.label || "", 25) +
          fit(field.internalType || field.type || "", 15) +
          String(field.maxLength ?? "").padEnd(12) +
          String(field.mandatory ?? false).padEnd(12) +
          String(field.readOnly ?? false)
      );
    }

    lines.push("  " + "\u2500".repeat(90));

    return lines;
  }

  /**
   * Format one record, read by its sys_id, for display.
   *
   * The JSON document is the one a query returns, with the record as the only entry of `records`, so a caller reads
   * both the same way. The text is a line for each column, since a table row has room for six.
   */
  formatRecord(record: Record<string, unknown>, tableName: string, jsonOutput: boolean, options: {fields?: string; sysId?: string} = {}): string[] {
    if (jsonOutput) return this.formatTableResults([record], tableName, true);

    // As in the table: the columns named with --fields, in that order; without it every column, by name.
    const named = (options.fields ?? '').split(',').map(field => field.trim()).filter(Boolean);
    const available = Object.keys(record);
    const columns = named.length > 0 ? named.filter(field => available.includes(field)) : available.sort((a, b) => a.localeCompare(b));
    const width = Math.max(0, ...columns.map(column => column.length)) + 2;

    const lines: string[] = [];
    // The sys_id is in the heading whether or not it is among the columns asked for.
    lines.push(`\nRecord: ${tableName} ${options.sysId ?? cell(record.sys_id)} (${columns.length} column${columns.length === 1 ? '' : 's'})`);
    lines.push("  " + "\u2500".repeat(90));

    let cut = false;
    for (const column of columns) {
      const value = cell(record[column]).replaceAll(/\s+/g, ' ');
      if (value.length > RECORD_VALUE_WIDTH) cut = true;
      const shown = value.length > RECORD_VALUE_WIDTH ? value.slice(0, RECORD_VALUE_WIDTH - 3) + '...' : value;
      lines.push(("  " + column.padEnd(width) + shown).trimEnd());
    }

    lines.push("  " + "\u2500".repeat(90));
    if (cut) lines.push('  Values ending in ... are cut to fit. --json returns them whole.');

    return lines;
  }

  /**
   * Format syslog query results for display.
   * Returns lines for console output, or JSON string if jsonOutput is true.
   */
  formatSyslogResults(records: any[], jsonOutput: boolean, options: {limit?: number; query?: string} = {}): string[] {
    // A read that returned as many entries as it was allowed may have left some behind. Nothing tells the two
    // cases apart except this, so it is said in both outputs.
    const limitReached = options.limit !== undefined && records.length >= options.limit;
    if (jsonOutput) {
      return [JSON.stringify({
        count: records.length,
        // `more` is the key every list command uses for "more may match"; limitReached says the same, and stays.
        ...(options.limit === undefined ? {} : { limit: options.limit, limitReached, more: limitReached }),
        ...(options.query === undefined ? {} : { query: options.query }),
        records,
      }, null, 2)];
    }

    const lines: string[] = [];

    if (records.length === 0) {
      lines.push('\nNo syslog records found.');
      return lines;
    }

    lines.push(`\nSyslog Records (${records.length} record${records.length === 1 ? '' : 's'})`);
    lines.push("  " + "\u2500".repeat(100));
    lines.push(
      "  " +
        "Created On".padEnd(22) +
        "Level".padEnd(10) +
        "Source".padEnd(25) +
        "Message"
    );
    lines.push("  " + "\u2500".repeat(100));

    for (const record of records) {
      const createdOn = String(record.sys_created_on || '');
      const level = String(record.level || '');
      const source = String(record.source || '');
      const message = String(record.message || '');
      const truncatedMsg = message.length > 60 ? message.slice(0, 57) + '...' : message;

      lines.push(
        "  " +
          createdOn.padEnd(22) +
          level.padEnd(10) +
          (source.length > 23 ? source.slice(0, 20) + '...' : source).padEnd(25) +
          truncatedMsg
      );
    }

    lines.push("  " + "\u2500".repeat(100));
    if (limitReached) {
      lines.push(`  Stopped at --limit ${options.limit}; more entries may match. Raise --limit, or narrow the read with --since, --level or --query.`);
    }

    return lines;
  }

  /**
   * Format generic table query results for display.
   * Returns lines for console output, or JSON string if jsonOutput is true.
   */
  formatTableResults(records: any[], tableName: string, jsonOutput: boolean, options: {fields?: string; limit?: number; next?: string; page?: Page; total?: number} = {}): string[] {
    const {page} = options
    if (jsonOutput) {
      // Where the page sits and whether more match, as data: `more` and `next` say whether to read again, and how.
      return [JSON.stringify({
        count: records.length, records, table: tableName,
        ...(page ? {
          limit: page.limit, more: page.more, offset: page.offset, ...(page.total === undefined ? {} : {total: page.total}),
          ...(page.more && options.next ? {next: {command: options.next, offset: page.nextOffset}} : {}),
        } : {}),
      }, null, 2)];
    }

    const lines: string[] = [];

    if (records.length === 0) {
      // Past the end, or a page whose records this user may not read: the total says which.
      if (page && page.total !== undefined && page.total > 0) {
        lines.push(`\nNo records on this page of "${tableName}" (--offset ${page.offset}); the query matches ${page.total} in all.`)
        if (page.more && options.next) lines.push(`  Next page: ${options.next}`)
        return lines
      }

      lines.push(`\nNo records found in table "${tableName}".`);
      return lines;
    }

    // "records 21-40 of 59" when this is not the first page or not the whole result; "59 records" when it is.
    const span = page && page.total !== undefined && (page.offset > 0 || page.more)
      ? `records ${page.offset + 1}-${page.offset + records.length} of ${page.total}`
      : counted(records.length, options.total, 'record')
    lines.push(`\nQuery Results: ${tableName} (${span})`);
    lines.push("  " + "\u2500".repeat(90));

    // The columns the caller named with --fields are shown as named: all of them, in that order, sys_id included.
    // Without --fields the table shows the first six and leaves sys_id out, and says so below. It used to drop
    // sys_id even when it was asked for, and drop the seventh column on without a word.
    const named = (options.fields ?? '').split(',').map(field => field.trim()).filter(Boolean);
    const available = Object.keys(records[0]);
    const columns = named.length > 0 ? named.filter(field => available.includes(field)) : available.filter(k => k !== 'sys_id');
    const displayColumns = named.length > 0 ? columns : columns.slice(0, 6);
    const hidden = named.length > 0 ? [] : available.filter(column => !displayColumns.includes(column));
    // Calculate column widths (min 10, max 34: a sys_id is 32 characters and must never be cut)
    const colWidths = displayColumns.map(col => {
      const maxDataLen = Math.max(
        col.length,
        ...records.map(r => cell(r[col]).length)
      );
      return Math.min(Math.max(maxDataLen + 2, 10), 34);
    });

    // Header row
    lines.push(
      "  " + displayColumns.map((col, i) => col.padEnd(colWidths[i])).join('')
    );
    lines.push("  " + "\u2500".repeat(90));

    // Data rows
    let cut = false;
    for (const record of records) {
      lines.push(
        "  " + displayColumns.map((col, i) => {
          const val = cell(record[col]).replaceAll(/\s+/g, ' ');
          if (val.length <= colWidths[i] - 2) return val;
          cut = true;
          return val.slice(0, Math.max(0, colWidths[i] - 5)) + '...';
        }).map((val, i) => val.padEnd(colWidths[i])).join('')
      );
    }

    lines.push("  " + "\u2500".repeat(90));

    // Whatever this table left out, it says: a result that looks complete and is not costs more than a longer one.
    const notes: string[] = [];
    if (hidden.length > 0) {
      const shown = hidden.slice(0, 12).join(', ');
      notes.push(`${hidden.length} more column${hidden.length === 1 ? '' : 's'} not shown: ${shown}${hidden.length > 12 ? ', ...' : ''}. Name the ones you want with --fields, or use --json.`);
    }

    if (cut) notes.push('Values ending in ... are cut to fit. --json returns them whole.');
    if (page?.more) {
      // Said as a count when the instance gave one: "may match" left a reader to guess whether to read again.
      const rest = page.total === undefined ? 'More records may match' : `${page.total - page.offset - records.length} more of ${page.total} matching records are not on this page`
      notes.push(`${rest}. Next page: ${options.next ?? `--offset ${page.nextOffset}`}`)
    } else if (page && page.offset > 0) {
      notes.push(`This is the last page: no records after ${page.offset + records.length}${page.total === undefined ? '' : ` of ${page.total}`}.`)
    } else if (!page && options.limit !== undefined && records.length >= options.limit) {
      notes.push(`Stopped at --limit ${options.limit}; more records may match. Raise --limit, or count them with nex aggregate count.`);
    }

    for (const note of notes) lines.push(`  ${note}`);

    return lines;
  }

  /**
   * What --output wrote: where, how many of how many, the first three records, and the next page when one is left.
   * The records themselves are in the file; this is what goes to the output instead.
   */
  formatWrittenRecords(written: {
    fields: string[]; file: string; format: RecordFileFormat; json: boolean; more: boolean; next?: string; offset: number; pages: number;
    preview: Array<Record<string, unknown>>; query: string; table: string; total?: number; written: number;
  }): string[] {
    // Counted by the instance and not returned: records this user may not read. Known only when every page was read.
    const unreturned = !written.more && written.offset === 0 && written.total !== undefined ? Math.max(written.total - written.written, 0) : 0
    if (written.json) {
      return [JSON.stringify({
        fields: written.fields, file: written.file, format: written.format, query: written.query, table: written.table,
        written: written.written, ...(written.total === undefined ? {} : {total: written.total}), more: written.more, offset: written.offset,
        pages: written.pages, ...(written.more && written.next ? {next: {command: written.next}} : {}), ...(unreturned ? {unreturned} : {}),
        preview: written.preview,
      }, null, 2)]
    }

    // Pages by sys_id pick up records created while they are read, so more can be written than matched at the start.
    const of = written.total === undefined ? '' : written.written > written.total
      ? ` (${written.total} matched when the read began; the rest were created while it ran)`
      : ` of ${written.total} matching`
    const lines = [
      `\nWrote ${written.written} record${written.written === 1 ? '' : 's'}${of} to ${written.file}`,
      `  ${describeFormat(written.format)}, ${written.pages} page${written.pages === 1 ? '' : 's'} read${written.fields.length > 0 ? `; fields: ${written.fields.join(', ')}` : ''}.`,
    ]
    if (written.preview.length > 0) {
      lines.push(`  First ${written.preview.length}:`)
      for (const record of written.preview) {
        const line = JSON.stringify(record)
        lines.push(`    ${line.length > 160 ? `${line.slice(0, 157)}...` : line}`)
      }
    }

    if (written.more) {
      const rest = written.total === undefined ? 'More records may match' : `${written.total - written.offset - written.written} more of ${written.total} matching records are not in the file`
      lines.push(`  ${rest}. Next page, added to the same file: ${written.next ?? ''}`)
    } else {
      lines.push('  Every matching record this user may read is in the file.')
    }

    if (unreturned) lines.push(`  ${unreturned} counted by the instance were not returned: records this user may not read.`)
    return lines
  }
}
