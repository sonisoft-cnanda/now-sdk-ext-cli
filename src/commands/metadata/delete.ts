import {Flags} from '@oclif/core'

import {type CommandGuide} from '../../common/command-guide.js'
import {identifier, MetadataCommand, type MetadataFlags, metadataFlags, scopeOptions} from '../../common/metadata-command.js'
import {ID, inputAsUsage, MetadataInputError, NAME} from '../../services/metadata-display.service.js'

export default class MetadataDelete extends MetadataCommand<typeof MetadataDelete> {
  static description = `Deletes one record of a table that extends sys_metadata (a script include, a business rule, a UI action and so on), named by --table and --sys-id, through its form. It then verifies that the record is gone and that the deletion was captured in the update set.

--confirm-table and --confirm-sys-id must repeat --table and --sys-id exactly: a mismatch is a usage error (exit 2) and nothing is sent. There is no dry run. Pass exactly one of --scope (a scope name, or global) and --scope-id: the record must belong to that application. --update-set must be an In progress set of that application; without it the capture is expected in your current update set for the application. An installed Store application needs --acknowledge-upgrade-skip and --update-set.

The tables that nex metadata insert refuses are refused here too, and so are sys_documentation, sys_package and sys_app_module. Columns are removed with nex metadata column remove and ACLs with nex acl delete.`
  static examples = ['<%= config.bin %> <%= command.id %> --table sys_script_include --sys-id 0123456789abcdef0123456789abcdef --scope x_example_app --confirm-table sys_script_include --confirm-sys-id 0123456789abcdef0123456789abcdef']
  static flags = {...metadataFlags,
    'confirm-sys-id': Flags.string({description: 'Repeat the exact target sys_id.', required: true}),
    'confirm-table': Flags.string({description: 'Repeat the exact target table.', required: true}),
    'sys-id': Flags.string({description: 'Exact metadata record sys_id.', required: true})}
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['application file', 'script include', 'business rule', 'sys_metadata', 'remove a script', 'deletion capture'],
    output: '{action, table, sysId, scope{scope, sysId}, capture{action, updateSetSysId, updateSetName, updateSetScope, recordScope, updateName, ...}, messages[]}',
    seeAlso: ['metadata insert', 'metadata update', 'update-set use'],
    useFor: [
      'deleting one script include, business rule or other application file',
      'removing configuration so that the deletion ships in an update set',
    ],
    useInstead: [
      {command: 'bulk delete', for: 'data records that match a query; it captures nothing in an update set'},
      {command: 'metadata column remove', for: 'a column of a table'},
      {command: 'metadata choice remove', for: 'a choice in a choice list'},
      {command: 'acl delete', for: 'an access control'},
    ],
  }
  static summary = 'Delete one application file (script include, business rule), with the deletion captured.'
  protected metadataAction = 'delete' as const

  /** The names, the confirmation and the application, before a credential is looked for: none needs the instance. */
  protected checkInput(): void {
    const flags = this.flags as MetadataFlags
    inputAsUsage(this, () => {
      identifier(flags, 'table', NAME, true)
      identifier(flags, 'sys-id', ID, true)
      scopeOptions(flags)
      if (flags['confirm-table'] !== flags.table || flags['confirm-sys-id'] !== flags['sys-id']) {
        throw new MetadataInputError('Delete confirmation must match --table and --sys-id exactly. Nothing was deleted.')
      }
    })
  }
}
