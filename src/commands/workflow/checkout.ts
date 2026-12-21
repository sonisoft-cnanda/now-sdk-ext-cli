 
import { Args, Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { WorkflowDisplayService } from '../../services/workflow-display.service.js'

export class Checkout extends AuthenticatedCommand<typeof Checkout> {

  static args = {
    workflow: Args.string({ description: 'Workflow name, wf_workflow sys_id, or the sys_id of one of its versions', required: true }),
  }
  static description = 'Creates a draft version of a legacy Workflow Editor workflow, checked out to you, and returns its sys_id.\n\n' +
    'The draft is a full copy of the published version, as in the Workflow Editor. If you already have a draft it ' +
    'is returned as it is ("alreadyCheckedOut": true). A workflow checked out by someone else is refused unless ' +
    '--force, which takes the checkout over. A workflow with no published version and no draft cannot be checked ' +
    'out. The argument is a workflow name, a wf_workflow sys_id or the sys_id of one of its versions; a name that ' +
    'several workflows have is refused with their sys_ids.\n\n' +
    'The nex workflow activity, condition and transition commands edit this draft, nex workflow publish makes it ' +
    'the published version, and nex workflow discard throws it away. These are Workflow Editor workflows ' +
    '(wf_workflow), not Flow Designer flows.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> "Laptop Request"',
      description: 'Check out a workflow',
    },
    {
      command: '<%= config.bin %> <%= command.id %> "Laptop Request" --force',
      description: 'Take over a checkout held by another user',
    },
    {
      command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --json',
      description: 'Check out by sys_id and read the draft version sys_id from the JSON',
    },
  ]
static flags = {
    'force': Flags.boolean({ default: false, description: 'Take over a checkout held by another user; without it such a workflow is refused' }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'draft', 'check out', 'edit workflow', 'take over checkout'],
    output: '{workflowSysId, versionSysId, alreadyCheckedOut}',
    seeAlso: ['workflow publish', 'workflow discard', 'workflow activity add', 'workflow show'],
    useFor: [
      'starting to edit an existing legacy workflow',
      'getting the sys_id of your draft version',
      'taking over a checkout that another user holds (--force)',
    ],
    useInstead: [
      {command: 'workflow new', for: 'a workflow that does not exist yet; it is created already checked out to you'},
      {command: 'workflow list', for: 'seeing which workflows are checked out, and by whom'},
      {command: 'flow definition', for: 'a Flow Designer flow; this works on Workflow Editor workflows (wf_workflow) only'},
    ],
  }
  static summary = 'Check out a legacy workflow for editing: create your draft copy of the published version.'

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Checkout)
    const json = flags.json ?? false
    try {
      const result = await new WorkflowManager(this.instance).checkout(args.workflow, { force: flags.force })
      for (const line of new WorkflowDisplayService().formatCheckout(result, args.workflow, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when checking out workflow.', error as Error)
      // Core's message is written for callers of the library: its "force" is this command's --force.
      if ((error as Error).message?.includes('Pass force to take over the checkout')) {
        this.error(error as Error, { suggestions: [`With nex, force is the --force flag: ${this.config.bin} workflow checkout ${JSON.stringify(args.workflow)} --force`] })
      }

      this.error(error as Error)
    }
  }
}
