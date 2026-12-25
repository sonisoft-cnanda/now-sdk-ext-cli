import {Args, Flags} from '@oclif/core'
import {type RetrievedUpdateSet, RetrievedUpdateSetManager} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {PromotionCommand, setLine} from '../../common/promotion-command.js'
import {timeoutFlag} from '../../common/script-run.js'

export default class UpdateSetRetrieve extends PromotionCommand<typeof UpdateSetRetrieve> {
  static args = {
    set: Args.string({description: 'sys_id of the complete update set on the source instance.', required: true}),
  }
  static description = `Retrieve a complete update set from a source instance into this one (--auth is the target).

The set arrives as a Retrieved Update Set. Nothing in it is applied yet. In order:
retrieve, preview, decide each problem, commit. Needs
the sn_cicd.sys_ci_automation role.`
  static examples = ['<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --source Dev --auth test']
  static flags = {
    source: Flags.string({description: 'Name or sys_id of the source, from nex update-set sources.', required: true}),
    timeout: timeoutFlag('Seconds to wait. The retrieval carries on by itself after that.', 600, 3600),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['move an update set', 'promote', 'deploy to test', 'pull from dev'],
    output: '{sysId, name, state, application, localUpdateSet}',
    seeAlso: ['update-set sources', 'update-set preview', 'update-set commit'],
    useFor: [
      'moving a finished update set to test or production when that instance has yours as a source',
      'the first step of a promotion: preview and commit follow',
    ],
    useInstead: [
      {command: 'update-set load', for: 'an update set in an XML file, or a source this instance does not have'},
      {command: 'update-set compare', for: 'checking that sets that were moved have arrived'},
    ],
  }
  static summary = 'Retrieve a complete update set from another instance into this one; nothing is applied.'

  protected checkInput(): void {
    this.requireId(this.args.set, 'The set')
  }

  public async run(): Promise<RetrievedUpdateSet> {
    const set = await this.follow(options => new RetrievedUpdateSetManager(this.instance).retrieve(this.args.set, this.flags.source, options), this.flags.timeout!)
    this.print(`Retrieved: ${setLine(set)}`, `Next: nex update-set preview ${set.sysId}${this.connection()}`)
    return set
  }
}
