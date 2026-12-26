import {Flags} from '@oclif/core'
import {type ColumnRemoveResult, ColumnWriter} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {identifier, MetadataBaseCommand, type MetadataFlags, scopeFlags, scopeOptions} from '../../../common/metadata-command.js'
import {inputAsUsage, MetadataDisplayService, MetadataInputError, NAME} from '../../../services/metadata-display.service.js'

export default class MetadataColumnRemove extends MetadataBaseCommand<typeof MetadataColumnRemove> {
  static description = `Deletes the column and its data through the dictionary form's Delete Column action, here and on every instance its
DELETE capture is committed to, then checks what the platform did. There is no dry run: --confirm must be
<table>.<column>, naming the column exactly.

Rows holding a value are counted first and need --acknowledge-data-loss. The platform also deletes the onChange and
onCellEdit client scripts and the UI policy actions that name the column; those need
--acknowledge-dependent-deletes, and another application's are refused. A column that has choices of its own is
refused (column_has_choices, with their number): the platform keeps them, and once the column is gone no nex command
can remove them. Remove them first with nex metadata choice remove, or pass --acknowledge-orphan-choices to leave
them. Only a column the platform itself allows to
be deleted is removed: a u_ column, or a scoped application's own column (never a vendor column). The column must be
defined on --table itself, not on a table it extends. A u_ column of an installed Store application needs
--acknowledge-upgrade-skip.

Pass exactly one of --scope (a scope name, or global) and --scope-id: the column's application. The column's labels
and those dependents are verified deleted, each with a DELETE capture in --update-set, an In progress set of that
application which need not be your current set. The platform leaves the column's form elements and list elements
behind, and its choices and choice set when --acknowledge-orphan-choices was given; the result lists them and says
what removes each. Other references (UI policies, ACLs, scripts) are not checked. A refusal names its reason and
what to do next (error.metadata with --json); a --confirm that does not match, or another value that fails a
check, is a usage error (exit 2).

createdInThisSet true means the column was created in this set: if the set has never left this instance, move the
DELETEs that replaced its own captures to the application's Default (nex update-set move) rather than ship them.
Otherwise committing the set deletes the column wherever it exists; the result says what to do when the set that
created it never left. Remove such a column with that set.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table x_acme_ticket --column triage_note --confirm x_acme_ticket.triage_note --scope x_acme --update-set 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --table cmn_cost_center --column u_tier --confirm cmn_cost_center.u_tier --acknowledge-data-loss --scope global --update-set 0123456789abcdef0123456789abcdef --json',
  ]
  static flags = {
    ...scopeFlags,
    'acknowledge-data-loss': Flags.boolean({description: 'Required when rows hold a value in the column: the values are deleted with it.'}),
    'acknowledge-dependent-deletes': Flags.boolean({description: 'Required when the platform will delete client scripts or UI policy actions that name the column.'}),
    'acknowledge-orphan-choices': Flags.boolean({description: 'Required when the column has choices of its own: the platform keeps them, and without the column only the platform\'s own UI can remove them.'}),
    column: Flags.string({description: 'Column name, prefix included (u_ in Global).', required: true}),
    confirm: Flags.string({description: 'Type <table>.<column> exactly, to confirm the removal.', required: true}),
    table: Flags.string({description: 'Table name.', required: true}),
    'update-set': Flags.string({description: 'In progress update set of the column\'s application. The DELETE captures follow it.', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['field', 'drop column', 'delete column', 'delete field', 'dictionary', 'sys_dictionary', 'data loss'],
    output: '{table, column, sysId, scope{scope, sysId}, records, createdInThisSet, deleted{labels[], clientScripts[], uiPolicyActions[]}, captures[], leftovers{choices, choiceSet, formElements[], listElements[]}, capture{action, updateSetSysId, updateSetName, updateSetScope, recordScope, updateName, ...}, messages[]}',
    seeAlso: ['metadata column add', 'metadata choice remove', 'schema', 'aggregate count', 'update-set move', 'metadata layout set'],
    useFor: [
      'removing a custom column (field) and its data from a table',
      'shipping the removal of a column in an update set',
    ],
    useInstead: [
      {command: 'metadata layout set', for: 'taking a field off a form and keeping the column and its data'},
      {command: 'metadata list-layout set', for: 'taking a column out of a list and keeping it on the table'},
      {command: 'metadata delete', for: 'other application files; this is the command for a column'},
      {command: 'bulk update', for: 'emptying the values of a column and keeping the column'},
    ],
  }
  static summary = 'Remove a column from a table, deleting its data, with DELETE captures in an update set.'
  protected metadataAction = 'column remove'
  protected metadataTable = 'sys_dictionary'

  protected checkInput(): void {
    inputAsUsage(this, () => this.input())
  }

  public async run(): Promise<ColumnRemoveResult> {
    const {column, flags, options, table} = this.input()
    const result = await new ColumnWriter(this.instance).removeColumn(table, column, {...options, confirm: {column, table}, updateSet: options.updateSet!,
      ...(flags['acknowledge-data-loss'] === true ? {acknowledgeDataLoss: true} : {}),
      ...(flags['acknowledge-dependent-deletes'] === true ? {acknowledgeDependentDeletes: true} : {}),
      ...(flags['acknowledge-orphan-choices'] === true ? {acknowledgeOrphanChoices: true} : {})})
    const display = new MetadataDisplayService()
    const safe = display.columnRemoveResult(result)
    if (!this.jsonEnabled()) for (const line of display.columnRemoveSuccess(safe)) this.log(line)
    return safe
  }

  /** The command line, checked: the names, the confirmation and the application. Nothing here reads the instance. */
  private input() {
    const flags = this.flags as MetadataFlags
    const table = identifier(flags, 'table', NAME, true)!
    const column = identifier(flags, 'column', /^[a-z][a-z\d_]*$/, true)!
    if (flags.confirm !== `${table}.${column}`) throw new MetadataInputError('--confirm must name the table and column being removed, as <table>.<column>.')
    return {column, flags, options: scopeOptions(flags), table}
  }
}
