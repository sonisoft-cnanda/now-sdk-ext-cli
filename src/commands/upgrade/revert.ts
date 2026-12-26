import {Args} from '@oclif/core'
import {type SkippedDecisionResult, type SkippedReview, SkippedUpdateReview} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {PromotionCommand} from '../../common/promotion-command.js'
import {yesFlag} from '../../common/record-command.js'
import {cancelOnInterrupt, timeoutFlag} from '../../common/script-run.js'
import {driftLines, reviewLines} from './skipped.js'

export default class UpgradeRevert extends PromotionCommand<typeof UpgradeRevert> {
  static args = {
    finding: Args.string({description: 'sys_id of the finding, from nex upgrade skipped.', required: true}),
  }
  static description = `Go back to the installed version of a file that an upgrade skipped, and mark the finding as reverted.

Without --yes only shows what would change. The revert is captured in your CURRENT UPDATE SET, so select the
right one first (nex update-set). The run is recorded: nex exec rollback <execution> can undo it.`
  static examples = [
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --yes --auth dev',
  ]
  static flags = {
    timeout: timeoutFlag('Seconds before the revert is cancelled on the instance.', 240),
    yes: yesFlag('Revert.'),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['skipped update', 'revert to out of the box', 'OOB'],
    output: 'without --yes the review {finding, revert, problem}; with it {finding, reverted{executionId, unverified[]}}',
    seeAlso: ['upgrade skipped', 'upgrade retain', 'exec rollback'],
    useFor: [
      'giving up a customization for the version an upgrade brought',
    ],
    useInstead: [
      {command: 'upgrade retain', for: 'keeping your version'},
      {command: 'record revert', for: 'going back to any earlier version of a file, with no upgrade finding involved'},
    ],
  }
  static summary = 'Take the installed version of a file an upgrade skipped; preview without --yes.'

  protected checkInput(): void {
    this.requireId(this.args.finding, 'The finding')
  }

  public async run(): Promise<SkippedDecisionResult | SkippedReview> {
    const upgrades = new SkippedUpdateReview(this.instance); const review = await upgrades.review(this.args.finding)
    this.print(...reviewLines(review))
    for (const line of driftLines(review)) this.note(line)
    if (!this.flags.yes) {
      this.print('Nothing was changed.', ...(review.revert ? ['Add --yes to revert.'] : []))
      return review
    }

    const result = await this.change(() => cancelOnInterrupt(line => this.note(line), signal => upgrades.revert(review, {signal, timeoutMs: this.flags.timeout! * 1000}), 'cancelling the revert on the instance'))
    this.print('Reverted, and the finding is marked; read back. Captured in your current update set.')
    if (result.reverted && result.reverted.unverified.length > 0) this.note(`Not readable, so not checked: ${result.reverted.unverified.join(', ')}`)
    if (result.reverted?.executionId) this.note(`Undo: nex exec rollback ${result.reverted.executionId}${this.connection()}`)
    return result
  }
}
