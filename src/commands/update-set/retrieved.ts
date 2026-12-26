import {Args, Flags} from '@oclif/core'
import {type RetrievedContents, type RetrievedUpdateSet, RetrievedUpdateSetManager} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {contentLines, PromotionCommand, setLine} from '../../common/promotion-command.js'
import {limitFlag} from '../../common/record-command.js'

export default class UpdateSetRetrieved extends PromotionCommand<typeof UpdateSetRetrieved> {
  static args = {
    set: Args.string({description: 'sys_id or exact name of one set, to see what it holds.'}),
  }
  static description = 'List Retrieved Update Sets, newest first, or show what one holds and what a commit of it would apply. Read-only.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --state previewed --auth test',
    '<%= config.bin %> <%= command.id %> "Sprint 12" --auth test',
  ]
  static flags = {
    limit: limitFlag(),
    state: Flags.option({description: 'Only sets in this state.', options: ['loaded', 'previewed', 'committed'] as const})(),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['remote update set', 'sys_remote_update_set', 'loaded', 'previewed'],
    output: '[{sysId, name, state, application, localUpdateSet}]; with a set {set, summary[], skipped, truncated}',
    seeAlso: ['update-set preview', 'update-set commit'],
    useFor: [
      'which moved sets wait for a preview or a commit',
      'what a commit of one set would apply',
    ],
    useInstead: [
      {command: 'update-set', for: 'update sets made on this instance'},
    ],
  }
  static summary = 'List the update sets that were loaded or retrieved here, or show what one would apply.'

  public async run(): Promise<RetrievedContents | RetrievedUpdateSet[]> {
    const manager = new RetrievedUpdateSetManager(this.instance)
    if (this.args.set) {
      const contents = await manager.contents((await manager.get(this.args.set)).sysId)
      this.print(setLine(contents.set), 'Updates to apply:', ...contentLines(contents))
      return contents
    }

    const sets = await manager.list({limit: this.flags.limit, state: this.flags.state})
    this.print(...(sets.length > 0 ? sets.map(set => setLine(set)) : ['No Retrieved Update Set was found.']))
    return sets
  }
}
