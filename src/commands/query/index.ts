/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { checkRecordFile, RECORD_FILE_FORMATS, RecordFile, RecordFileError, recordFileFormat, RecordPages, TableAPIRequest } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { queryHint, writeHints } from '../../common/hints.js'
import { inStableOrder, pageOf, shellWord } from '../../common/paging.js'
import { fieldList, schemaReader, validateFields } from '../../common/query-fields.js'
import { referenceText } from '../../common/reference-value.js'
import { tableArg } from '../../common/table-arg.js'
import { tableRecords } from '../../common/table-result.js'
import { QueryDisplayService, type Traversal } from '../../services/query-display.service.js'

/**
 * What --sys-id accepts. A sys_id is 32 hexadecimal characters on nearly every record, but a few platform records
 * have other ids ("global", "sysverb_query"), so this is the set of characters such an id is made of. It leaves out
 * everything that means something in an encoded query (^, =, a space), so the value cannot add a condition.
 */
const SYS_ID = /^\w{1,32}$/

/** The page size of --all when --limit is not given. */
const ALL_PAGE_SIZE = 1000
/** The most core reads in one page. */
const MAX_PAGE_SIZE = 10_000

export class Query extends AuthenticatedCommand<typeof Query> {

  static args = {table: tableArg}
static description = 'Returns one page of records from one table: --limit records (20 by default) from --offset (0). Without ' +
    '--fields every column is returned.\n\n' +
    'Whether more records match is said, never left to guess. The instance reports how many records the query ' +
    'matches in all, and when more exist than this page holds, the text ends with how many more and the exact ' +
    'command for the next page, --offset filled in; --json carries more, total and next {command, offset}. Read ' +
    'until more is false. Without a total, more is null (unknown) and --all fails. ' +
    'A single page reports coverage.state=partial in JSON if fewer rows arrive than expected in that window. ' +
    'Even more=false does not prove all rows were returned. A page shorter than --limit is not the end: the instance leaves out records this user ' +
    'may not read after counting them, so go by more, not by the number of rows. A single page takes any --limit; with --all or --output it is at most 10000.\n\n' +
    '--all reads pages of 1000 records unless --limit says otherwise. Without --output, traversal (when available) ' +
    'reports windows with fewer rows than expected. Windows can overlap: gaps do not count distinct missing rows. ' +
    'differenceFromInitial is rows returned minus the initial count remaining after --offset, or null if stopped or unknown. ' +
    'A zero difference can hide gaps; neither measure proves completeness or explains a shortfall.\n\n' +
    '--output writes the records to a file instead of the output, a page at a time: JSON Lines (.jsonl, the ' +
    'default), a JSON array (.json) or CSV (.csv). The output then says how many were written of how many match, ' +
    'shows the first three, and names the next page, which --append adds to the same file. An existing file is ' +
    'never overwritten. For a large result, write it to a file and read the file in parts.\n\n' +
    'Records are sorted by sys_id unless the query has its own ^ORDERBY, so that one page does not repeat or ' +
    'skip records of another.\n\n' +
    'Before the read, every field named in --query and --fields is looked up among the columns of the table, ' +
    'inherited ones included; a dot-walk is followed along the reference of each column. The instance ignores a condition on ' +
    'a field the table does not have and returns what the rest of the query matches, so an unknown field fails ' +
    'with exit code 1 and names the column it most likely meant. A condition whose field cannot be read from it, ' +
    'or a table whose columns cannot be read, is reported on stderr as not checked, and the read goes ahead. ' +
    '--no-validate skips the check, which costs a few reads of the dictionary.\n\n' +
    'A response without a list of records fails with exit code 1; it is never shown as no records.\n\n' +
    'With --sys-id it reads one record: the one with that sys_id. When the table has no such record, or this user ' +
    'cannot read it, the command fails with exit code 1. --sys-id cannot be combined with --query, and --limit does ' +
    'not apply.\n\n' +
    'Text output is a table. With --fields it shows the columns named, in that order. Without --fields it shows the ' +
    'first six and leaves sys_id out, and a line under the table names the columns it did not show. Long values ' +
    'are cut and marked with ...; --json returns every value whole. With --sys-id the text is one line for each ' +
    'column: every column in alphabetical order, or the ones named with --fields.\n\n' +
    'Encoded query: field=value, joined with ^ (AND) or ^OR. Operators include !=, >, <, LIKE, STARTSWITH, IN and ' +
    'ISEMPTY. Sort with ^ORDERBYfield or ^ORDERBYDESCfield. --fields accepts dot-walked references such as ' +
    'caller_id.email. --display-value returns labels ("New") in place of stored values ("1").';
static examples = [
    {
      description: 'Query active incidents',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "active=true" --limit 10',
    },
    {
      description: 'Every matching record, to a file a page at a time; the output says how many and shows the first three',
      command: '<%= config.bin %> <%= command.id %> incident --query "active=true" --fields number,short_description --all --output incidents.jsonl',
    },
    {
      description: 'The next page: what the output names when more records match',
      command: '<%= config.bin %> <%= command.id %> incident --query "active=true" --limit 50 --offset 50 --json',
    },
    {
      description: 'Read one record by its sys_id, as JSON',
      command: '<%= config.bin %> <%= command.id %> incident --sys-id 9c573169c611228700193229fff72400 --json',
    },
  ]
static flags = {
    'table': Flags.string({
      char: 't',
      description: 'Table name. Also accepted as the first argument: nex query incident',
      required: true,
    }),
    'query': Flags.string({
      char: 'q',
      description: 'ServiceNow encoded query string. Not with --sys-id',
      required: false,
      default: '',
    }),
    'sys-id': Flags.string({
      description: 'Read the one record with this sys_id, and fail with exit code 1 when there is none. Normally ' +
        '32 hexadecimal characters; a few platform records have other ids, so letters, digits and _ are accepted, ' +
        '32 characters at most. Not with --query',
      required: false,
    }),
    'fields': Flags.string({
      char: 'f',
      description: 'Comma-separated list of fields to return',
      required: false,
    }),
    'display-value': Flags.boolean({
      char: 'd',
      description: 'Return display values instead of internal values',
      required: false,
      default: false,
    }),
    'limit': Flags.integer({
      char: 'l',
      description: 'Records per page. Default 20; at most 10000 with --all or --output. Does not apply with --sys-id',
      required: false,
      default: 20,
      min: 1,
    }),
    'all': Flags.boolean({
      description: 'Read every page, until no more records match: --limit is then the page size, 1000 unless given. ' +
        'With --output the records go to the file a page at a time; without it they are all printed',
      required: false,
      default: false,
    }),
    'append': Flags.boolean({
      description: 'Add the records to the --output file when it exists. Without it an existing file is refused. Not for .json',
      required: false,
      default: false,
    }),
    'output': Flags.string({
      char: 'o',
      description: 'Write the records to this file, not to the output, which then says how many were written and shows the ' +
        'first three. The format follows the extension: .jsonl (one record per line; the default), .json (an array), .csv',
      required: false,
    }),
    'output-format': Flags.option({
      description: 'The format of the --output file, when its extension does not say: jsonl, json or csv',
      options: RECORD_FILE_FORMATS,
      required: false,
    })(),
    'offset': Flags.integer({
      description: 'Skip this many matching records: the page to read. The output names the next page\'s --offset when more match',
      required: false,
      default: 0,
      min: 0,
    }),
    'validate': Flags.boolean({
      allowNo: true,
      description: 'Check the fields of --query and --fields against the columns of the table before the read, and fail ' +
        'on one it does not have. Default on; --no-validate sends the query unchecked',
      required: false,
      default: true,
    }),
    'json': Flags.boolean({
      char: 'j',
      description: 'Output results as JSON',
      required: false,
      default: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['records', 'rows', 'table api', 'select', 'list', 'get', 'find', 'sys_id', 'one record', 'page', 'paging', 'offset', 'next page', 'all records', 'export', 'file', 'csv', 'jsonl', 'save'],
    output: '{table, count, records[], offset, limit, total, more, next{command, offset}, coverage?{state, expectedInWindow, returned, unreturned}}: more is null without a total; next gives a page to try. With --all alone: traversal?{windowsRead, windowsWithGaps, gapObserved, initialTotal, returned, differenceFromInitial}. With --output: {file, format, written, total, pages, more, next{command}, preview[3]}. With --sys-id, records holds the one record',
    seeAlso: ['aggregate count', 'task find', 'query syslog'],
    useFor: [
      'reading data records from any table by name: incidents, users, CIs',
      'finding records by field values with an encoded query',
      'reading one record whose sys_id is known',
      'every record that matches, to a file to read in parts',
    ],
    useInstead: [
      {command: 'table', for: 'what a table is made of and what acts on it: columns, rules, policies, access controls, form'},
      {command: 'schema', for: 'the columns of a table (rather than sys_dictionary)'},
      {command: 'schema field', for: 'the choice values of a column (rather than sys_choice)'},
      {command: 'behavior', for: 'business rules, client scripts and policies on a table (rather than sys_script and its siblings)'},
      {command: 'aggregate count', for: 'how many records match (a query returns 20 by default)'},
      {command: 'task find', for: 'one task by its number, such as INC0010001'},
      {command: 'search', for: 'text inside scripts'},
      {command: 'query syslog', for: 'system log entries'},
      {command: 'record deleted', for: 'a record that was deleted: it is no longer in its table'},
      {command: 'record history', for: 'what a record held before, and who changed it (rather than sys_audit)'},
    ],
  }
  static positionalFlags = {table: true}
static summary = 'Read records from any table, filtered by an encoded query. The general-purpose reader.'

  /** --sys-id names one record, so it cannot come with a query, and it has to be a value a sys_id can have. */
  protected checkInput(): void {
    const sysId = this.flags['sys-id']
    const {bin} = this.config
    const output = this.flags.output as string | undefined
    if ((this.flags.append || this.flags['output-format']) && !output) {
      throw usageError(`--${this.flags.append ? 'append' : 'output-format'} goes with --output, which names the file.`, [
        `${bin} query ${this.flags.table ?? '<table>'} --all --output records.jsonl`,
      ])
    }

    if (sysId !== undefined && (this.flags.all || output)) {
      throw usageError('--sys-id reads one record, so --all and --output do not apply.', [`${bin} query ${this.flags.table ?? '<table>'} --sys-id <sys_id>`])
    }

    if ((this.flags.all || output) && this.pageSize() > MAX_PAGE_SIZE) {
      throw usageError(`--limit is the records per page here, at most ${MAX_PAGE_SIZE}: ${this.flags.limit} was given.`, [`The same records, whatever their number: ${this.allPages()}`])
    }

    if (output) this.checkOutput(output)
    if (sysId === undefined) return
    const table = this.flags.table ?? '<table>'
    if (this.flags.query) {
      throw usageError('--sys-id reads one record by its sys_id, so it cannot be combined with --query.', [
        `One record: ${bin} query ${table} --sys-id <sys_id>`,
        `The records that match a condition: ${bin} query ${table} --query "<encoded query>"`,
      ])
    }

    if (!SYS_ID.test(sysId)) {
      throw usageError(`"${sysId}" is not a sys_id.`, [
        'A sys_id is normally 32 hexadecimal characters, such as 9c573169c611228700193229fff72400. Letters, digits and _ are accepted, 32 characters at most.',
        `To find a record by another column: ${bin} query ${table} --query "<column>=<value>"`,
      ])
    }
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Query);
    const sysId = flags['sys-id'];
    const print = (lines: string[]): void => {
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }
    };

    let found = true;

    // Before the read: a field the table does not have would be ignored by the instance, not refused.
    if (flags.validate) {
      await validateFields(schemaReader(this.instance), {bin: this.config.bin, fields: fieldList(flags.fields), query: flags.query, table: flags.table});
    }

    try {
      if (sysId === undefined) {
        this.log(`Querying table: ${flags.table}`);

        // A sort order, so that one page does not repeat or skip records of another: ORDERBYsys_id when the query
        // has none. The instance applies no fixed order otherwise.
        const queryParams: Record<string, any> = {
          sysparm_query: inStableOrder(flags.query || ''),
          sysparm_limit: flags.limit,
          sysparm_offset: flags.offset,
          sysparm_display_value: flags['display-value'] ? 'true' : 'false',
        };

        if (flags.fields) {
          queryParams.sysparm_fields = flags.fields;
        }

        if (flags.all || flags.output) {
          print(await this.readPages());
        } else {
          const {records, total} = await this.read(flags.table, queryParams);
          const page = pageOf(records.length, flags.offset, flags.limit, total);
          print(new QueryDisplayService().formatTableResults(records, flags.table, flags.json ?? false,
            {fields: flags.fields, limit: flags.limit, next: page.nextOffset === undefined ? undefined : this.nextPage(page.nextOffset), page, total}));
        }
      } else {
        this.log(`Reading ${flags.table} record ${sysId}`);
        const lines = await this.readRecord(flags.table, sysId, {displayValue: flags['display-value'], fields: flags.fields, json: flags.json ?? false});
        found = lines !== undefined;
        print(lines ?? []);
      }

      // The result stands; this names the command built for what was just read.
      if (found) writeHints([queryHint(flags.table, flags.query)]);

    } catch (error) {
      this._logger.error("Error occurred when querying table.", error as Error);
      this.error(error as Error);
    }

    // Outside the try: this is the answer to the read, not a failure of the request.
    if (!found) {
      this.error(`No record with sys_id ${sysId} in table ${flags.table}.`, {
        code: 'not_found',
        suggestions: [
          'The record does not exist, or this user is not allowed to read it.',
          `To find a record by another column: ${this.config.bin} query ${flags.table} --query "<column>=<value>"`,
        ],
      });
    }
  }

