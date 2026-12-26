 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../../common/authenticated-command.js'
import { type CommandGuide } from '../../../common/command-guide.js'
import { parseInput, parseVariables, resolveActivity, resolveDraftVersion } from '../../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../../services/workflow-display.service.js'

export class ActivityUpdate extends AuthenticatedCommand<typeof ActivityUpdate> {

  static args = {
  }
  static description = 'Changes one activity on your checked-out draft of a legacy Workflow Editor workflow.\n\n' +
    '--var element=value (repeatable) and --vars-file (a JSON object; --var wins for the same element) set ' +
    'variable values through the activity form; variables you do not pass keep their values. --rename changes the ' +
    'name, --stage the stage (a stage name, value or sys_id; "" clears it), --input the input mapping of an ' +
    'Activity Designer activity (a JSON object), and --x and --y the position on the canvas. There is no flag for ' +
    'the type of the activity: remove it and add another. Its exits are changed with the nex workflow condition ' +
    'commands and its lines with the nex workflow transition commands.\n\n' +
    'Name the draft with --workflow (the workflow name or sys_id) or --version (the draft version sys_id); it ' +
    'must be checked out to you (nex workflow checkout). The activity is given by its name, which must be unique ' +
    'on the draft, or by its sys_id. With no change given, nothing is written and the command still reports ' +
    'success. Nothing is live until nex workflow publish.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --activity "Wait 1 day" --var duration=172800 --rename "Wait 2 days"',
      description: 'Change a timer\'s duration and rename it',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --activity "Notify" --x 400 --y 200',
      description: 'Move an activity on the canvas',
    },
  ]
static flags = {
    'activity': Flags.string({ description: 'Activity name or sys_id', required: true }),
    'input': Flags.string({ description: 'Activity Designer input mapping as a JSON object' }),
    'rename': Flags.string({ description: 'New activity name' }),
    'stage': Flags.string({ description: 'Stage name, value or sys_id ("" clears it)' }),
    'var': Flags.string({ description: 'Variable value as element=value (repeatable); wins over --vars-file for the same element', multiple: true }),
    'vars-file': Flags.string({ description: 'JSON file with variable values keyed by element' }),
    'version': Flags.string({ char: 'v', description: 'sys_id of your draft version, in place of --workflow' }),
    'workflow': Flags.string({ char: 'w', description: 'Workflow name or sys_id (uses your checked-out draft)' }),
    'x': Flags.integer({ description: 'Canvas x position' }),
    'y': Flags.integer({ description: 'Canvas y position' }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'wf_activity', 'edit activity', 'activity variables', 'rename activity', 'move activity'],
    output: '{message, activity, success}',
    seeAlso: ['workflow show', 'workflow definitions', 'workflow activity add', 'workflow condition update'],
    useFor: [
      'changing an activity\'s settings: a timer\'s duration, an approval\'s approvers, a script',
      'renaming an activity or moving it on the canvas',
      'setting or clearing an activity\'s stage',
    ],
    useInstead: [
      {command: 'workflow show', for: 'reading the activity\'s current variable values first'},
      {command: 'workflow definitions', for: 'the variable names and allowed values of the activity\'s type'},
      {command: 'workflow condition update', for: 'changing an exit: its name, condition or order'},
      {command: 'workflow transition add', for: 'connecting the activity to another one'},
    ],
  }
  static summary = 'Change an activity on your checked-out draft: variables, name, stage or position.'

  async run(): Promise<void> {
    const { flags } = await this.parse(ActivityUpdate)
    const json = flags.json ?? false
    try {
      const wm = new WorkflowManager(this.instance)
      const version = await resolveDraftVersion(wm, flags.workflow, flags.version)
      const activity = await resolveActivity(wm, version, flags.activity)
      await wm.updateActivity(activity, {
        input: parseInput(flags.input),
        name: flags.rename,
        stage: flags.stage,
        variables: parseVariables(flags.var, flags['vars-file']) as Parameters<WorkflowManager['updateActivity']>[1]['variables'],
        x: flags.x,
        y: flags.y,
      })
      for (const line of new WorkflowDisplayService().formatChange('Activity updated.', { activity }, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when updating activity.', error as Error)
      this.error(error as Error)
    }
  }
}
