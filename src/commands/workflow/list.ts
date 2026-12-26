 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { WorkflowDisplayService } from '../../services/workflow-display.service.js'

export class List extends AuthenticatedCommand<typeof List> {

  static args = {
  }
  static description = 'Returns up to --limit workflows (50 by default) from wf_workflow, ordered by name, each with its sys_id, ' +
    'table, whether it has a published version, who has it checked out, and whether it is active. --name ' +
    'matches part of the name, --table the table the workflow runs on, and --query adds an encoded query on ' +
    'wf_workflow.\n\n' +
    'The total number of matching workflows is not reported, and there is no --offset. A text list that reaches ' +
    '--limit says that more may match; --json is the array of workflows, so compare its length with --limit: as ' +
    'long as it is, more may match. Raise --limit, or narrow with --name, --table or --query.\n\n' +
    'These are the workflows of the legacy Workflow Editor, not Flow Designer flows: a flow is read with nex ' +
    'flow definition and run with nex flow run. The text output leaves out the description and the version ' +
    'sys_ids, which are in --json.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --name "Hardware"',
      description: 'List workflows whose name contains "Hardware"',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --table sc_req_item --json',
      description: 'List catalog item workflows as JSON',
    },
  ]
  static flags = {
    'limit': Flags.integer({ default: 50, description: 'Maximum number of workflows to list, 1 or more. Default 50', min: 1 }),
    'name': Flags.string({ char: 'n', description: 'Name contains this text' }),
    'query': Flags.string({ char: 'q', description: 'Additional encoded query on wf_workflow' }),
    'table': Flags.string({ char: 't', description: 'Workflow table (e.g. incident, sc_req_item)' }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'graphical workflow', 'checked out'],
    output: '[{sysId, name, table, description, publishedVersionSysId, checkedOutVersion{sysId, checkedOutBy, checkedOutByName, checkedOutOn, byCurrentUser}, active}]',
    seeAlso: ['workflow show', 'workflow outline', 'flow definition'],
    useFor: [
      'finding a legacy workflow by name or by the table it runs on',
      'which workflows are checked out, and by whom',
    ],
    useInstead: [
      {command: 'flow definition', for: 'Flow Designer flows, subflows and actions, which are not in this list'},
      {command: 'workflow show', for: 'the activities and transitions of one workflow'},
      {command: 'workflow outline', for: 'one workflow as a readable outline'},
    ],
  }
static summary = 'List legacy Workflow Editor workflows with their published and checked-out state.'

  async run(): Promise<void> {
    const { flags } = await this.parse(List)
    const json = flags.json ?? false
    try {
      const workflows = await new WorkflowManager(this.instance).findWorkflows({
        limit: flags.limit, name: flags.name, query: flags.query, table: flags.table,
      })
      for (const line of new WorkflowDisplayService().formatWorkflowList(workflows, json, {limit: flags.limit})) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when listing workflows.', error as Error)
      this.error(error as Error)
    }
  }
}
