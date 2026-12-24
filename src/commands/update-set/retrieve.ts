import {Args, Flags} from '@oclif/core'
import {type RetrievedUpdateSet, RetrievedUpdateSetManager} from '@sonisoft/now-sdk-ext-core'

import {PromotionCommand, setLine} from '../../common/promotion-command.js'
import {timeoutFlag} from '../../common/script-run.js'

export default class UpdateSetRetrieve extends PromotionCommand<typeof UpdateSetRetrieve> {
  static args = {
    set: Args.string({description: 'sys_id of the complete update set on the source instance.', required: true}),
  }
  static description = `Retrieve a complete update set from a source instance into this one (--auth is the target).

The set arrives as a Retrieved Update Set. Nothing in it is applied until it is previewed and committed. Needs
the sn_cicd.sys_ci_automation role.`
  static examples = ['<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --source Dev --auth test']
  static flags = {
    source: Flags.string({description: 'Name or sys_id of the source, from nex update-set sources.', required: true}),
    timeout: timeoutFlag('Seconds to wait. The retrieval carries on by itself after that.', 600, 3600),
  }

  public async run(): Promise<RetrievedUpdateSet> {
    this.requireId(this.args.set, 'The set')
    const set = await this.follow(options => new RetrievedUpdateSetManager(this.instance).retrieve(this.args.set, this.flags.source, options), this.flags.timeout!)
    this.print(`Retrieved: ${setLine(set)}`, `Next: nex update-set preview ${set.sysId}${this.connection()}`)
    return set
  }
}
