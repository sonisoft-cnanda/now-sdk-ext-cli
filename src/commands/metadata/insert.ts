import {type CommandGuide} from '../../common/command-guide.js'
import {identifier, MetadataCommand, metadataFlags, type MetadataFlags, metadataWriteFlags, scopeOptions, validateInitialQuery} from '../../common/metadata-command.js'
import {inputAsUsage, MetadataInputError, NAME} from '../../services/metadata-display.service.js'

export default class MetadataInsert extends MetadataCommand<typeof MetadataInsert> {
  static description = `Inserts one record of a table that extends sys_metadata (a script include, a business rule, a UI action and so on) by submitting its form, then reads it back and verifies its application scope and its update set capture. A plain insert, as nex batch create makes, verifies neither.

Pass exactly one of --scope (a scope name, or global) and --scope-id. Values come from --fields or --fields-file as a JSON object (strings, numbers, booleans, arrays of strings); at least one of fields, variables or --initial-query is required. Only fields that are on the form can be set (--view chooses the form view), and no sys_ field. --update-set must be an In progress set of that application; without it the capture is expected in your current update set for the application. An installed Store application needs --acknowledge-upgrade-skip and --update-set.

A value that carries code (a script or condition column) needs execute as well as write, so --deny-execute refuses it.

Some tables are refused: sys_dictionary (use nex metadata column add), sys_security_acl and sys_security_acl_role (use nex acl create), sys_db_object, sys_user_role, sys_scope, sys_app, sys_store_app, sys_update_set and sys_update_xml.`
  static examples = ['<%= config.bin %> <%= command.id %> --table sys_script_include --scope x_example_app --fields-file ./fields.json']
  static flags = {...metadataFlags, ...metadataWriteFlags}
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['application file', 'script include', 'business rule', 'ui action', 'sys_metadata', 'create a script', 'update set capture'],
    output: '{action, table, sysId, scope{scope, sysId}, capture{action, updateSetSysId, updateSetName, updateSetScope, recordScope, updateName, ...}, messages[]}',
    seeAlso: ['metadata update', 'metadata delete', 'update-set use', 'metadata column add'],
    useFor: [
      'creating a script include, business rule or other application file in a chosen application',
      'creating configuration that must be captured in a named update set',
    ],
    useInstead: [
      {command: 'batch create', for: 'data records (incidents, users); they are not application files and need no update set'},
      {command: 'metadata column add', for: 'a new column on a table'},
      {command: 'metadata choice set', for: 'a new choice in a choice list'},
      {command: 'acl create', for: 'an access control'},
    ],
  }
  static summary = 'Create an application file (script include, business rule) and verify its capture.'
  protected metadataAction = 'insert' as const

  /**
   * What can be checked without opening a file, before a credential is looked for: the names, the application,
   * the initial query, and that there is something to write. The JSON of --fields and --variables is checked in run().
   */
  protected checkInput(): void {
    const flags = this.flags as MetadataFlags
    inputAsUsage(this, () => {
      identifier(flags, 'table', NAME, true)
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
