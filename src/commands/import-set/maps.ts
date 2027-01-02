import {Args} from '@oclif/core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {checkTarget, importReader, type Maps} from '../../common/import-set.js'
import {renderMaps} from '../../services/import-set-display.service.js'

export default class ImportMaps extends AuthenticatedCommand<typeof ImportMaps> {
  static args = {target: Args.string({description: 'Staging table, exact transform map name or map sys_id.', required: true})}
  static description = 'Includes inactive maps in order, field mappings and event script metadata, not script bodies. ' +
    'A table name takes precedence over a map name. Narrow by sys_id if more than 50 maps match. Date formats are configuration, not a prediction of transformed values.'
  static examples = ['<%= config.bin %> <%= command.id %> u_asset_stage', '<%= config.bin %> <%= command.id %> "Asset import" --json']
  static guide: CommandGuide = {
    effect: 'read', keywords: ['import dates', 'date format', 'transform maps', 'coalesce', 'sys_transform_entry'],
    output: '{matchedBy, maps[{name, source_table, target_table, active, entries[], scripts[]}]}',
    seeAlso: ['import-set check', 'import-set runs'],
    useFor: ['which date format a field mapping uses', 'which fields match existing records'],
    useInstead: [{command: 'import-set check', for: 'matching CSV headers to staging columns before looking at target fields'}],
  }
  static summary = 'List transform maps, field mappings, coalesce settings and import date formats.'

  protected checkInput(): void {
    checkTarget(this.args.target)
  }

  public async run(): Promise<Maps> {
    const result = await importReader(this.instance, 'listMaps').listMaps(this.args.target)
    if (!this.jsonEnabled()) this.log(renderMaps(result))
    return result
  }
}
