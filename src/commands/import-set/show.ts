import {Args, Flags} from '@oclif/core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {writeHints} from '../../common/hints.js'
import {importReader, type SetStatus} from '../../common/import-set.js'
import {renderSet} from '../../services/import-set-display.service.js'

export default class ImportShow extends AuthenticatedCommand<typeof ImportShow> {
  static args = {target: Args.string({description: 'Import set number (ISET…) or sys_id.', required: true})}
  static description = 'Returns the set and visible rows by row number, with target references but no staging payloads. JSON includes map, run and error references. After an import timeout, match a unique staging marker to the run and target with nex query. Missing or conflicting evidence leaves the outcome unknown; do not retry blindly.'
  static examples = ['<%= config.bin %> <%= command.id %> ISET0010001', '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --limit 10 --json']
  static flags = {limit: Flags.integer({default: 50, description: 'Rows to show (1–100, default 50).', max: 100, min: 1})}
  static guide: CommandGuide = {
    effect: 'read', keywords: ['import set status', 'staging rows', 'sys_import_set_row', 'reconcile import', 'import timeout', 'import recovery'],
    output: '{set, rows[{sys_import_row, sys_import_state, sys_target_table, sys_target_sys_id, sys_row_error, …}], hasMore}',
    seeAlso: ['import-set maps', 'import-set runs'],
    useFor: ['what state an import set is in', 'which target records correspond to imported rows'],
    useInstead: [{command: 'import-set runs', for: 'run counts or row error messages rather than references'}],
  }
  static summary = 'Show an import set and the status and target record of each visible row.'

  protected checkInput(): void {
    if (!/^(?:ISET\d+|[a-f\d]{32})$/i.test(this.args.target)) throw usageError('Expected an import set number (ISET followed by digits) or sys_id.')
  }

  public async run(): Promise<SetStatus> {
    const result = await importReader(this.instance, 'readImportSet').readImportSet(this.args.target, this.flags.limit)
    if (!this.jsonEnabled()) this.log(renderSet(result))
    const {flags} = this
    if (flags.auth || flags['cred-store'] || flags['read-only'] || flags['deny-write'] || flags['deny-execute']) return result
    const id = result.set.sys_id
    if (typeof id === 'string' && /^[a-f\d]{32}$/i.test(id)) writeHints([`transform runs and errors: nex import-set runs ${id}`])
    return result
  }
}
