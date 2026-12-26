import {Flags} from '@oclif/core'
import {type ListLayout, ListLayoutWriter} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {identifier, MetadataBaseCommand, type MetadataFlags} from '../../../common/metadata-command.js'
import {inputAsUsage, MetadataDisplayService, NAME} from '../../../services/metadata-display.service.js'

export default class MetadataListLayoutGet extends MetadataBaseCommand<typeof MetadataListLayoutGet> {
  static description = `Returns the columns of the table's list for one view, in order, as nex metadata list-layout set takes them, with the
list's sys_id, application (scope) and update name. --view is a view name; omit it for the Default view. A view name
that does not exist is refused.

Only the table's own list is read: not a related list and not a user's personalized list. "exists": false, with no
columns, means the table has no list of its own for the view and shows its parent's; nex metadata list-layout set
then creates one. "scope" is the application to pass to it: a sys_id for --scope-id, or global for --scope global.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table cmn_cost_center --read-only',
    '<%= config.bin %> <%= command.id %> --table incident --view ess --read-only --json',
  ]
  static flags = {
    table: Flags.string({description: 'Table name.', required: true}),
    view: Flags.string({description: 'View name. Omit for the Default view.'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['list layout', 'list columns', 'list view', 'column order', 'sys_ui_list', 'sys_ui_list_element'],
    output: '{table, view, exists, sysId, scope, updateName, columns[]}',
    seeAlso: ['metadata list-layout set', 'metadata layout get', 'schema'],
    useFor: [
      'which columns a table\'s list shows, and in what order',
      'the current columns, to edit and pass back to nex metadata list-layout set',
      'whether a table has a list of its own for a view',
    ],
    useInstead: [
      {command: 'metadata layout get', for: 'the fields of a form section; this reads a list'},
      {command: 'schema', for: 'every column the table defines, shown in the list or not'},
      {command: 'query', for: 'the records of the table; this reads the list\'s layout, not its rows'},
      {command: 'metadata list-layout set', for: 'changing the columns'},
    ],
  }
  static summary = 'Read the columns a table\'s list shows for one view, in order.'
protected metadataAction = 'list-layout get'
  protected metadataTable = 'sys_ui_list'

  protected checkInput(): void {
    const flags = this.flags as MetadataFlags
    inputAsUsage(this, () => [identifier(flags, 'table', NAME, true), identifier(flags, 'view', NAME)])
  }

  public async run(): Promise<ListLayout> {
    const flags = this.flags as MetadataFlags
    const table = identifier(flags, 'table', NAME, true)!
    const view = identifier(flags, 'view', NAME) ?? ''
    const display = new MetadataDisplayService()
    const layout = display.listLayout(await new ListLayoutWriter(this.instance).getListLayout(table, view))
    if (!this.jsonEnabled()) for (const line of display.listLayoutLines(layout)) this.log(line)
    return layout
  }
}
