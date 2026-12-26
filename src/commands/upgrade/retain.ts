import {Args} from '@oclif/core'
import {type SkippedDecisionResult, type SkippedReview, SkippedUpdateReview} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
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
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['skipped update', 'keep my change', 'reviewed'],
    output: 'without --yes the review {finding, revert, problem}; with it the finding as it was read back',
    seeAlso: ['upgrade skipped', 'upgrade revert'],
    useFor: [
      'closing a finding when your version is the one to keep',
    ],
    useInstead: [
      {command: 'upgrade revert', for: 'taking the version the upgrade brought'},
      {command: 'upgrade skipped', for: 'seeing the difference first'},
    ],
  }
  static summary = 'Keep a customization that an upgrade skipped, and mark it reviewed; preview without --yes.'

  protected checkInput(): void {
    this.requireId(this.args.finding, 'The finding')
  }

  public async run(): Promise<SkippedDecisionResult | SkippedReview> {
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
