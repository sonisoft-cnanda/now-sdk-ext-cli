import {Flags} from '@oclif/core'
import {type PreviewProblems, RetrievedUpdateSetManager} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {problemLine, PromotionCommand, setArg} from '../../common/promotion-command.js'

export default class UpdateSetProblems extends PromotionCommand<typeof UpdateSetProblems> {
  static args = {set: setArg}
  static description = 'List the preview problems of a Retrieved Update Set. Read-only.'
  static examples = ['<%= config.bin %> <%= command.id %> "Sprint 12" --undecided --auth test']
  static flags = {
    undecided: Flags.boolean({description: 'Only problems that still need a decision.'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['collisions', 'conflicts', 'skipped updates'],
    output: '{problems[{sysId, type, status, decided, description}], undecided, truncated}',
    seeAlso: ['update-set preview', 'update-set decide'],
    useFor: [
      'what still needs a decision before a commit (--undecided)',
      'the sys_id of a problem, for update-set decide',
    ],
    useInstead: [
      {command: 'update-set preview', for: 'running the preview; without one there are no problems to list'},
    ],
  }
  static summary = 'List the preview problems of a retrieved update set, and which are undecided.'

  public async run(): Promise<PreviewProblems> {
    const manager = new RetrievedUpdateSetManager(this.instance)
    const found = await manager.listProblems((await manager.get(this.args.set)).sysId)
    const result = this.flags.undecided ? {...found, problems: found.problems.filter(problem => !problem.decided)} : found
    this.print(...result.problems.map(problem => problemLine(problem)), `${found.undecided} undecided${found.truncated ? '; there are more than 500 problems, and only those were read' : ''}.`)
    return result
  }
}
