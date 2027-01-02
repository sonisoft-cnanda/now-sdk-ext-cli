import {Flags} from '@oclif/core'
import {type ChoiceList, ChoiceWriter} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {identifier, MetadataBaseCommand, type MetadataFlags} from '../../../common/metadata-command.js'
import {columnArg, tableArg} from '../../../common/table-arg.js'
import {inputAsUsage, LANGUAGE, MetadataDisplayService, NAME} from '../../../services/metadata-display.service.js'

export default class MetadataChoiceGet extends MetadataBaseCommand<typeof MetadataChoiceGet> {
  // The order is the order on the command line: the table, then the column.
  // eslint-disable-next-line perfectionist/sort-objects
  static args = {table: tableArg, column: columnArg}
  static description = `Returns each choice's value, label, sequence, inactive flag, hint and dependent value, in list order, with the
column's dictionary Choice setting. One language is read (--language). The column may be inherited: it is found on
the table or on the nearest table it extends. For proposed data, check keys too (nex skills preflight-payload). Restricted lists use active stored values, not labels. Match dependentValue to the parent; suggestion lists can allow free text.

"choiceSet" is the list's application file (sys_choice_set): its scope, a sys_id (or global), is the application to
change the list in: pass it as --scope-id (or --scope global). A table without one shows the list of the table
that defines the column. Choices show on the form only when the column's Choice setting is a dropdown or suggestion.`
  static examples = [
    '<%= config.bin %> <%= command.id %> incident state',
    '<%= config.bin %> <%= command.id %> --table incident --column state --read-only',
    '<%= config.bin %> <%= command.id %> --table x_acme_ticket --column severity --language fr --read-only --json',
  ]
  static flags = {
    column: Flags.string({aliases: ['field'], description: 'Column name, prefix included (u_ in Global). Also accepted as the second argument, and as --field', required: true}),
    language: Flags.string({default: 'en', description: 'Choice language (sys_choice.language).'}),
    table: Flags.string({description: 'Table name. Also accepted as the first argument: nex metadata choice get incident state', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['choices', 'choice list', 'dropdown values', 'picklist', 'options', 'sys_choice', 'state values', 'stored choice value', 'choice labels', 'label vs value'],
    output: '{table, element, language, column{table, type, choice, scope}, choiceSet{sysId, scope, updateName}, choices[{value, label, sequence, inactive, hint, dependentValue, language, sysId}]}',
    seeAlso: ['metadata choice set', 'metadata choice remove', 'schema field'],
    useFor: [
      'the values a choice column offers, in order, with their labels',
      'which choices are inactive',
      'which application (scope) a choice list must be changed in',
    ],
    useInstead: [
      {command: 'schema field', for: 'the type, length and mandatory setting of the column (it lists choices too, unordered and in every language)'},
      {command: 'metadata choice set', for: 'adding or changing a choice'},
      {command: 'aggregate group', for: 'which values records hold, and how many records hold each'},
    ],
  }
  // Both models in an eval typed `metadata choice get incident state` first; it cost a failed call and a --help each.
  static positionalFlags = {column: true, table: true}
  static summary = 'Read a column\'s choice list (dropdown values) in one language, in list order.'
  protected metadataAction = 'choice get'
  protected metadataTable = 'sys_choice'

  protected checkInput(): void {
    const flags = this.flags as MetadataFlags
    inputAsUsage(this, () => [identifier(flags, 'table', NAME, true), identifier(flags, 'column', NAME, true), identifier(flags, 'language', LANGUAGE, true)])
  }

  public async run(): Promise<ChoiceList> {
    const flags = this.flags as MetadataFlags
    const table = identifier(flags, 'table', NAME, true)!
    const column = identifier(flags, 'column', NAME, true)!
    const language = identifier(flags, 'language', LANGUAGE, true)!
    const display = new MetadataDisplayService()
    const list = display.choiceList(await new ChoiceWriter(this.instance).getChoices(table, column, {language}))
    if (!this.jsonEnabled()) for (const line of display.choiceListLines(list)) this.log(line)
    return list
  }
}
