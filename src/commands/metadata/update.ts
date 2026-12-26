import {Flags} from '@oclif/core'

import {type CommandGuide} from '../../common/command-guide.js'
import {identifier, MetadataCommand, metadataFlags, type MetadataFlags, metadataWriteFlags, scopeOptions, validateInitialQuery} from '../../common/metadata-command.js'
import {ID, inputAsUsage, MetadataInputError, NAME} from '../../services/metadata-display.service.js'

export default class MetadataUpdate extends MetadataCommand<typeof MetadataUpdate> {
  static description = `Changes fields of one existing record of a table that extends sys_metadata (a script include, a business rule, a UI action and so on), named by --table and --sys-id, by submitting its form. It then reads the record back and verifies its application scope and its update set capture. The record must belong to the application given: a file of another application is refused.

Pass exactly one of --scope (a scope name, or global) and --scope-id. Values come from --fields or --fields-file as a JSON object (strings, numbers, booleans, arrays of strings); at least one of fields, variables or --initial-query is required. Only fields that are on the form can be set (--view chooses the form view), and no sys_ field. --update-set must be an In progress set of that application; without it the capture is expected in your current update set for the application. An installed Store application needs --acknowledge-upgrade-skip and --update-set.

A value that carries code (a script or condition column) needs execute as well as write, so --deny-execute refuses it.

The tables that nex metadata insert refuses are refused here too; ACLs change with nex acl update.`
  static examples = ['<%= config.bin %> <%= command.id %> --table sys_script_include --sys-id 0123456789abcdef0123456789abcdef --scope x_example_app --fields-file ./fields.json']
  static flags = {...metadataFlags, ...metadataWriteFlags,
    'sys-id': Flags.string({description: 'Exact metadata record sys_id.', required: true})}
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['application file', 'script include', 'business rule', 'ui action', 'sys_metadata', 'edit a script', 'update set capture'],
    output: '{action, table, sysId, scope{scope, sysId}, capture{action, updateSetSysId, updateSetName, updateSetScope, recordScope, updateName, ...}, messages[]}',
    seeAlso: ['metadata insert', 'metadata delete', 'update-set use', 'behavior'],
    useFor: [
      'changing fields of a script include, business rule or other application file',
      'activating or deactivating a rule, with the change captured in a named update set',
    ],
    useInstead: [
      {command: 'batch update', for: 'data records (incidents, users); they are not application files and need no update set'},
      {command: 'acl update', for: 'an access control'},
      {command: 'metadata choice set', for: 'a choice in a choice list'},
      {command: 'metadata layout set', for: 'the fields on a form section'},
    ],
  }
  static summary = 'Change fields of an application file (script include, business rule) and verify capture.'
  protected metadataAction = 'update' as const

  /**
   * What can be checked without opening a file, before a credential is looked for: the names, the application,
   * the initial query, and that there is something to write. The JSON of --fields and --variables is checked in run().
   */
  protected checkInput(): void {
    const flags = this.flags as MetadataFlags
    inputAsUsage(this, () => {
      identifier(flags, 'table', NAME, true)
      identifier(flags, 'sys-id', ID, true)
      scopeOptions(flags)
      validateInitialQuery(flags['initial-query'])
      const variables = flags.variables !== undefined || flags['variables-file'] !== undefined
      if (identifier(flags, 'variable-field', NAME) && !variables) throw new MetadataInputError('--variable-field requires variables.')
      if (flags.fields === undefined && flags['fields-file'] === undefined && !variables && !flags['initial-query']) {
        throw new MetadataInputError('Supply fields, variables, or an initial query for the write.')
      }
    })
  }
}