  /** This command line with --all and without --limit: every record it asks for. */
  private allPages(): string {
    const {flags} = this
    const words = [this.config.bin, 'query', flags.table as string]
    if (flags.query) words.push('--query', shellWord(flags.query as string))
    if (flags.fields) words.push('--fields', shellWord(flags.fields as string))
    if (flags['display-value']) words.push('--display-value')
    words.push('--all')
    if (flags.output) words.push('--output', shellWord(flags.output as string))
    if (flags['output-format']) words.push('--output-format', flags['output-format'] as string)
    if (flags.append) words.push('--append')
    if (flags.auth) words.push('--auth', shellWord(flags.auth as string))
    return words.join(' ')
  }

  /** A file that cannot be written as asked is refused as a usage error, in this command's own flags. */
  private checkOutput(output: string): void {
    try {
      checkRecordFile(output, recordFileFormat(output, this.flags['output-format'] as string | undefined), Boolean(this.flags.append))
    } catch (error) {
      if (!(error instanceof RecordFileError)) throw error
      const advice: Record<string, string[]> = {
        append_json: ['--append works with JSON Lines and CSV: --output records.jsonl'],
        exists: ['Add these records to it: --append', 'Or write to another file.'],
        format_name: [`A file in that format: --output records.${output.toLowerCase()}`, `The format of a file whose name does not say it: --output-format ${output.toLowerCase()}`],
      }
      throw usageError(error.code === 'format_name' ? `--output names the file to write, and "${output}" looks like a format.` : error.message, advice[error.code] ?? error.suggestions)
    }
  }

