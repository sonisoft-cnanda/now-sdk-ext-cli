 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../../common/authenticated-command.js'
import { type CommandGuide } from '../../../common/command-guide.js'
import { usageError } from '../../../common/exit-codes.js'
import { requireDraftRef, resolveActivity, resolveDraftVersion, resolveExit } from '../../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../../services/workflow-display.service.js'

export class ConditionUpdate extends AuthenticatedCommand<typeof ConditionUpdate> {

  static args = {
  }
  static description = 'Changes one exit of an activity on your checked-out draft of a legacy Workflow Editor workflow.\n\n' +
    '--condition replaces the JavaScript condition, --rename the name and --order the evaluation order; what is ' +
    'not given is kept. At least one of them is required: a command line with none is refused and nothing is ' +
    'written. The transitions that leave by the exit are kept. There is no flag here for the else and error marks that nex ' +
    'workflow condition add sets.\n\n' +
    'Name the draft with --workflow (the workflow name or sys_id) or --version (the draft version sys_id); it ' +
    'must be checked out to you (nex workflow checkout). The activity is given by its name or sys_id, and the ' +
    'exit by its name or sys_id with --exit. This edits a legacy Workflow Editor workflow, not a Flow Designer ' +
    'flow.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --activity "Check stock" --exit Backordered --condition "activity.result == \'backorder\'"',
      description: 'Change an exit\'s condition',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --activity "Check stock" --exit Backordered --rename "On backorder" --order 200',
      description: 'Rename an exit and change its evaluation order',
    },
  ]
static flags = {
    'activity': Flags.string({ description: 'Activity name or sys_id', required: true }),
    'condition': Flags.string({ char: 'c', description: 'New JavaScript condition' }),
    'exit': Flags.string({ char: 'e', description: 'Exit name or sys_id', required: true }),
    'order': Flags.integer({ description: 'New evaluation order' }),
    'rename': Flags.string({ description: 'New exit name' }),
    'version': Flags.string({ char: 'v', description: 'sys_id of your draft version, in place of --workflow' }),
    'workflow': Flags.string({ char: 'w', description: 'Workflow name or sys_id (uses your checked-out draft)' }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'wf_condition', 'exit', 'edit exit', 'branch condition', 'rename exit'],
    output: '{message, condition, success}',
    seeAlso: ['workflow condition add', 'workflow condition remove', 'workflow show'],
    useFor: [
      'changing the condition an exit is taken on',
      'renaming an exit or changing its evaluation order',
    ],
    useInstead: [
      {command: 'workflow activity update', for: 'changing the activity itself: its variables, name, stage or position'},
      {command: 'workflow transition add', for: 'changing where an exit leads: add the new line, then remove the old one'},
      {command: 'workflow condition add', for: 'a new exit'},
    ],
  }
  static summary = 'Change an exit (condition) of an activity on your draft: its name, condition or order.'

  /** The draft must be named and a change given. With no change the command used to report success and write nothing. */
  protected checkInput(): void {
    const { flags } = this
    requireDraftRef(flags.workflow, flags.version)
    if (flags.condition === undefined && flags.rename === undefined && flags.order === undefined) {
      throw usageError('Nothing to change: pass at least one of --condition, --rename and --order. Nothing was written.', [
        `${this.config.bin} workflow condition update --workflow <workflow> --activity <activity> --exit <exit> --rename "<new name>"`,
        `The exit as it is now: ${this.config.bin} workflow show <workflow>`,
      ])
    }
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(ConditionUpdate)
    const json = flags.json ?? false
    try {
      const wm = new WorkflowManager(this.instance)
      const version = await resolveDraftVersion(wm, flags.workflow, flags.version)
      const activity = await resolveActivity(wm, version, flags.activity)
      const condition = await resolveExit(wm, version, activity, flags.exit)
      await wm.updateCondition(condition, { condition: flags.condition, name: flags.rename, order: flags.order })
      for (const line of new WorkflowDisplayService().formatChange('Exit updated.', { condition }, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when updating exit.', error as Error)
      this.error(error as Error)
    }
  }
}
