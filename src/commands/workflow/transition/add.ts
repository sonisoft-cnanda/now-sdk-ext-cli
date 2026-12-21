 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../../common/authenticated-command.js'
import { type CommandGuide } from '../../../common/command-guide.js'
import { requireDraftRef, resolveActivity, resolveDraftVersion } from '../../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../../services/workflow-display.service.js'

export class TransitionAdd extends AuthenticatedCommand<typeof TransitionAdd> {

  static args = {
  }
  static description = 'Draws one line from an exit of one activity to another activity on your checked-out draft.\n\n' +
    '--from and --to name the two activities, by name or sys_id. --exit names the exit of --from that the line ' +
    'leaves by; it can be left out only when --from has a single exit. A line that already joins that exit to ' +
    'that activity is refused. The exit itself is created with nex workflow condition add.\n\n' +
    'Name the draft with --workflow (the workflow name or sys_id) or --version (the draft version sys_id); it ' +
    'must be checked out to you (nex workflow checkout). Nothing is live until nex workflow publish. This edits a ' +
    'legacy Workflow Editor workflow, not a Flow Designer flow.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --from "Manager approval" --exit Rejected --to End',
      description: 'Send the Rejected exit to End',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --from Begin --to "Manager approval" --json',
      description: 'Connect an activity that has one exit, and read the transition sys_id as JSON',
    },
  ]
static flags = {
    'exit': Flags.string({ description: 'Exit of --from to leave by (required when it has several)' }),
    'from': Flags.string({ description: 'Source activity (name or sys_id)', required: true }),
    'to': Flags.string({ description: 'Target activity (name or sys_id)', required: true }),
    'version': Flags.string({ char: 'v', description: 'sys_id of your draft version, in place of --workflow' }),
    'workflow': Flags.string({ char: 'w', description: 'Workflow name or sys_id (uses your checked-out draft)' }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'wf_transition', 'connect activities', 'line', 'arrow', 'edge', 'wire'],
    output: '{message, transition, success}',
    seeAlso: ['workflow transition remove', 'workflow condition add', 'workflow activity add', 'workflow show'],
    useFor: [
      'connecting an exit of one activity to another activity',
      'sending a branch such as Rejected to End or to another step',
    ],
    useInstead: [
      {command: 'workflow activity add', for: 'a new activity: --from, --to and --insert-after wire it as it is added'},
      {command: 'workflow condition add', for: 'creating the exit first, when the activity does not have it yet'},
      {command: 'workflow transition remove', for: 'removing a line'},
    ],
  }
  static summary = 'Add a transition between two activities on your checked-out legacy workflow draft.'

  protected checkInput(): void {
    requireDraftRef(this.flags.workflow, this.flags.version)
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(TransitionAdd)
    const json = flags.json ?? false
    try {
      const wm = new WorkflowManager(this.instance)
      const version = await resolveDraftVersion(wm, flags.workflow, flags.version)
      const transition = await wm.addTransition({
        condition: flags.exit,
        from: await resolveActivity(wm, version, flags.from),
        to: await resolveActivity(wm, version, flags.to),
      })
      for (const line of new WorkflowDisplayService().formatChange('Transition added.', { transition }, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when adding transition.', error as Error)
      this.error(error as Error)
    }
  }
}
