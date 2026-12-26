 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../../common/authenticated-command.js'
import { type CommandGuide } from '../../../common/command-guide.js'
import { requireDraftRef, resolveActivity, resolveDraftVersion } from '../../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../../services/workflow-display.service.js'

export class ActivityRemove extends AuthenticatedCommand<typeof ActivityRemove> {

  static args = {
  }
  static description = 'Deletes one activity, with its exits and variable values, from your checked-out draft of a legacy workflow.\n\n' +
    'Every transition into or out of the activity is removed with it, which can leave the activities after it ' +
    'unreachable. --reconnect joins the line it sat on instead: the activity must have exactly one incoming and ' +
    'one outgoing transition, and the incoming one is pointed at the next activity. The Begin and End activities ' +
    'cannot be removed. There is no confirmation; nex workflow discard throws the whole draft away, and nothing ' +
    'is live until nex workflow publish.\n\n' +
    'Name the draft with --workflow (the workflow name or sys_id) or --version (the draft version sys_id); it ' +
    'must be checked out to you (nex workflow checkout). The activity is given by its name, which must be unique ' +
    'on the draft, or by its sys_id. This edits a legacy Workflow Editor workflow, not a Flow Designer flow.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --activity "Wait 1 day" --reconnect',
      description: 'Remove an activity and join the line it sat on',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --version 0123456789abcdef0123456789abcdef --activity fedcba9876543210fedcba9876543210 --json',
      description: 'Remove an activity by sys_id from a draft version, with its transitions',
    },
  ]
static flags = {
    'activity': Flags.string({ description: 'Activity name or sys_id', required: true }),
    'reconnect': Flags.boolean({
      default: false,
      description: 'Join its single incoming and outgoing transitions so the workflow stays connected; refused when it has more',
    }),
    'version': Flags.string({ char: 'v', description: 'sys_id of your draft version, in place of --workflow' }),
    'workflow': Flags.string({ char: 'w', description: 'Workflow name or sys_id (uses your checked-out draft)' }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'wf_activity', 'delete activity', 'remove step'],
    output: '{message, activity, success}',
    seeAlso: ['workflow activity add', 'workflow activity update', 'workflow show', 'workflow discard'],
    useFor: [
      'taking a step out of a legacy workflow',
      'removing an activity and keeping the path through it connected (--reconnect)',
    ],
    useInstead: [
      {command: 'workflow transition remove', for: 'removing only a line between two activities'},
      {command: 'workflow condition remove', for: 'removing one exit of an activity and keeping the activity'},
      {command: 'workflow discard', for: 'undoing every change on the draft'},
    ],
  }
  static summary = 'Remove an activity from your checked-out draft of a legacy workflow.'

  protected checkInput(): void {
    requireDraftRef(this.flags.workflow, this.flags.version)
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(ActivityRemove)
    const json = flags.json ?? false
    try {
      const wm = new WorkflowManager(this.instance)
      const version = await resolveDraftVersion(wm, flags.workflow, flags.version)
      const activity = await resolveActivity(wm, version, flags.activity)
      await wm.removeActivity(activity, { reconnect: flags.reconnect })
      for (const line of new WorkflowDisplayService().formatChange('Activity removed.', { activity }, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when removing activity.', error as Error)
      this.error(error as Error)
    }
  }
}