  /** The command that reads the page at `offset`: this command line with that --offset, as the caller typed it. */
  private nextPage(offset: number): string {
    const {flags} = this
    const words = [this.config.bin, 'query', flags.table as string]
    if (flags.query) words.push('--query', shellWord(flags.query as string))
    if (flags.fields) words.push('--fields', shellWord(flags.fields as string))
    if (flags['display-value']) words.push('--display-value')
    if (flags.validate === false) words.push('--no-validate')
    words.push('--limit', String(this.pageSize()), '--offset', String(offset))
    // The next page goes to the same file, added to it. A JSON array cannot be added to: that page needs a file of its own.
    if (flags.output) {
      const output = flags.output as string
      if (recordFileFormat(output, flags['output-format'] as string | undefined) === 'json') words.push('--output', shellWord(output.replace(/(\.[^./]*)?$/, `-${offset}$1`)))
      else words.push('--output', shellWord(output), '--append')
    }

    if (flags['output-format']) words.push('--output-format', flags['output-format'] as string)
    if (flags.json) words.push('--json')
    if (flags.auth) words.push('--auth', shellWord(flags.auth as string))
    return words.join(' ')
  }

  /** Records per page: --limit, or 1000 with --all when --limit was not given. */
  private pageSize(): number {
    const given = this.argv.some(word => word === '--limit' || word === '-l' || word.startsWith('--limit=') || /^-l\d/.test(word))
    return this.flags.all && !given ? ALL_PAGE_SIZE : this.flags.limit as number
  }

