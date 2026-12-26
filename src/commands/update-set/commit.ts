import {Flags} from '@oclif/core'
import {type RetrievedContents, type RetrievedUpdateSet, RetrievedUpdateSetManager} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {contentLines, problemLine, PromotionCommand, setArg, setLine} from '../../common/promotion-command.js'
import {yesFlag} from '../../common/record-command.js'
import {timeoutFlag} from '../../common/script-run.js'

export default class UpdateSetCommit extends PromotionCommand<typeof UpdateSetCommit> {
  static args = {set: setArg}
  static description = `Commit a previewed Retrieved Update Set on this instance (--auth is the target).

Without --yes only shows what it would apply. A commit applies everything the set holds, scripts and scheduled
jobs included, and overwrites what the instance has. Refused while a preview problem is undecided. With
--ordered, several sets are committed in the given order, in one operation; all must be ready.`
  static examples = [
    '<%= config.bin %> <%= command.id %> "Sprint 12" --auth test',
    '<%= config.bin %> <%= command.id %> "Sprint 12" --yes --auth test',
    '<%= config.bin %> <%= command.id %> "Sprint 11" "Sprint 12" --ordered --yes --auth test',
  ]
  static flags = {
    ordered: Flags.boolean({description: 'Commit several sets, in the order they are given.'}),
    timeout: timeoutFlag('Seconds to wait. The commit carries on by itself after that.', 600, 3600),
    yes: yesFlag('Commit.'),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['deploy', 'promote', 'apply an update set', 'go live'],
    output: 'without --yes [{set, summary[], skipped, truncated}]; with it [{sysId, name, state, application, localUpdateSet}]',
    seeAlso: ['update-set preview', 'update-set problems', 'update-set compare'],
    useFor: [
      'the last step of a promotion: applying a loaded or retrieved set',
      'committing several sets in order (--ordered)',
    ],
    useInstead: [
      {command: 'update-set complete', for: 'closing a set on the instance where it was made, which has to happen before it can be moved'},
      {command: 'update-set preview', for: 'a set in the state loaded; it cannot be committed before'},
    ],
  }
  static strict = false
  static summary = 'Commit a previewed update set on this instance; preview without --yes.'

  public async run(): Promise<RetrievedContents[] | RetrievedUpdateSet[]> {
    const {ordered, timeout, yes} = this.flags
    // `strict = false` allows several sets; the parser separates them from the flags.
    const wanted = (await this.parse(UpdateSetCommit)).argv as string[]
    if (wanted.length > 1 && !ordered) throw usageError('Several sets need --ordered, which commits them in the given order. Nothing was started.')
    const manager = new RetrievedUpdateSetManager(this.instance)
    const sets = await Promise.all(wanted.map(name => manager.get(name)))
    const url = (this.instance.credential as undefined | {instanceUrl?: string})?.instanceUrl
    if (url) this.print(`Target: ${URL.parse(url)?.origin ?? ''}`)
    const contents: RetrievedContents[] = []
    // One at a time, so that the output keeps the order of the commit.
    /* eslint-disable no-await-in-loop */
    for (const set of sets) {
      const held = await manager.contents(set.sysId)
      contents.push(held)
      this.print(setLine(set), 'Updates to apply:', ...contentLines(held))
      if (set.state !== 'previewed') continue
      const {problems, undecided} = await manager.listProblems(set.sysId)
      if (undecided > 0) this.print(`${undecided} undecided problem(s); it cannot be committed before they are decided:`, ...problems.filter(problem => !problem.decided).slice(0, 10).map(problem => `  ${problemLine(problem)}`))
    }

    /* eslint-enable no-await-in-loop */
    if (!yes) {
      this.print('Nothing was changed. Add --yes to commit.')
      return contents
    }

    const committed = await this.follow(async options => sets.length > 1 ? manager.commitOrdered(sets.map(set => set.sysId), options) : [await manager.commit(sets[0].sysId, options)], timeout!)
    this.print('Committed; read back:', ...committed.map(set => `  ${setLine(set)}`))
    return committed
  }
}
