 
import { Args, Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { requireReadableRef, resolveReadableVersion } from '../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../services/workflow-display.service.js'

export class Show extends AuthenticatedCommand<typeof Show> {

  static args = {
    workflow: Args.string({ description: 'Workflow name or sys_id (omit when using --version)', required: false }),
  }
  static description = 'Returns one version of a legacy Workflow Editor workflow as its records, each with its sys_id.\n\n' +
    'It shows the table, the state of the version (published, draft or superseded) and its trigger condition, ' +
    'then every activity with its type, position, exits and non-empty variable values, and every transition as ' +
    'from -[exit]-> to. Activities are listed in the order they were created, not the order they run. Your ' +
    'checked-out draft is shown when you have one, otherwise the published version; --version shows any version ' +
    'by its sys_id. --no-vars leaves the variable values out. The text output cuts each value at 100 characters; ' +
    '--json has them whole, with the stages and the condition of each exit.\n\n' +
    'The activity names, exit names and transition sys_ids shown here are what the nex workflow activity, ' +
    'condition and transition commands take. For the logic in the order it runs, use nex workflow outline. A Flow ' +
    'Designer flow is read with nex flow definition.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> "Hardware Request"',
      description: 'Show a workflow',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --version 0123456789abcdef0123456789abcdef --no-vars',
      description: 'Show a specific version without variable values',
    },
    {
      command: '<%= config.bin %> <%= command.id %> "Hardware Request" --json',
      description: 'Show a workflow as JSON, with complete variable values',
    },
  ]
static flags = {
    'vars': Flags.boolean({ allowNo: true, default: true, description: 'Include activity variable values; --no-vars leaves them out' }),
    'version': Flags.string({ char: 'v', description: 'sys_id of the workflow version to show, in place of the workflow argument' }),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'wf_activity', 'wf_transition', 'activities', 'exits', 'workflow version'],
    output: '{workflowSysId, versionSysId, name, table, description, condition, conditionType, published, active, checkedOut, checkedOutBy, start, fullSequences[], status{}, activities[{sysId, name, definitionName, x, y, stage, input, variables{}, conditions[]}], transitions[{sysId, from, to, condition}], stages[]}',
    seeAlso: ['workflow outline', 'workflow list', 'workflow export', 'workflow validate'],
    useFor: [
      'the activities, exits and transitions of one legacy workflow, with their sys_ids',
      'the variable values an activity is set to',
      'checking a draft after an edit',
    ],
    useInstead: [
      {command: 'workflow outline', for: 'understanding the logic: it nests the steps in the order they run'},
      {command: 'workflow list', for: 'finding the workflow, or seeing who has it checked out'},
      {command: 'workflow export', for: 'a complete JSON definition with labels, activity types and what uses the workflow'},
      {command: 'flow definition', for: 'a Flow Designer flow, subflow or action; this reads Workflow Editor workflows only'},
    ],
  }
  static summary = 'Show one legacy workflow version: activities, exits, variable values and transitions.'

  protected checkInput(): void {
    requireReadableRef(this.args.workflow, this.flags.version)
  }

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Show)
    const json = flags.json ?? false
    try {
      const wm = new WorkflowManager(this.instance)
      const version = await resolveReadableVersion(wm, args.workflow, flags.version)
      const definition = await wm.getWorkflowDefinition(version, { includeVariables: flags.vars })
      for (const line of new WorkflowDisplayService().formatDefinition(definition, json, flags.vars)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when showing workflow.', error as Error)
      this.error(error as Error)
    }
  }
}
