import {Flags} from '@oclif/core'
import {type FormLayout, FormLayoutWriter, isTableReadError, TableForm, type TableFormResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {usageError} from '../../../common/exit-codes.js'
import {identifier, MetadataBaseCommand, type MetadataFlags} from '../../../common/metadata-command.js'
import {ID, inputAsUsage, MetadataDisplayService} from '../../../services/metadata-display.service.js'

export default class MetadataLayoutGet extends MetadataBaseCommand<typeof MetadataLayoutGet> {
  static description = `Returns the section's table, view, caption and application (scope), and its elements in form order: field names,
.begin_split, .split, .end_split and .formatter.<sys_id>. An annotation, chart or embedded list is shown as
.annotation.<id>, .chart.<id> or .list.<relationship>; nex metadata layout set refuses a section that holds one.

--section is the sys_id of one form section (a sys_ui_section record), not a table name. "view" is empty for the
Default view. "scope" is the application to pass to nex metadata layout set: a sys_id for --scope-id, or global for
--scope global.

With --table and no --section, lists the sections of the table's form in form order, each with its sys_id and its
fields by column, so that a section can be picked: --view names another view than the Default one. A table that
has no form of its own shows the form of the nearest table it extends.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table incident',
    '<%= config.bin %> <%= command.id %> --section 0123456789abcdef0123456789abcdef --read-only',
    '<%= config.bin %> <%= command.id %> --section 0123456789abcdef0123456789abcdef --json',
  ]
  static flags = {
    section: Flags.string({description: 'sys_id of the form section (a sys_ui_section record), not a table name. Required unless --table is given'}),
    table: Flags.string({description: 'Table name: list the sections of its form, with their sys_ids, instead of reading one section'}),
    view: Flags.string({description: 'With --table: the form view, by name (for example ess). Default: the Default view'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['form layout', 'form fields', 'form section', 'field order', 'sys_ui_section', 'sys_ui_element', 'form view'],
    output: 'with --section: {section, table, view, caption, scope, elements[]}; with --table: {table, view{name, title}, sectionsFrom, inherited, sections[{sysId, caption, position, elements[{kind, name, column, position}]}], fieldCount, otherViews[], notOnForm[], status, warnings[]}',
    seeAlso: ['metadata layout set', 'metadata list-layout get', 'query', 'schema'],
    useFor: [
      'which fields are on a form section, and in what order',
      'the sections of a table\'s form and their sys_ids (--table)',
      'the current layout, to edit and pass back to nex metadata layout set',
      'which application (scope) a form section belongs to',
    ],
    useInstead: [
      {command: 'table', for: 'the form together with everything else on the table: columns, rules, policies, access controls'},
      {command: 'metadata list-layout get', for: 'the columns of a list; this reads a form section'},
      {command: 'schema', for: 'every column the table defines, on the form or not'},
      {command: 'metadata layout set', for: 'changing the layout'},
    ],
  }
  static summary = 'Read the fields of one form section, in form order, in the notation layout set takes.'
protected metadataAction = 'layout get'
  protected metadataTable = 'sys_ui_section'

  /** One section by sys_id, or the sections of a table: one or the other. */
  protected checkInput(): void {
    const flags = this.flags as {section?: string; table?: string; view?: string}
    if (flags.section === undefined && flags.table === undefined) {
      throw usageError('Name a form section with --section <sys_id>, or a table with --table to list its sections.', [
        `Sections of a table's form: ${this.config.bin} metadata layout get --table incident`,
        `One section: ${this.config.bin} metadata layout get --section <sys_id>`,
      ])
    }

    if (flags.section !== undefined && (flags.table !== undefined || flags.view !== undefined)) {
      throw usageError('--section names one section; --table and --view list the sections of a form. Use one or the other.', [
        `${this.config.bin} metadata layout get --section ${flags.section}`,
      ])
    }

    if (flags.section !== undefined) inputAsUsage(this, () => identifier(flags, 'section', ID, true))
  }

  public async run(): Promise<FormLayout | TableFormResult> {
    const flags = this.flags as MetadataFlags & {table?: string; view?: string}
    const display = new MetadataDisplayService()
    if (flags.section === undefined) return this.sections(flags.table!, flags.view)
    const section = identifier(flags, 'section', ID, true)!
    const layout = display.layout(await new FormLayoutWriter(this.instance).getFormLayout(section))
    if (!this.jsonEnabled()) for (const line of display.layoutLines(layout)) this.log(line)
    return layout
  }

  /** The sections of a table's form, in form order, each with the sys_id --section takes. */
  private async sections(table: string, view: string | undefined): Promise<TableFormResult> {
    let form: TableFormResult
    try {
      form = await new TableForm(this.instance).read(table, view === undefined ? {} : {view})
    } catch (error) {
      if (!isTableReadError(error)) throw error
      this.error(error.warning.message, {code: error.warning.code, exit: 1})
    }

    if (this.jsonEnabled()) return form
    const from = form.inherited ? `, shown from ${form.sectionsFrom}` : ''
    this.log(`Form of ${form.table}: ${form.view.title || form.view.name}${from} (${form.sections.length} section${form.sections.length === 1 ? '' : 's'}, ${form.fieldCount} fields)`)
    for (const section of form.sections) {
      this.log(`  ${section.position + 1}. ${section.caption || '(main section)'}  [${section.sysId}]`)
      for (const column of ['left', 'right', 'full'] as const) {
        const names = section.elements.filter(element => element.column === column).map(element => (element.kind === 'field' ? element.name : `(${element.kind})`))
        if (names.length > 0) this.log(`       ${column === 'full' ? 'full width' : column}: ${names.join(', ')}`)
      }
    }

    for (const section of form.notOnForm ?? []) this.log(`  Not on the form, though a section record exists: ${section.caption || '(uncaptioned)'}  [${section.sysId}]`)
    if (form.otherViews.length > 0) this.log(`Other views: ${form.otherViews.map(other => other.name || other.title).join(', ')}`)
    for (const warning of form.warnings) this.log(`Note: ${warning.message}`)
    if (form.sections.length > 0) this.log(`One section in the notation layout set takes: ${this.config.bin} metadata layout get --section ${form.sections[0].sysId}`)
    return form
  }
}
