import {Args} from '@oclif/core'
import {type SkippedDecisionResult, type SkippedReview, SkippedUpdateReview} from '@sonisoft/now-sdk-ext-core'

import {findingLine, PromotionCommand} from '../../common/promotion-command.js'
import {yesFlag} from '../../common/record-command.js'

export default class UpgradeRetain extends PromotionCommand<typeof UpgradeRetain> {
  static args = {
    finding: Args.string({description: 'sys_id of the finding, from nex upgrade skipped.', required: true}),
  }
  static description = 'Keep a customization that an upgrade skipped, and mark the finding as reviewed. The file is not changed. Without --yes nothing is changed.'
  static examples = ['<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --yes --auth dev']
  static flags = {
    yes: yesFlag('Mark it as reviewed.'),
  }

  public async run(): Promise<SkippedDecisionResult | SkippedReview> {
    this.requireId(this.args.finding, 'The finding')
    const upgrades = new SkippedUpdateReview(this.instance); const review = await upgrades.review(this.args.finding)
    this.print(findingLine(review.finding))
    if (!this.flags.yes) {
      this.print('Nothing was changed. Add --yes to keep the customization and mark it as reviewed.')
      return review
    }

    const result = await upgrades.retain(review)
    this.print('Marked as reviewed and retained; read back.')
    return result
  }
}
