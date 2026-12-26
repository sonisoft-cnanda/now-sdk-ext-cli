 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { type DraftNames, requireDraftRef, resolveDraftVersion } from '../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../services/workflow-display.service.js'

/** This command's own names for the two ways to name the draft. */
const NAMES: DraftNames = { version: '--version-id <draft version sys_id>', workflow: '--workflow <name or sys_id>' }

export class Publish extends AuthenticatedCommand<typeof Publish> {

  static args = {
  }
  static description = 'Makes your checked-out draft the published version of a legacy Workflow Editor workflow.\n\n' +
    'As in the Workflow Editor, the draft is validated first: critical findings always stop the publish, and ' +
    'warnings stop it unless --allow-warnings is given. On success the previously published version is retired, ' +
    'and the instance records the whole workflow in your current update set, which nex update-set current shows. ' +
    'Name the draft with --workflow (its name or sys_id) or with --version-id; one of the two is required. A ' +
    'version that is already published, or checked out by someone else, is refused.\n\n' +
    'With --start-activity, which needs --version-id, the start activity of the version is set and the version is ' +
    'published without validation; it need not be checked out to you. That is the older form of this command, ' +
    'which nex workflow create uses for "publish": true. This publishes a Workflow Editor workflow, not a Flow ' +
    'Designer flow.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request"',
      description: 'Validate and publish your draft',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --allow-warnings',
      description: 'Publish even if validation reports warnings',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --version-id 0123456789abcdef0123456789abcdef --start-activity fedcba9876543210fedcba9876543210',
      description: 'Set the start activity and publish a version without validation',
    },
  ]
static flags = {
    'allow-warnings': Flags.boolean({ default: false, description: 'Publish even when validation reports warnings' }),
    'start-activity': Flags.string({
      char: 's',
      dependsOn: ['version-id'],
      description: 'sys_id of the start activity: sets it and publishes --version-id without validation',
      required: false,
    }),
    'version-id': Flags.string({
      char: 'v',
      description: 'sys_id of the workflow version to publish: your draft, or with --start-activity any version',
      required: false,
    }),
    'workflow': Flags.string({
      char: 'w',
      description: 'Workflow name or sys_id; publishes your checked-out draft',
      exclusive: ['version-id'],
      required: false,
    }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'activate workflow', 'go live', 'check in', 'validation', 'update set'],
    output: '{versionSysId, warnings[{type, level, message, details}], fullSequences[], success}; with --start-activity: {message, success}',
    seeAlso: ['workflow validate', 'workflow checkout', 'workflow discard', 'update-set current'],
    useFor: [
      'making the edits on a checked-out legacy workflow live',
      'publishing a new workflow made with nex workflow new',
    ],
    useInstead: [
      {command: 'workflow validate', for: 'checking the draft without publishing it'},
      {command: 'workflow discard', for: 'dropping the draft and keeping the published version'},
      {command: 'update-set use', for: 'choosing the update set first: the publish is recorded in your current one'},
    ],
  }
  static summary = 'Publish your checked-out draft of a legacy workflow, after validating it.'

  protected checkInput(): void {
    requireDraftRef(this.flags.workflow, this.flags['version-id'], NAMES)
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Publish)
    const json = flags.json ?? false
    const displayService = new WorkflowDisplayService()

    try {
      const workflowMgr = new WorkflowManager(this.instance)

      if (flags['start-activity']) {
        const versionId = flags['version-id'] as string
        if (!json) this.log(`Publishing workflow version ${versionId}...`)
        await workflowMgr.publishWorkflow({
          startActivitySysId: flags['start-activity'],
          versionSysId: versionId,
        })
        for (const line of displayService.formatPublishResult(json)) {
          json ? console.log(line) : this.log(line)
        }

        return
      }

      const versionId = await resolveDraftVersion(workflowMgr, flags.workflow, flags['version-id'], NAMES)
      if (!json) this.log(`Publishing workflow version ${versionId}...`)
      const result = await workflowMgr.publish(versionId, { allowWarnings: flags['allow-warnings'] })
      for (const line of displayService.formatPublish(result, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when publishing workflow.", error as Error)
      this.error(error as Error)
    }
  }
}
