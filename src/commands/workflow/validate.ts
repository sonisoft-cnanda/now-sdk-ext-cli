 
import { Args, Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { requireReadableRef, resolveReadableVersion } from '../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../services/workflow-display.service.js'

export class Validate extends AuthenticatedCommand<typeof Validate> {

  static args = {
    workflow: Args.string({ description: 'Workflow name or sys_id (omit when using --version)', required: false }),
  }
  static description = 'Runs the Validate Workflow check of the Workflow Editor on one version, without publishing it.\n\n' +
    'It returns the summary line of the report and the findings, each with a type, a level (Info, Warn or ' +
    'Critical) and a message. "valid" is false when any finding is Warn or Critical: nex workflow publish stops ' +
    'on Critical, and on Warn unless --allow-warnings. The command exits 0 whatever it finds, so read "valid". ' +
    'The text output leaves out the Info findings, which --json includes.\n\n' +
    'Your checked-out draft is validated when you have one, otherwise the published version; --version validates ' +
    'any version by its sys_id. The workflow is not changed, and --read-only allows the command. It validates ' +
    'Workflow Editor workflows, not Flow Designer flows.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> "Hardware Request"',
      description: 'Validate your draft of a workflow, or its published version when you have none',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --version 0123456789abcdef0123456789abcdef --json',
      description: 'Validate one version by its sys_id and read the findings as JSON',
    },
  ]
static flags = {
    'version': Flags.string({ char: 'v', description: 'sys_id of the workflow version to validate, in place of the workflow argument' }),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'validate workflow', 'check workflow', 'lint', 'warnings', 'critical'],
    output: '{versionSysId, summary, valid, items[{type, level, message, details}]}',
    seeAlso: ['workflow publish', 'workflow outline', 'workflow show'],
    useFor: [
      'checking a draft before publishing it',
      'finding what stops a publish',
      'checking a published legacy workflow for problems',
    ],
    useInstead: [
      {command: 'workflow publish', for: 'publishing: it runs this validation first'},
      {command: 'workflow outline', for: 'dead exits, loops and unreachable activities, listed by --analysis'},
    ],
  }
  static summary = 'Run the Workflow Editor\'s validation on a legacy workflow version and list its findings.'

  protected checkInput(): void {
    requireReadableRef(this.args.workflow, this.flags.version)
  }

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Validate)
    const json = flags.json ?? false
    try {
      const wm = new WorkflowManager(this.instance)
      const report = await wm.validateWorkflow(await resolveReadableVersion(wm, args.workflow, flags.version))
      for (const line of new WorkflowDisplayService().formatValidation(report, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when validating workflow.', error as Error)
      this.error(error as Error)
    }
  }
}
