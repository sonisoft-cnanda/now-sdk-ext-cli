 
import { Args, Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { resolveDraftVersion } from '../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../services/workflow-display.service.js'

export class Discard extends AuthenticatedCommand<typeof Discard> {

  static args = {
    workflow: Args.string({ description: 'Workflow name or sys_id (omit when using --version)', required: false }),
  }
  static description = 'Deletes the draft version of a legacy Workflow Editor workflow that is checked out to you.\n\n' +
    'Every change made to the draft since the checkout is lost, and there is no confirmation. The published ' +
    'version is not touched, and the workflow can be checked out again. A draft that is the only version of its ' +
    'workflow (a workflow from nex workflow new that was never published) is refused, because discarding it would ' +
    'delete the workflow. A version that is published, or checked out by someone else, is refused too.\n\n' +
    'Give the workflow name or sys_id, or the draft version sys_id with --version.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> "Laptop Request"',
      description: 'Throw away your draft',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --version 0123456789abcdef0123456789abcdef --json',
      description: 'Discard a draft by its version sys_id',
    },
  ]
static flags = {
    'version': Flags.string({ char: 'v', description: 'sys_id of your draft version, in place of the workflow argument' }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'undo checkout', 'cancel checkout', 'delete draft', 'revert changes'],
    output: '{message, version, success}',
    seeAlso: ['workflow checkout', 'workflow publish', 'workflow list'],
    useFor: [
      'throwing away the edits made to a checked-out legacy workflow',
      'giving up your checkout without publishing',
    ],
    useInstead: [
      {command: 'workflow publish', for: 'keeping the edits: it makes the draft the published version'},
      {command: 'workflow activity remove', for: 'undoing one change on the draft and keeping the rest'},
      {command: 'workflow checkout', for: 'taking over a checkout another user holds (--force); this discards only your own draft'},
    ],
  }
  static summary = 'Discard your checked-out draft of a legacy workflow; the published version stays.'

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Discard)
    const json = flags.json ?? false
    try {
      const wm = new WorkflowManager(this.instance)
      const version = await resolveDraftVersion(wm, args.workflow, flags.version)
      await wm.discardCheckout(version)
      for (const line of new WorkflowDisplayService().formatChange('Draft discarded.', { version }, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when discarding draft.', error as Error)
      this.error(error as Error)
    }
  }
}
