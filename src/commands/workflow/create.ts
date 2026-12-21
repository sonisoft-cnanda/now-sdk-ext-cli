 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'
import { readFileSync } from 'node:fs'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { WorkflowDisplayService } from '../../services/workflow-display.service.js'

export class Create extends AuthenticatedCommand<typeof Create> {

  static args = {
  }
  static description = 'Inserts a legacy workflow (wf_workflow), one version, its activities and its transitions from one JSON file.\n\n' +
    'The spec is {name, table, activities[]} with optional description, condition, active, template, access, ' +
    'transitions[], publish and startActivity. An activity is {name} with optional id, activityType (the sys_id ' +
    'of an activity type, which nex workflow definitions lists), script, vars, variables, x, y, width and height. ' +
    'A transition is {from, to} with optional conditionSysId and order. from, to and startActivity name an ' +
    'activity by its id, by its position in activities[] as a string ("0", "1"), or by its name when only one ' +
    'activity has that name. With "publish": true, ' +
    'startActivity is required and the version is published without validation.\n\n' +
    'The records are inserted one after another through the Table API; an activity with "variables" goes through ' +
    'the activity form instead and needs activityType. Nothing is rolled back: a step that fails leaves the ' +
    'records created before it. For a workflow built the way the Workflow Editor builds one (Begin and End, ' +
    'checked out to you), use nex workflow new and then nex workflow activity add. These are Workflow Editor ' +
    'workflows, not Flow Designer flows.\n\n' +
    'The text output prints a progress line for each step, then each activity once with its position and its id. ' +
    '--json returns the sys_ids created; activitySysIds has an entry for each activity\'s position and another ' +
    'for its id when it has one.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --spec ./workflow.json',
      description: 'Create a workflow from a JSON spec file',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --spec ./workflow.json --json',
      description: 'Create a workflow and read the created sys_ids as JSON',
    },
  ]
static flags = {
    'spec': Flags.string({
      char: 's',
      description: 'Path to the JSON spec file: {name, table, activities[], transitions[], publish, startActivity}',
      required: true,
    }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'workflow spec', 'json', 'wf_activity', 'wf_transition'],
    output: '{workflowSysId, versionSysId, activitySysIds{}, transitionSysIds[], published, startActivity}',
    seeAlso: ['workflow new', 'workflow activity add', 'workflow definitions', 'workflow publish'],
    useFor: [
      'creating a whole legacy workflow from one JSON file',
      'creating a workflow whose activities and transitions are already written down',
    ],
    useInstead: [
      {command: 'workflow new', for: 'a new workflow built step by step as the Workflow Editor does: Begin and End, checked out to you'},
      {command: 'workflow activity add', for: 'adding an activity to a workflow that exists; this always creates a new workflow'},
      {command: 'workflow export', for: 'saving an existing workflow as JSON; that export is not a spec this command accepts'},
      {command: 'flow copy', for: 'a new Flow Designer flow made from an existing one; this creates Workflow Editor records, not a flow'},
      {command: 'flow create', for: 'a new Flow Designer flow from a manifest; this creates Workflow Editor records, not a flow'},
    ],
  }
  static summary = 'Create a legacy workflow with its activities and transitions from a JSON spec file.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Create)
    const displayService = new WorkflowDisplayService()

    try {
      const workflowMgr = new WorkflowManager(this.instance)
      const specPath = flags.spec as string

      this.log(`Reading workflow specification from ${specPath}...`)
      const specContent = readFileSync(specPath, 'utf-8')
      const spec = JSON.parse(specContent)

      this.log('Creating workflow...')
      const result = await workflowMgr.createCompleteWorkflow(spec, (progress: string) => {
        this.log(progress)
      })

      const lines = displayService.formatWorkflowResult(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when creating workflow.", error as Error)
      this.error(error as Error)
    }
  }
}