  /** The records of one read, and how many matched in all when the instance says. A response without a list fails. */
  private async read(table: string, queryParams: Record<string, any>): Promise<{records: Array<Record<string, any>>; total?: number}> {
    return tableRecords(await new TableAPIRequest(this.instance).get<{ result: any[] }>(table, queryParams), table);
  }

  /**
   * --all and --output: every page (or one), to the file a page at a time or collected for the output. Core's
   * RecordPages reads them: by sys_id when the order is its own, so that a table that changes meanwhile repeats and
   * skips nothing.
   */
  private async readPages(): Promise<string[]> {
    const {flags} = this
    const all = Boolean(flags.all)
    const append = Boolean(flags.append)
    const start = flags.offset as number
    const pageSize = this.pageSize()
    const fields = fieldList(flags.fields as string | undefined)
    const output = flags.output as string | undefined
    const file = output ? new RecordFile(output, recordFileFormat(output, flags['output-format'] as string | undefined), append) : undefined
    const kept: Array<Record<string, unknown>> = []
    const preview: Array<Record<string, unknown>> = []
    // Before anything is read: a file that cannot be written costs no request.
    file?.open()
    let result
    try {
      result = await new RecordPages(this.instance).read({
        all, displayValue: Boolean(flags['display-value']), fields, offset: start, pageSize, query: (flags.query as string) || '', table: flags.table as string,
        ...(all && !file ? {includeTraversal: true} : {}),
        onPage(records) {
          if (file) file.write(records, fields)
          else kept.push(...records)
          for (const record of records) if (preview.length < 3) preview.push(record)
        },
      })
      file?.close()
    } catch (error) {
      file?.abort()
      if (file && file.count > 0 && error instanceof Error) {
        error.message += ` ${file.path} holds the ${file.count} record${file.count === 1 ? '' : 's'} ${append ? 'added' : 'read'} before that.`
      }

      throw error
    }

    const {more, pages, repeated, total} = result
    // --offset is what this command takes: the end of the window that was read.
    const next = !all && more ? this.nextPage(start + pageSize) : undefined
    if (repeated > 0) process.stderr.write(`${repeated} record${repeated === 1 ? ' was' : 's were'} read twice while the pages were read (the table changed meanwhile) and given once.\n`)
    const display = new QueryDisplayService()
    if (!file) {
      const page = {count: kept.length, limit: pageSize, more, offset: start, ...(total === undefined ? {} : {total})}
      // Older Core builds ignore includeTraversal. Aggregate counts cannot reconstruct individual windows.
      const {traversal} = result as typeof result & {traversal?: Traversal}
      return display.formatTableResults(kept, flags.table as string, flags.json ?? false, {all, fields: flags.fields as string | undefined, limit: pageSize, next, page, total, traversal})
    }

    return display.formatWrittenRecords({
      all, append, fields, file: file.path, format: file.format, json: flags.json ?? false, limit: pageSize, more, next, offset: start, pages, preview,
      query: flags.query as string, table: flags.table as string, total, written: file.count,
    })
  }

