import {Args, Flags} from '@oclif/core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {writeHints} from '../../common/hints.js'
import {checkTarget, importReader, type Runs} from '../../common/import-set.js'
import {renderRuns} from '../../services/import-set-display.service.js'

export default class ImportRuns extends AuthenticatedCommand<typeof ImportRuns> {
  static args = {target: Args.string({description: 'Import set number, exact data source name or sys_id of either.', required: true})}
  static description = 'Lists visible runs newest first. Error rows belong to the newest run’s import set, not necessarily that run. ' +
    'Error messages may contain data; use --error-limit 0 to skip them. JSON includes source metadata and additional counters.'
  static examples = ['<%= config.bin %> <%= command.id %> ISET0010001', '<%= config.bin %> <%= command.id %> "Asset feed" --limit 5 --error-limit 0 --json']
  static flags = {
    'error-limit': Flags.integer({default: 10, description: 'Error rows from the newest set (0–100, default 10).', max: 100, min: 0}),
    limit: Flags.integer({default: 10, description: 'Runs to show (1–100, default 10).', max: 100, min: 1}),
  }
  static guide: CommandGuide = {
    effect: 'read', keywords: ['import errors', 'transform history', 'data source', 'sys_import_set_run'],
    output: '{target, source, runs[], hasMore, errorRows: {set, rows[], hasMore} or null}',
    seeAlso: ['import-set show', 'import-set maps'],
    useFor: ['how many records were inserted or updated', 'why the latest import set had errors'],
    useInstead: [{command: 'import-set show', for: 'individual row states including successes'}],
  }
  static summary = 'List transform runs and recent import set errors for a set or data source.'

  protected checkInput(): void {
    checkTarget(this.args.target)
  }

  public async run(): Promise<Runs> {
    const result = await importReader(this.instance, 'listRuns').listRuns(this.args.target, {errorLimit: this.flags['error-limit'], limit: this.flags.limit})
    if (!this.jsonEnabled()) this.log(renderRuns(result))
    const {flags} = this
    if (flags.auth || flags['cred-store'] || flags['read-only'] || flags['deny-write'] || flags['deny-execute']) return result
    const id = result.runs[0]?.set
    if (typeof id === 'string' && /^[a-f\d]{32}$/i.test(id)) writeHints([`row status for the latest set: nex import-set show ${id}`])
    return result
  }
}
