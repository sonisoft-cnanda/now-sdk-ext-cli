import {Args, Flags} from '@oclif/core'
import {type ProblemDecisionPlan, type ProblemDecisionResult, RetrievedUpdateSetManager} from '@sonisoft/now-sdk-ext-core'

import {problemLine, PromotionCommand, setArg} from '../../common/promotion-command.js'
import {yesFlag} from '../../common/record-command.js'

export default class UpdateSetDecide extends PromotionCommand<typeof UpdateSetDecide> {
  // In the order they are given on the command line.
  static args = {
    set: setArg,
    problem: Args.string({description: 'sys_id of the problem, from nex update-set problems.', required: true}), // eslint-disable-line perfectionist/sort-objects
  }
  static description = `Decide one preview problem, as "Accept remote update" and "Skip remote update" on the form do.

--accept applies the update in spite of the problem and overwrites what the instance has. --skip leaves the
update out and keeps what the instance has. Without --yes only shows what the decision would do. There is no
way to decide several at once.`
  static examples = [
    '<%= config.bin %> <%= command.id %> "Sprint 12" 0123456789abcdef0123456789abcdef --skip --auth test',
    '<%= config.bin %> <%= command.id %> "Sprint 12" 0123456789abcdef0123456789abcdef --skip --yes --auth test',
  ]
  static flags = {
    accept: Flags.boolean({description: 'Apply the update in spite of the problem.', exactlyOne: ['accept', 'skip']}),
    skip: Flags.boolean({description: 'Leave the update out.'}),
    yes: yesFlag('Record the decision.'),
  }

  public async run(): Promise<ProblemDecisionPlan | ProblemDecisionResult> {
    this.requireId(this.args.problem, 'The problem')
    const manager = new RetrievedUpdateSetManager(this.instance)
    const plan = await manager.planDecision((await manager.get(this.args.set)).sysId, this.args.problem, this.flags.accept ? 'accept' : 'skip')
    this.print(problemLine(plan.problem), plan.effect, ...(plan.sameUpdate.length > 0 ? ['Other problems of the same update:', ...plan.sameUpdate.map(problem => `  ${problemLine(problem)}`)] : []))
    if (plan.alreadyDecided) {
      this.print('It was decided this way already; nothing was changed.')
      return plan
    }

    if (!this.flags.yes) {
      this.print('Nothing was changed. Add --yes to decide this.')
      return plan
    }

    const result = await manager.applyDecision(plan)
    this.print(`Decided; read back: ${result.problem.status}. ${result.undecided} undecided problem(s) left.`)
    return result
  }
}
