import {Flags} from '@oclif/core'
import {ChoiceWriter, type ChoiceWriteResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {choiceText, identifier, MetadataBaseCommand, type MetadataFlags, scopeFlags, scopeOptions} from '../../../common/metadata-command.js'
import {inputAsUsage, LANGUAGE, MetadataDisplayService, NAME} from '../../../services/metadata-display.service.js'

export default class MetadataChoiceRemove extends MetadataBaseCommand<typeof MetadataChoiceRemove> {
  static description = `Deletes the choice whose stored value is --value from the list of --table and --column, in one language (--language,
en by default), through the choice form, then checks that it is gone. Pass exactly one of --scope (a scope name, or
global) and --scope-id: the application the list belongs to, which nex metadata choice get shows.

The records holding the value are counted first. While any do, the removal is refused unless --confirm-in-use is
given: those records keep the value, which then has no choice in the list. Inactivating it instead
(nex metadata choice set --inactive) keeps its label and hides it from new selections. A table that only shows the
list of a table it extends is refused: remove the choice from that table's list.

--update-set must be an In progress set of that application; it need not be your current set. The one Choice list
capture, sys_choice_<table>_<column>, which holds the whole list, is checked to be in it and no longer to hold the
choice. Removing the last choice keeps the list's choice set. A list of an installed Store application needs
--acknowledge-upgrade-skip. A refusal names its reason and what to do next (error.metadata with --json).`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table x_acme_ticket --column severity --value 4 --scope x_acme --update-set 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --table cmn_cost_center --column u_tier --value gold --confirm-in-use --scope global --update-set 0123456789abcdef0123456789abcdef --json',
  ]
  static flags = {
    ...scopeFlags,
    column: Flags.string({description: 'Column name, prefix included (u_ in Global).', required: true}),
    'confirm-in-use': Flags.boolean({description: 'Remove the choice even though records hold its value.'}),
    language: Flags.string({default: 'en', description: 'Choice language (sys_choice.language).'}),
    table: Flags.string({description: 'Table name.', required: true}),
    'update-set': Flags.string({description: 'In progress update set of the list\'s application. The capture follows it.', required: true}),
    value: Flags.string({description: 'The stored value of the choice to remove, at most 4000 characters. No ^ or javascript:.', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['choices', 'choice list', 'dropdown values', 'picklist', 'sys_choice', 'delete a choice', 'update set capture'],
    output: '{action, table, element, language, value, sysId, previous{value, label, sequence, inactive, hint, dependentValue, language, sysId}, inUse, choices[], column{table, type, choice, scope}, choiceSet{sysId, scope, updateName, created}, scope{scope, sysId}, capture{action, updateSetSysId, updateSetName, updateSetScope, recordScope, updateName, ...}, messages[]}',
    seeAlso: ['metadata choice get', 'metadata choice set', 'aggregate group', 'update-set create'],
    useFor: [
      'deleting one value from a dropdown (choice list), with the change captured in an update set',
      'removing a choice that no record holds any more',
    ],
    useInstead: [
      {command: 'metadata choice set', for: 'hiding a choice from new selections while records still hold it: --inactive keeps its label'},
      {command: 'metadata choice get', for: 'reading the list, or finding which application (scope) it belongs to'},
      {command: 'aggregate group', for: 'how many records hold each value, before removing one'},
      {command: 'metadata column remove', for: 'removing the whole column; it is refused while the column has choices, so remove them here first'},
    ],
  }
  static summary = 'Remove a choice (dropdown value) from a column\'s choice list, captured in an update set.'
  protected metadataAction = 'choice remove'
  protected metadataTable = 'sys_choice'

  protected checkInput(): void {
    inputAsUsage(this, () => this.input())
  }

  public async run(): Promise<ChoiceWriteResult> {
    const {column, flags, language, options, table, value} = this.input()
    const result = await new ChoiceWriter(this.instance).removeChoice(table, column, {...options, language, updateSet: options.updateSet!, value,
      ...(flags['confirm-in-use'] === true ? {confirmInUse: true} : {})})
    const display = new MetadataDisplayService()
    const safe = display.choiceResult(result)
    if (!this.jsonEnabled()) for (const line of display.choiceSuccess(safe)) this.log(line)
    return safe
  }

  /** The command line, checked: names, the value and the application. Nothing here reads the instance. */
  private input() {
    const flags = this.flags as MetadataFlags
    const table = identifier(flags, 'table', NAME, true)!
    const column = identifier(flags, 'column', NAME, true)!
    const language = identifier(flags, 'language', LANGUAGE, true)!
    const value = choiceText(flags, 'value', {max: 4000, query: true, required: true})!
    return {column, flags, language, options: scopeOptions(flags), table, value}
  }
}
