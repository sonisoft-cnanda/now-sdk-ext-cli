import {RetrievedUpdateSetManager, type UpdateSetSource} from '@sonisoft/now-sdk-ext-core'

import {PromotionCommand} from '../../common/promotion-command.js'
import {clean} from '../../common/record-command.js'

export default class UpdateSetSources extends PromotionCommand<typeof UpdateSetSources> {
  static description = 'List the instances that this one can retrieve update sets from. Their credentials are never read. Read-only.'
  static examples = ['<%= config.bin %> <%= command.id %> --auth test']

  public async run(): Promise<UpdateSetSource[]> {
    const sources = await new RetrievedUpdateSetManager(this.instance).listSources()
    this.print(...(sources.length > 0 ? sources.map(source => `${clean(source.name)} (${source.sysId})  ${clean(source.url)}${source.active ? '' : '  NOT ACTIVE'}`) : ['No update set source, or you may not read them.']))
    return sources
  }
}
