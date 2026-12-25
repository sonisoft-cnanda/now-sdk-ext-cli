 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { WorkflowDisplayService } from '../../services/workflow-display.service.js'

export class New extends AuthenticatedCommand<typeof New> {

  static args = {
  }
  static description = 'Creates a legacy Workflow Editor workflow on --table, the way the editor\'s New Workflow does.\n\n' +
    'The new workflow has one version, checked out to you and not published, holding a Begin and an End activity ' +
    'joined by a transition. A name that another workflow already has is refused. --condition and ' +
    '--condition-type set the version\'s trigger condition (an encoded query) and its condition type. Add ' +
    'activities with nex workflow activity add, then make the workflow live with nex workflow publish. This is ' +
    'not a Flow Designer flow.\n\n' +
    '--json returns the sys_ids of the workflow, its draft version, Begin, End, Begin\'s exit and the transition.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --name "Laptop Request" --table sc_req_item',
      description: 'Create a catalog item workflow',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --name "P1 Escalation" --table incident --condition "priority=1" --description "Escalates priority 1 incidents"',
      description: 'Create a workflow with a trigger condition',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --name "Laptop Request" --table sc_req_item --json',
      description: 'Create a workflow and read the Begin and End sys_ids as JSON',
    },
  ]
static flags = {
    'condition': Flags.string({ description: 'Trigger condition (encoded query)' }),
    'condition-type': Flags.string({ description: 'Trigger condition type (e.g. run_match)' }),
    'description': Flags.string({ char: 'd', description: 'Workflow description' }),
    'name': Flags.string({ char: 'n', description: 'Workflow name; refused when a workflow of that name exists', required: true }),
    'table': Flags.string({ char: 't', description: 'Table the workflow runs on', required: true }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'new workflow', 'create workflow', 'begin', 'end', 'draft'],
    output: '{workflowSysId, versionSysId, beginActivitySysId, endActivitySysId, beginConditionSysId, transitionSysId}',
    seeAlso: ['workflow activity add', 'workflow publish', 'workflow create', 'workflow definitions'],
    useFor: [
      'starting a new legacy workflow on a table',
      'getting a checked-out draft with Begin and End to add activities to',
    ],
    useInstead: [
      {command: 'workflow checkout', for: 'editing a workflow that already exists'},
      {command: 'workflow create', for: 'creating a workflow with all its activities and transitions from one JSON file'},
      {command: 'flow copy', for: 'a new Flow Designer flow made from an existing one; this creates a Workflow Editor workflow, not a flow'},
      {command: 'flow create', for: 'a new Flow Designer flow from a manifest; this creates a Workflow Editor workflow, not a flow'},
    ],
  }
  static summary = 'Create an empty legacy workflow (Begin joined to End) that is checked out to you.'

  async run(): Promise<void> {
    const { flags } = await this.parse(New)
    const json = flags.json ?? false
    try {
      const result = await new WorkflowManager(this.instance).newWorkflow({
        condition: flags.condition,
        conditionType: flags['condition-type'],
        description: flags.description,
        name: flags.name,
        table: flags.table,
      })
      for (const line of new WorkflowDisplayService().formatNewWorkflow(result, flags.name, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when creating workflow.', error as Error)
      this.error(error as Error)
    }
  }
}
