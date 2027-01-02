import {Flags} from '@oclif/core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {writeHints} from '../../common/hints.js'
import {readCsv} from '../../common/import-csv.js'
import {type Check, importReader, type Rows} from '../../common/import-set.js'
import {tableArg} from '../../common/table-arg.js'
import {renderCheck} from '../../services/import-set-display.service.js'

export default class ImportCheck extends AuthenticatedCommand<typeof ImportCheck> {
  static args = {table: tableArg}
  static description = 'Parses CSV locally and reads staging metadata and visible active maps. Matches names first, then unique labels. ' +
    'Row values stay local. This does not validate values, predict dates or matches, load data or run a transform.'
  static examples = ['<%= config.bin %> <%= command.id %> u_asset_stage --file assets.csv', '<%= config.bin %> <%= command.id %> --table u_asset_stage --file assets.csv --read-only --json']
  static flags = {
    file: Flags.string({description: 'Local UTF-8 CSV up to 5 MiB with unique headers and 1–500 data rows. Double quotes escape commas and newlines.', required: true}),
    table: Flags.string({description: 'Internal name of a staging table extending sys_import_set_row.', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'read', keywords: ['import headers', 'CSV preflight', 'staging table', 'column labels'],
    output: '{mapping: {header: column}, maps[{sys_id, name, target_table}]}',
    seeAlso: ['import-set maps', 'schema'],
    useFor: ['which staging columns the CSV headers identify', 'whether the staging table has visible active maps'],
    useInstead: [{command: 'import-set maps', for: 'how staging fields map to target fields, including date formats'}],
  }
  static positionalFlags = {table: true}
  static summary = 'Check CSV headers against a staging table and list active transform maps.'
  private rows!: Rows

  protected checkInput(): void {
    const {file, table} = this.flags
    if (!/^[a-z_][a-z0-9_]{0,79}$/i.test(table) || table === 'sys_import_set_row') throw usageError('Expected a staging table name.')
    this.rows = readCsv(file)
  }

  public async run(): Promise<Check> {
    const {table} = this.flags
    const result = await importReader(this.instance, 'checkRows').checkRows(table, this.rows)
    if (!this.jsonEnabled()) this.log(renderCheck(result))
    const {flags} = this
    if (flags.auth || flags['cred-store'] || flags['read-only'] || flags['deny-write'] || flags['deny-execute']) return result
    writeHints([`field mappings and date formats: nex import-set maps ${table}`])
    return result
  }
}
