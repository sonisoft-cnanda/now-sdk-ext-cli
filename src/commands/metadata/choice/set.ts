import {Flags} from '@oclif/core'
import {ChoiceWriter, type ChoiceWriteResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {choiceText, identifier, MetadataBaseCommand, type MetadataFlags, scopeFlags, scopeOptions} from '../../../common/metadata-command.js'
import {inputAsUsage, LANGUAGE, MetadataDisplayService, NAME} from '../../../services/metadata-display.service.js'

export default class MetadataChoiceSet extends MetadataBaseCommand<typeof MetadataChoiceSet> {
  static description = `With a --value the list does not have, --label is required and the choice is added. With one it has, only the
options given that differ are changed: --label, --sequence (the order), --inactive / --no-inactive, --hint; when
nothing differs the command is refused as unchanged. One language is written (--language, en by default).
Inactivating keeps the choice for the records that hold it and hides it from new selections.

Pass exactly one of --scope (a scope name, or global) and --scope-id: the application the list belongs to (a table
with no list yet takes the column's application), which nex metadata choice get shows. A table that only shows the
list of a table it extends is refused: change that table's list. --update-set must be an In progress set of that
application; it need not be your current set. The write goes through the choice form, and the one Choice list
capture, sys_choice_<table>_<column>, which holds the whole list, is checked to be in the set. A list of an
installed Store application needs --acknowledge-upgrade-skip. A refusal names its reason and what to do next
(error.metadata with --json).

Choices show on the form only when the column's dictionary Choice setting is a dropdown or suggestion; the result
says when it is not. A new value must fit the column's length, and be a whole number on an integer column.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table x_acme_ticket --column severity --value 4 --label "Severity 4" --sequence 4 --scope x_acme --update-set 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --table cmn_cost_center --column u_tier --value gold --inactive --scope global --update-set 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --table x_acme_ticket --column severity --value 2 --label High --hint "Needs a manager" --scope-id 0123456789abcdef0123456789abcdef --update-set 0123456789abcdef0123456789abcdef --json',
  ]
  static flags = {
    ...scopeFlags,
    column: Flags.string({description: 'Column name, prefix included (u_ in Global).', required: true}),
    hint: Flags.string({description: 'Hint shown for the choice, at most 255 characters. "" clears it.'}),
    inactive: Flags.boolean({allowNo: true, description: 'Inactivate (--inactive) or reactivate (--no-inactive) the choice.'}),
    label: Flags.string({description: 'Label, at most 100 characters. Required to add a choice.'}),
    language: Flags.string({default: 'en', description: 'Choice language (sys_choice.language).'}),
    sequence: Flags.integer({description: 'Position in the list (sys_choice.sequence), a whole number; the lowest comes first.', max: 2_147_483_647, min: -2_147_483_647}),
    table: Flags.string({description: 'Table name.', required: true}),
    'update-set': Flags.string({description: 'In progress update set of the list\'s application. The capture follows it.', required: true}),
    value: Flags.string({description: 'The stored value, at most 4000 characters; it identifies the choice in the list. No ^ or javascript:.', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['choices', 'choice list', 'dropdown values', 'picklist', 'options', 'sys_choice', 'inactivate a choice', 'reorder choices'],
    output: '{action, table, element, language, value, sysId, choice{value, label, sequence, inactive, hint, dependentValue, language, sysId}, previous{...}, choices[], column{table, type, choice, scope}, choiceSet{sysId, scope, updateName, created}, scope{scope, sysId}, capture{action, updateSetSysId, updateSetName, updateSetScope, recordScope, updateName, ...}, messages[]}',
    seeAlso: ['metadata choice get', 'metadata choice remove', 'schema field', 'update-set create'],
    useFor: [
      'adding a value to a dropdown (choice list)',
      'changing a choice\'s label, order (sequence) or hint',
      'inactivating a choice so that it is no longer offered, or reactivating it',
    ],
    useInstead: [
      {command: 'metadata choice get', for: 'reading the list, and finding the application (scope) to change it in'},
      {command: 'metadata choice remove', for: 'deleting a choice; inactivating it here keeps its label for the records that hold it'},
      {command: 'metadata column add', for: 'a new column; this changes the choices of a column that exists'},
      {command: 'metadata update', for: 'other application files; a choice list is captured as one file, which this command verifies'},
    ],
  }
  static summary = 'Add a choice (dropdown value) to a column\'s choice list, or change an existing one.'
  protected metadataAction = 'choice set'
  protected metadataTable = 'sys_choice'

  protected checkInput(): void {
    inputAsUsage(this, () => this.input())
  }

  public async run(): Promise<ChoiceWriteResult> {
    const {column, hint, inactive, label, language, options, sequence, table, value} = this.input()
    const result = await new ChoiceWriter(this.instance).setChoice(table, column, {...options, language, updateSet: options.updateSet!, value,
      ...(label === undefined ? {} : {label}), ...(sequence === undefined ? {} : {sequence}), ...(inactive === undefined ? {} : {inactive}),
      ...(hint === undefined ? {} : {hint})})
    const display = new MetadataDisplayService()
    const safe = display.choiceResult(result)
    if (!this.jsonEnabled()) for (const line of display.choiceSuccess(safe)) this.log(line)
    return safe
  }

  /** The command line, checked: names, the choice's text and the application. Nothing here reads the instance. */
  private input() {
    const flags = this.flags as MetadataFlags
    const table = identifier(flags, 'table', NAME, true)!
    const column = identifier(flags, 'column', NAME, true)!
    const language = identifier(flags, 'language', LANGUAGE, true)!
    const value = choiceText(flags, 'value', {max: 4000, query: true, required: true})!
    const label = choiceText(flags, 'label', {max: 100})
    const hint = choiceText(flags, 'hint', {allowEmpty: true, max: 255})
    const sequence = flags.sequence as number | undefined
    const inactive = flags.inactive as boolean | undefined
    return {column, hint, inactive, label, language, options: scopeOptions(flags), sequence, table, value}
  }
}
