import {Flags} from '@oclif/core'
import {ListLayoutWriter, type ListLayoutWriteResult, type MetadataWriteOptions} from '@sonisoft/now-sdk-ext-core'
import {readFileSync} from 'node:fs'

import {type CommandGuide} from '../../../common/command-guide.js'
import {identifier, MetadataBaseCommand, type MetadataFlags, scopeFlags, scopeOptions} from '../../../common/metadata-command.js'
import {inputAsUsage, MetadataDisplayService, MetadataInputError, NAME} from '../../../services/metadata-display.service.js'

/** The whole column list, in order: comma-separated, or a JSON array of strings in a file. */
export async function listColumns(flags: MetadataFlags): Promise<string[]> {
  return columnsOf(flags)
}

// Not async: checkInput() reads the file too, before a credential is looked for.
function columnsOf(flags: MetadataFlags): string[] {
  let columns: unknown
  if (flags['columns-file'] === undefined) {
    columns = typeof flags.columns === 'string' ? flags.columns.split(',').map(item => item.trim()) : undefined
  } else {
    try {
      columns = JSON.parse(readFileSync(flags['columns-file'] as string, 'utf8'))
    } catch {
      throw new MetadataInputError('The columns file must be a readable JSON array of strings.')
    }
  }

  if (!Array.isArray(columns) || columns.length === 0 || !columns.every(item => typeof item === 'string' && /^[a-z\d_]+(\.[a-z\d_]+)*$/i.test(item))) {
    throw new MetadataInputError('Supply the whole column list as field names, dot-walked as field.field.')
  }

  return columns as string[]
}

export default class MetadataListLayoutSet extends MetadataBaseCommand<typeof MetadataListLayoutSet> {
  static description = `Replaces the columns of the table's list for one view through the List Layout page: the columns given become the
list, in that order, and a column left out is dropped from it. It then checks the saved columns, the list's
application and the capture. Read the current list first with nex metadata list-layout get.

Columns are field names, dot-walked as field.field, given as --columns (comma-separated) or --columns-file (a JSON
array of strings); one of the two is required, a column may appear once, and each must be one the List Layout page
offers. --view is a view name; omit it for the Default view. Only the table's own list is changed, never a related
list or a user's personalized list. A table with no list of its own gets one ("created": true). Only the global
domain is handled: a list or a user in another domain is refused.

Pass exactly one of --scope (a scope name, or global) and --scope-id: the list's application. --update-set must be
an In progress set of that application and your current set for it (nex update-set use). The platform captures the
list as one List Layout file, sys_ui_list_<table>_<view> (null for the Default view), and replaces the sys_ui_list
record on every save, so its sys_id changes. For a list of an installed Store application, pass
--acknowledge-upgrade-skip: upgrades of that application then skip the file. "previousColumns" in the result puts
the list back. A refusal names its reason and what to do next (error.metadata with --json).`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table cmn_cost_center --columns "name,code,manager,valid_from" --scope global --update-set 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --table sn_grc_indicator --columns-file ./columns.json --scope sn_grc --update-set 0123456789abcdef0123456789abcdef --acknowledge-upgrade-skip',
  ]
  static flags = {
    ...scopeFlags,
    columns: Flags.string({description: 'The whole new column list in order, comma-separated; dot-walked as field.field.', exclusive: ['columns-file']}),
    'columns-file': Flags.string({description: 'Read the columns from a JSON array of strings.', exclusive: ['columns']}),
    table: Flags.string({description: 'Table name.', required: true}),
    'update-set': Flags.string({description: 'In progress update set of the list\'s application. It must be the working set (nex update-set use).', required: true}),
    view: Flags.string({description: 'View name. Omit for the Default view.'}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['list layout', 'list columns', 'add column to list', 'reorder list', 'list view', 'sys_ui_list'],
    output: '{table, view, sysId, previousSysId, created, scope{scope, sysId}, columns[], previousColumns[], capture{action, updateSetSysId, updateSetName, updateSetScope, recordScope, updateName, ...}}',
    seeAlso: ['metadata list-layout get', 'metadata layout set', 'metadata column add', 'update-set use'],
    useFor: [
      'adding a column to a table\'s list, or taking one out',
      'reordering the columns of a list',
      'giving a table a list of its own for a view',
    ],
    useInstead: [
      {command: 'metadata list-layout get', for: 'reading the list first; this replaces every column'},
      {command: 'metadata layout set', for: 'the fields of a form section; this changes a list'},
      {command: 'metadata column add', for: 'creating the column; this only shows an existing column in the list'},
      {command: 'update-set use', for: 'making the update set your current one, which this requires'},
    ],
  }
  static summary = 'Replace the columns of a table\'s list for one view, in order, and verify the capture.'
protected metadataAction = 'list-layout set'
  protected metadataTable = 'sys_ui_list'
/** What checkInput() read. Kept: a file that is a pipe has nothing left for a second read. */
  private checked?: {columns: string[]; options: Pick<MetadataWriteOptions, 'scope' | 'storeCustomization' | 'updateSet'>; table: string; view: string}

  protected checkInput(): void {
    inputAsUsage(this, () => { this.checked = this.input() })
  }

  public async run(): Promise<ListLayoutWriteResult> {
    const {columns, options, table, view} = this.checked ?? this.input()
    const result = await new ListLayoutWriter(this.instance).setListLayout(table, {...options, columns, updateSet: options.updateSet!, view})
    const display = new MetadataDisplayService()
    const safe = display.listLayoutResult(result)
    if (!this.jsonEnabled()) for (const line of display.listLayoutSuccess(safe)) this.log(line)
    return safe
  }

  /** The command line, checked: the table, the view, the columns (one of --columns and --columns-file) and the application. */
  private input() {
    const flags = this.flags as MetadataFlags
    const table = identifier(flags, 'table', NAME, true)!
    const view = identifier(flags, 'view', NAME) ?? ''
    const columns = columnsOf(flags)
    return {columns, options: scopeOptions(flags), table, view}
  }
}
