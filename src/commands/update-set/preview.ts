import {Errors, Flags} from '@oclif/core'
import {type PreviewResult, RetrievedUpdateSetManager} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {problemLine, PromotionCommand, setArg, setLine} from '../../common/promotion-command.js'
import {timeoutFlag} from '../../common/script-run.js'

export default class UpdateSetPreview extends PromotionCommand<typeof UpdateSetPreview> {
  static args = {set: setArg}
  static description = `Preview a Retrieved Update Set and list its problems.

Previewing again discards the decisions that were made about problems, so it is refused when there are some,
unless --discard-decisions is given. Needs the sn_cicd.sys_ci_automation role.`
  static examples = ['<%= config.bin %> <%= command.id %> "Sprint 12" --auth test']
  static flags = {
    'discard-decisions': Flags.boolean({description: 'Preview again although problems were decided.'}),
    timeout: timeoutFlag('Seconds to wait. The preview carries on by itself after that.', 600, 3600),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['collisions', 'conflicts', 'before a commit'],
    output: '{set, problems[{sysId, type, status, decided, description}], undecided, clean, truncated}',
    seeAlso: ['update-set problems', 'update-set decide', 'update-set commit'],
    useFor: [
      'the step between loading or retrieving a set and committing it',
      'finding what would collide on the target instance',
    ],
    useInstead: [
      {command: 'update-set problems', for: 'the problems of a set that was previewed already; it does not start a preview'},
      {command: 'update-set inspect', for: 'what a set of your own holds, on the instance where it was made'},
    ],
  }
  static summary = 'Preview a retrieved update set on the target and list its problems.'

  public async run(): Promise<PreviewResult> {
    const manager = new RetrievedUpdateSetManager(this.instance); const set = await manager.get(this.args.set)
    if (set.state === 'previewed' && !this.flags['discard-decisions']) {
      const decided = (await manager.listProblems(set.sysId)).problems.filter(problem => problem.decided).length
      if (decided > 0) throw new Errors.CLIError(`${decided} problem(s) of this set were decided, and previewing again would discard that. Nothing was started. Pass --discard-decisions to do it.`, {code: 'decisions_exist', exit: 1})
    }

    const result = await this.follow(options => manager.preview(set.sysId, options), this.flags.timeout!)
    this.print(setLine(result.set), ...result.problems.map(problem => problemLine(problem)))
    if (result.truncated) this.note('There are more than the 500 problems that were read, so this set cannot be committed with nex.')
    this.print(result.clean ? `No undecided problem. Next: nex update-set commit ${set.sysId}${this.connection()}`
      : `${result.undecided} undecided problem(s). Decide each with: nex update-set decide ${set.sysId} <problem> --skip or --accept${this.connection()}`)
    return result
  }
}
