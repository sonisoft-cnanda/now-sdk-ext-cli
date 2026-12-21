 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../../common/authenticated-command.js'
import { type CommandGuide } from '../../../common/command-guide.js'
import { requireDraftRef, resolveActivity, resolveDraftVersion } from '../../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../../services/workflow-display.service.js'

export class ConditionAdd extends AuthenticatedCommand<typeof ConditionAdd> {

  static args = {
  }
  static description = 'Creates one exit, a wf_condition record, on an activity of your checked-out draft of a legacy workflow.\n\n' +
    'An exit is a JavaScript condition evaluated when the activity finishes, usually against activity.result ' +
    '(core activities) or activityOutput.<name> (Activity Designer activities). --else marks the exit taken when ' +
    'no other matches, --error the one taken when the activity faults, and --order sets the evaluation order. The ' +
    'new exit leads nowhere until it is connected with nex workflow transition add --from <activity> --exit ' +
    '<name> --to <activity>.\n\n' +
    'Name the draft with --workflow (the workflow name or sys_id) or --version (the draft version sys_id); it ' +
    'must be checked out to you (nex workflow checkout). The activity is given by its name or sys_id. This is an ' +
    'exit of a Workflow Editor activity: it is not the trigger condition of the workflow, and not a condition in ' +
    'a Flow Designer flow.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --activity "Check stock" --name Backordered --condition "activity.result == \'backordered\'"',
      description: 'Add a custom exit that a Run Script activity can take by setting activity.result',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --activity "Check stock" --name "In stock" --condition "activity.result == \'in_stock\'" --order 100 --json',
      description: 'Add an exit with an evaluation order and read its sys_id as JSON',
    },
  ]
static flags = {
    'activity': Flags.string({ description: 'Activity name or sys_id', required: true }),
    'condition': Flags.string({ char: 'c', description: 'JavaScript condition, e.g. activity.result == \'skipped\'', required: true }),
    'else': Flags.boolean({ default: false, description: 'Taken when no other exit matches' }),
    'error': Flags.boolean({ default: false, description: 'Taken when the activity faults' }),
    'name': Flags.string({ char: 'n', description: 'Exit name', required: true }),
    'order': Flags.integer({ description: 'Evaluation order (wf_condition.order), a whole number' }),
    'version': Flags.string({ char: 'v', description: 'sys_id of your draft version, in place of --workflow' }),
    'workflow': Flags.string({ char: 'w', description: 'Workflow name or sys_id (uses your checked-out draft)' }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'wf_condition', 'exit', 'branch', 'activity result', 'outcome'],
    output: '{message, condition, success}',
    seeAlso: ['workflow transition add', 'workflow condition update', 'workflow condition remove', 'workflow show'],
    useFor: [
      'adding a branch (exit) to an activity, such as a custom result of a Run Script',
      'adding an else or an error exit to an activity',
    ],
    useInstead: [
      {command: 'workflow transition add', for: 'connecting an exit that already exists to another activity'},
      {command: 'workflow condition update', for: 'changing the condition or the name of an existing exit'},
      {command: 'workflow activity add', for: 'a new activity: its default exits are created with it'},
      {command: 'workflow show', for: 'the exits an activity already has'},
    ],
  }
  static summary = 'Add an exit (condition) to an activity on your checked-out legacy workflow draft.'

  protected checkInput(): void {
    requireDraftRef(this.flags.workflow, this.flags.version)
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(ConditionAdd)
    const json = flags.json ?? false
    try {
      const wm = new WorkflowManager(this.instance)
      const version = await resolveDraftVersion(wm, flags.workflow, flags.version)
      const condition = await wm.addCondition({
        activity: await resolveActivity(wm, version, flags.activity),
        condition: flags.condition,
        elseFlag: flags.else || undefined,
        error: flags.error || undefined,
        name: flags.name,
        order: flags.order,
      })
      for (const line of new WorkflowDisplayService().formatChange(`Exit '${flags.name}' added.`, { condition }, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when adding exit.', error as Error)
      this.error(error as Error)
    }
  }
}