  /** The lines for the one record with this sys_id, or undefined when the table returned no such record. */
  private async readRecord(table: string, sysId: string, options: {displayValue: boolean; fields?: string; json: boolean}): Promise<string[] | undefined> {
    const named = (options.fields ?? '').split(',').map(field => field.trim()).filter(Boolean);
    const asked = named.length === 0 || named.includes('sys_id');
    const {records} = await this.read(table, {
      sysparm_query: `sys_id=${sysId}`,
      sysparm_limit: 1,
      sysparm_display_value: options.displayValue ? 'true' : 'false',
      // The record that comes back is checked by its sys_id, so the sys_id is asked for whatever --fields names.
      ...(named.length > 0 ? {sysparm_fields: asked ? options.fields : [...named, 'sys_id'].join(',')} : {}),
    });

    // The Table API ignores a condition it cannot read and returns the rows the rest of the query matches. A row is
    // the record asked for only when it carries that sys_id.
    const match = records.find(record => referenceText(record?.sys_id).toLowerCase() === sysId.toLowerCase());
    if (match === undefined) return undefined;

    // Only what --fields named is printed: the sys_id was added to the request for the check above.
    const record = asked ? match : Object.fromEntries(Object.entries(match).filter(([column]) => column !== 'sys_id'));
    return new QueryDisplayService().formatRecord(record, table, options.json, {fields: options.fields, sysId: referenceText(match.sys_id)});
  }
}
