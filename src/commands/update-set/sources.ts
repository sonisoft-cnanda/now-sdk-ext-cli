import {RetrievedUpdateSetManager, type UpdateSetSource} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {PromotionCommand} from '../../common/promotion-command.js'
import {clean} from '../../common/record-command.js'

export default class UpdateSetSources extends PromotionCommand<typeof UpdateSetSources> {
  static description = 'Prints the name, address and state of each update set source of the instance that --auth names. Their credentials are never read.\n\nEmpty means that none is set up, or that you may not read them; update-set load takes a file instead.'
  static examples = ['<%= config.bin %> <%= command.id %> --auth test']
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['remote instance', 'update source', 'sys_update_set_source'],
    output: '[{sysId, name, url, active}]',
    seeAlso: ['update-set retrieve'],
    useFor: [
      'the name to pass to update-set retrieve --source',
      'whether a source instance is set up and active',
    ],
    useInstead: [
      {command: 'auth list', for: 'the instances this machine can sign in to'},
    ],
  }
  static summary = 'List the instances that this one can retrieve update sets from.'

  public async run(): Promise<UpdateSetSource[]> {
    const sources = await new RetrievedUpdateSetManager(this.instance).listSources()
    this.print(...(sources.length > 0 ? sources.map(source => `${clean(source.name)} (${source.sysId})  ${clean(source.url)}${source.active ? '' : '  NOT ACTIVE'}`) : ['No update set source, or you may not read them.']))
    return sources
  }
}
