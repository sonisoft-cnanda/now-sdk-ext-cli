import {Flags} from '@oclif/core'
import {type FormLayout, FormLayoutWriter} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {identifier, MetadataBaseCommand, type MetadataFlags} from '../../../common/metadata-command.js'
import {ID, MetadataDisplayService} from '../../../services/metadata-display.service.js'

export default class MetadataLayoutGet extends MetadataBaseCommand<typeof MetadataLayoutGet> {
  static description = `Returns the section's table, view, caption and application (scope), and its elements in form order: field names,
.begin_split, .split, .end_split and .formatter.<sys_id>. An annotation, chart or embedded list is shown as
.annotation.<id>, .chart.<id> or .list.<relationship>; nex metadata layout set refuses a section that holds one.

--section is the sys_id of one form section (a sys_ui_section record), not a table name. To find it, list the
table's sections: nex query --table sys_ui_section --query "name=<table>" --fields sys_id,view,caption --json (the
text output of nex query leaves sys_id out). "view" is empty for the Default view. "scope" is the application to
pass to nex metadata layout set: a sys_id for --scope-id, or global for --scope global.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --section 0123456789abcdef0123456789abcdef --read-only',
    '<%= config.bin %> <%= command.id %> --section 0123456789abcdef0123456789abcdef --json',
  ]
  static flags = {
    section: Flags.string({description: 'sys_id of the form section (a sys_ui_section record), not a table name.', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['form layout', 'form fields', 'form section', 'field order', 'sys_ui_section', 'sys_ui_element', 'form view'],
    output: '{section, table, view, caption, scope, elements[]}',
    seeAlso: ['metadata layout set', 'metadata list-layout get', 'query', 'schema'],
    useFor: [
      'which fields are on a form section, and in what order',
      'the current layout, to edit and pass back to nex metadata layout set',
      'which application (scope) a form section belongs to',
    ],
    useInstead: [
      {command: 'query', for: 'finding the section sys_id: query sys_ui_section with name=<table> and --json'},
      {command: 'metadata list-layout get', for: 'the columns of a list; this reads a form section'},
      {command: 'schema', for: 'every column the table defines, on the form or not'},
      {command: 'metadata layout set', for: 'changing the layout'},
    ],
  }
  static summary = 'Read the fields of one form section, in form order, in the notation layout set takes.'
protected metadataAction = 'layout get'
  protected metadataTable = 'sys_ui_section'

  public async run(): Promise<FormLayout> {
    const section = identifier(this.flags as MetadataFlags, 'section', ID, true)!
    const display = new MetadataDisplayService()
    const layout = display.layout(await new FormLayoutWriter(this.instance).getFormLayout(section))
    if (!this.jsonEnabled()) for (const line of display.layoutLines(layout)) this.log(line)
    return layout
  }
}
