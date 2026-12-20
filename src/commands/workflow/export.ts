 
import { Args, Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'
import { writeFileSync } from 'node:fs'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'

export class Export extends AuthenticatedCommand<typeof Export> {

  static args = {
    workflow: Args.string({ description: 'Workflow name or sys_id, or a version sys_id', required: true }),
  }
  static description = 'Writes one version of a legacy Workflow Editor workflow as one JSON document. Nothing changes on the ' +
    'instance.\n\n' +
    'The document holds the workflow and version properties (trigger condition, stages, inputs), every activity ' +
    'with its type, labelled variable values (defaults marked) and exits, the transitions, the activity types ' +
    'used (described from the instance, including whether they pause the workflow), display names for referenced ' +
    'records, the subflows it calls, and the catalog items and workflows that use it.\n\n' +
    'Your checked-out draft is exported when you have one, otherwise the published version; --version chooses, ' +
    'and a version sys_id given as the argument is exported as it is. The JSON goes to stdout, or to the file ' +
    'named by --output, in which case one summary line is printed (with --json: {workflow, versionSysId, ' +
    'activities, transitions, file}). Read the file with nex workflow outline --file, and plan its move to Flow ' +
    'Designer with nex workflow convert --file. It is not an update set or a record XML file, and no nex command ' +
    'loads it into an instance.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> "Laptop Request" > laptop-request.json',
      description: 'Export a workflow to a file through stdout',
    },
    {
      command: '<%= config.bin %> <%= command.id %> "Laptop Request" --version published --output laptop.json',
      description: 'Export the published version to a file',
    },
    {
      command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --output version.json --json',
      description: 'Export one version by its sys_id and print a JSON summary',
    },
  ]
static flags = {
    'output': Flags.string({ char: 'o', description: 'Write the JSON to this file instead of stdout' }),
    'version': Flags.option({
      default: 'current',
      description: 'Version to export. current: your draft if you have one, else published',
      options: ['current', 'published', 'draft'] as const,
    })(),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'workflow definition', 'json', 'download workflow', 'used by', 'catalog item workflow'],
    output: '{format, exportedAt, workflow{}, version{}, inputs[], stages[], activityTypes{}, activities[], transitions[], references{}, usedBy{catalogItems[], parentWorkflows[]}}; with --output: {workflow, versionSysId, activities, transitions, file}',
    seeAlso: ['workflow outline', 'workflow convert', 'workflow show'],
    useFor: [
      'saving a legacy workflow definition as a JSON file',
      'a file for nex workflow outline --file or nex workflow convert --file to read offline',
      'which catalog items and workflows use a workflow (usedBy)',
    ],
    useInstead: [
      {command: 'workflow show', for: 'a quick look at the activities and transitions, with less read from the instance'},
      {command: 'workflow outline', for: 'understanding the logic: it nests the steps in the order they run'},
      {command: 'xml export', for: 'a record as an XML file that nex xml import can load into an instance; this JSON cannot be imported'},
      {command: 'flow definition', for: 'a Flow Designer flow, subflow or action; this exports Workflow Editor workflows only'},
    ],
  }
  static summary = 'Export one version of a legacy workflow as a complete JSON definition.'

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Export)
    try {
      const exported = await new WorkflowManager(this.instance).exportWorkflow(args.workflow, { version: flags.version })
      const json = JSON.stringify(exported, null, 2)
      if (flags.output) {
        writeFileSync(flags.output, json + '\n', 'utf8')
        const summary = {
          activities: exported.activities.length, file: flags.output, transitions: exported.transitions.length,
          versionSysId: exported.version.sysId, workflow: exported.workflow.name,
        }
        if (flags.json) {
          console.log(JSON.stringify(summary, null, 2))
          return
        }

        this.log(`Exported '${summary.workflow}' version ${summary.versionSysId} `
          + `(${summary.activities} activities, ${summary.transitions} transitions) to ${flags.output}`)
        return
      }

      console.log(json)
    } catch (error) {
      this._logger.error('Error occurred when exporting workflow.', error as Error)
      this.error(error as Error)
    }
  }
}
