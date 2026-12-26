import {Args, Flags} from '@oclif/core'
import {type SkippedFinding, type SkippedReview, SkippedUpdateReview} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {findingLine, PromotionCommand} from '../../common/promotion-command.js'
import {changeLines, clean, limitFlag, versionLine} from '../../common/record-command.js'

export default class UpgradeSkipped extends PromotionCommand<typeof UpgradeSkipped> {
  static args = {
    finding: Args.string({description: 'sys_id of one finding, to see what a revert would change.'}),
  }
  static description = `List the customized files that upgrades skipped and nobody reviewed, or review one. Read-only.

With a finding, shows what going back to the installed version would change. Then keep the customization with
nex upgrade retain, or go back with nex upgrade revert.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --auth dev',
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --auth dev',
  ]
  static flags = {
    'include-unchanged': Flags.boolean({description: 'Also files whose skipped version equals what the instance has.'}),
    limit: limitFlag(500),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['skipped updates', 'sys_upgrade_history_log', 'after an upgrade', 'out of the box'],
    output: '{findings[{sysId, dispositionLabel, type, name, updateName, upgrade}], hasMore}; with a finding {finding, revert{from, to, changes[], drift[]}, problem}',
    seeAlso: ['upgrade retain', 'upgrade revert', 'upgrade customizations'],
    useFor: [
      'the review after an upgrade: what was not updated because it was customized',
      'what going back to the installed version of one file would change',
    ],
    useInstead: [
      {command: 'upgrade customizations', for: 'every customized file, whether an upgrade skipped it or not'},
    ],
  }
  static summary = 'List customized files that upgrades skipped and nobody reviewed, or review one.'

  protected checkInput(): void {
    if (this.args.finding) this.requireId(this.args.finding, 'The finding')
  }

  public async run(): Promise<SkippedReview | {findings: SkippedFinding[]; hasMore: boolean}> {
    const upgrades = new SkippedUpdateReview(this.instance)
    if (this.args.finding) {
      const review = await upgrades.review(this.args.finding)
      this.print(...reviewLines(review), ...driftLines(review))
      return review
    }

    const result = await upgrades.list({includeUnchanged: this.flags['include-unchanged'], limit: this.flags.limit})
    this.print(...result.findings.map(finding => findingLine(finding)), `${result.findings.length} finding(s) to review.${result.hasMore ? ' There are more; raise --limit.' : ''}`)
    return result
  }
}

export function reviewLines({finding, problem, revert}: SkippedReview): string[] {
  if (!revert) return [findingLine(finding), `Cannot be reverted: ${clean(problem ?? '')}`]
  return [
    findingLine(finding), `In use:    ${versionLine(revert.from)}`, `Installed: ${versionLine(revert.to)}`, 'Changes, from the one in use to the installed one:', ...changeLines(revert.changes),
  ]
}

/** Apart from the review: a revert has to say this with --json too. */
export const driftLines = ({revert}: SkippedReview): string[] =>
  revert && revert.drift.length > 0 ? [`WARNING: changed without a version, and overwritten by a revert: ${revert.drift.map(field => clean(field)).join(', ')}`] : []
