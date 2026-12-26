 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../../common/authenticated-command.js'
import { type CommandGuide } from '../../../common/command-guide.js'
import { requireDraftRef, resolveActivity, resolveDraftVersion, resolveExit } from '../../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../../services/workflow-display.service.js'

export class ConditionRemove extends AuthenticatedCommand<typeof ConditionRemove> {

  static args = {
  }
  static description = 'Deletes one exit of an activity, and every transition that leaves by it, from your checked-out draft.\n\n' +
    'The activities those transitions led to stay, and may be left unreachable; nex workflow outline --analysis ' +
    'lists unreachable activities. There is no confirmation. Name the draft with --workflow (the workflow name or ' +
    'sys_id) or --version (the draft version sys_id); it must be checked out to you (nex workflow checkout). The ' +
    'activity is given by its name or sys_id, and the exit by its name or sys_id with --exit. This edits a legacy ' +
    'Workflow Editor workflow, not a Flow Designer flow.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --activity "Manager approval" --exit Skipped',
      description: 'Remove an approval\'s Skipped exit',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --version 0123456789abcdef0123456789abcdef --activity "Manager approval" --exit fedcba9876543210fedcba9876543210 --json',
      description: 'Remove an exit by sys_id from a draft version',
    },
  ]
static flags = {
    'activity': Flags.string({ description: 'Activity name or sys_id', required: true }),
    'exit': Flags.string({ char: 'e', description: 'Exit name or sys_id', required: true }),
    'version': Flags.string({ char: 'v', description: 'sys_id of your draft version, in place of --workflow' }),
    'workflow': Flags.string({ char: 'w', description: 'Workflow name or sys_id (uses your checked-out draft)' }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'wf_condition', 'exit', 'delete exit', 'branch'],
    output: '{message, condition, success}',
    seeAlso: ['workflow condition add', 'workflow condition update', 'workflow transition remove', 'workflow show'],
    useFor: [
      'removing a branch (exit) that an activity should no longer take',
      'removing an exit together with the lines that leave by it',
    ],
    useInstead: [
      {command: 'workflow transition remove', for: 'removing a line and keeping the exit'},
      {command: 'workflow condition update', for: 'changing the exit rather than deleting it'},
      {command: 'workflow activity remove', for: 'removing the whole activity with all its exits'},
    ],
  }
  static summary = 'Remove an exit (condition) from an activity on your checked-out legacy workflow draft.'

  protected checkInput(): void {
    requireDraftRef(this.flags.workflow, this.flags.version)
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(ConditionRemove)
    const json = flags.json ?? false
    try {
      const wm = new WorkflowManager(this.instance)
      const version = await resolveDraftVersion(wm, flags.workflow, flags.version)
      const activity = await resolveActivity(wm, version, flags.activity)
      const condition = await resolveExit(wm, version, activity, flags.exit)
      await wm.removeCondition(condition)
      for (const line of new WorkflowDisplayService().formatChange('Exit removed.', { condition }, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when removing exit.', error as Error)
      this.error(error as Error)
    }
  }
}
