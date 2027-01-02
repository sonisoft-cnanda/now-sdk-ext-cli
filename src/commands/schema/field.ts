/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable perfectionist/sort-objects */
 
import {Args, Command, Errors, Flags} from '@oclif/core'
import { EffectiveSchema, isPolicyRefusal, isTableReadError, Logger, NowStringUtil, SchemaDiscovery, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import {type ColumnReport, readEvidence, requireDiagnostics} from '../../common/schema-evidence.js'
import { fieldArg, tableArg } from '../../common/table-arg.js'
import { nearest } from '../../common/usage-errors.js'
import { SchemaDisplayService } from '../../services/schema-display.service.js'
import {columnLines} from '../../services/schema-evidence-display.service.js'

export class Field extends AuthenticatedCommand<typeof Field> {

  static args = {table: tableArg, field: fieldArg}
static description = 'Returns one column of a table: label, type, maximum length, mandatory, read-only, default, the table a reference ' +
    'points to, the table that defines the column, and its choice values in list order.\n\n' +
    'Works for a column the table inherits: state on an incident is defined on task, and nex schema field incident ' +
    'state returns it, with the choice list incident has of its own. A dictionary override on the table is applied. ' +
    'Choices are the active ones in English; nex metadata choice get returns another language, and the inactive ones.\n\n' +
    'A column that does not exist on the table or its ancestors fails, and names the nearest column names.\n\n' +
    'Text output leaves out the default, comments and hint; --json has them. With --evidence, get active definition and setting sources instead, without labels, choices, comments or default contents. Unknown settings report their limits.';
static examples = [
    {
      description: 'Explain the category field on the incident table',
      command: '<%= config.bin %> <%= command.id %> --table incident --field category',
    },
    {
      description: 'Explain the state field, which incident inherits from task, with incident\'s own choices',
      command: '<%= config.bin %> <%= command.id %> --table incident --field state --json',
    },
    {description: 'Trace the definition and overrides for state', command: '<%= config.bin %> <%= command.id %> incident state --evidence --json'},
  ]
static flags = {
    evidence: Flags.boolean({description: 'Show caller-visible definition and setting evidence instead of ordinary details (off by default).'}),
    'table': Flags.string({
      char: 't',
      description: 'Table name. The column may be one the table inherits. Also accepted as the first argument',
      required: true,
    }),
    'field': Flags.string({
      aliases: ['column'],
      char: 'f',
      description: 'Column name to explain. Also accepted as the second argument (nex schema field incident state), and as --column',
      required: true,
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
    keywords: ['evidence', 'provenance', 'column', 'field', 'dictionary', 'choices', 'choice values', 'dropdown values', 'data type', 'inherited field', 'field definition', 'defining table', 'dictionary override'],
    output: '{field, table, definedOn, inherited, label, type, maxLength, mandatory, readOnly, referenceTable, default, overriddenOn, hint, comments, choices[{value, label}], choicesFrom}; --evidence: {result, evidence}',
    seeAlso: ['schema', 'metadata choice get'],
    useFor: [
      'the type, length, mandatory and read-only settings of one column',
      'the choice values a column accepts',
      'what table a reference column points to',
    ],
    useInstead: [
      {command: 'schema', for: 'every column of a table at once'},
      {command: 'metadata choice get', for: 'a choice list in another language, or with its inactive choices'},
      {command: 'query', for: 'the values that records hold in the column'},
    ],
  }
  static positionalFlags = {table: true, field: true}
static summary = 'Show one column of a table: type, length, mandatory, read-only and its choice values.'

  protected checkInput(): void {
    if (this.flags.evidence) requireDiagnostics('explainColumn')
  }

  async run(): Promise<ColumnReport | void> {
    const {args, flags} = await this.parse(Field);
    if (flags.evidence) {
      const report = await readEvidence(this.instance, flags.table, flags.field)
      if (!this.jsonEnabled()) for (const line of columnLines(report)) this.log(line)
      if (report.result.selected.basis === 'unknown') process.exitCode = 1
      return report
    }

    const displayService = new SchemaDisplayService();

    try {
      const schemaDiscovery = new SchemaDiscovery(this.instance);

      this.log(`Explaining field "${flags.field}" on table "${flags.table}"`);

      // Resolved over the whole chain: a column the table inherits is found, with the choice list and the
      // overrides that apply on this table. The older reader looked at the named table only.
      const effective = await new EffectiveSchema(this.instance).read(flags.table, {inlineChoices: 5000});
      const column = effective.columns.find(candidate => candidate.name === flags.field);
      if (!column) {
        const close = nearest(flags.field, effective.columns.map(candidate => candidate.name), 3, 3);
        // A dictionary cut short, or partly refused, cannot show that a column does not exist.
        const unread = effective.warnings.find(warning => warning.sourceTable === 'sys_dictionary');
        this.error(unread
          ? `No column "${flags.field}" among the columns of ${flags.table} that could be read; not all of them could: ${unread.message}`
          : `Table ${flags.table} has no column "${flags.field}", on itself or on the tables it extends.`, {
          exit: 1,
          suggestions: [...(close.length > 0 ? [`Did you mean: ${close.join(', ')}`] : []), `All its columns: ${this.config.bin} schema ${flags.table}`],
        });
      }

      // Comments live on the dictionary entry of the defining table; the older reader still fetches them.
      const warnings = effective.warnings.map(warning => warning.message);
      const entry = await schemaDiscovery.explainField(column.definedOn, flags.field).catch((error: unknown) => {
        if (isPolicyRefusal(error)) throw error;
        warnings.push('The comments and the help text of the column could not be read.');
      }) as undefined | {comments?: string; help?: string};
      const fieldInfo = {
        field: column.name,
        table: flags.table,
        definedOn: column.definedOn,
        inherited: column.inherited,
        label: column.label,
        type: column.type,
        maxLength: column.maxLength ?? 0,
        mandatory: column.mandatory,
        readOnly: column.readOnly,
        ...(column.reference ? {referenceTable: column.reference} : {}),
        ...(column.default ? {default: column.default} : {}),
        ...(column.overriddenOn ? {overriddenOn: column.overriddenOn} : {}),
        ...(column.hint ? {hint: column.hint} : {}),
        ...(entry?.comments ? {comments: entry.comments} : {}),
        ...(column.choices ? {choiceCount: column.choices.count, choices: column.choices.values ?? [], choicesFrom: column.choices.table} : {}),
        // What could not be read changes the answer: an override that was not seen leaves the inherited setting.
        ...(warnings.length > 0 ? {status: 'partial', warnings} : {}),
      };

      const lines = displayService.formatFieldExplanation(fieldInfo, (flags.json ?? false) ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      // An error this command raised on purpose is printed once, by oclif: it is not also logged at error.
      if (error instanceof Errors.CLIError) throw error;
      // A name that is not a table, often a label typed where the name belongs: say how to find the name.
      if (isTableReadError(error) && error.warning.code === 'not_found') {
        this.error(error.warning.message, {
          code: error.warning.code,
          exit: 1,
          suggestions: [`Find a table by its label or part of its name: ${this.config.bin} table --search "<text>"`],
        });
      }

      this._logger.error("Error occurred when explaining field.", error as Error);
      this.error(error as Error);
    }
  }
}
