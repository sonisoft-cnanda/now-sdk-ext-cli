import { Args, Flags } from '@oclif/core'
import {
  analyzeWorkflow, renderWorkflowAnalysis, renderWorkflowMermaid, renderWorkflowNodes, renderWorkflowOutline, WorkflowManager,
} from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { loadWorkflowExport, requireExportSource } from '../../common/workflow-args.js'

export class Outline extends AuthenticatedCommand<typeof Outline> {

  static args = {
    workflow: Args.string({ description: 'Workflow name or sys_id, or a version sys_id (or use --file)', required: false }),
  }
  static description = 'Prints a legacy Workflow Editor workflow nested the way it runs. Nothing changes on the instance.\n\n' +
    'The outline has numbered steps in reading order, decisions with a block per exit (short exits as guard ' +
    'clauses), parallel lines closed at their Join, loops (↻), waits ([WAIT]), steps shared by several paths, ' +
    'dead exits and unreachable activities. Settings show only what differs from the defaults unless ' +
    '--all-values, and scripts stop after 25 lines unless --full-scripts.\n\n' +
    '--nodes lists every activity with its exits and where it is reached from, --mermaid prints a Mermaid ' +
    'flowchart, and --analysis lists paths, decisions, parallel splits, loops, dead exits, scratchpad and ' +
    'catalog-variable use, scripts and subflows; choose at most one of the three. --flow-hints, --all-values and ' +
    '--full-scripts apply to the outline and to --nodes only.\n\n' +
    'Give a workflow name or sys_id (or a version sys_id) to read it from the instance, or --file with a nex ' +
    'workflow export document to work offline with no credential; not both. --json returns {text}, except with ' +
    '--analysis, where it returns the analysis as an object.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> "Laptop Request"',
      description: 'Outline a workflow',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --file laptop.json --analysis',
      description: 'Analyse a saved export (no instance needed)',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --file laptop.json --flow-hints',
      description: 'Annotate steps with likely Flow Designer constructs',
    },
    {
      command: '<%= config.bin %> <%= command.id %> "Laptop Request" --version published --mermaid',
      description: 'Print the published version as a Mermaid flowchart',
    },
  ]
static flags = {
    'all-values': Flags.boolean({ description: 'Include settings left at their defaults' }),
    'analysis': Flags.boolean({ description: 'Structural analysis instead of the outline', exclusive: ['nodes', 'mermaid'] }),
    'file': Flags.string({ char: 'f', description: 'Read a `nex workflow export` JSON file instead of the instance' }),
    'flow-hints': Flags.boolean({ description: 'Annotate steps with the likely Flow Designer construct' }),
    'full-scripts': Flags.boolean({ description: 'Print scripts in full (default: the first 25 lines)' }),
    'mermaid': Flags.boolean({ description: 'A Mermaid flowchart instead of the outline', exclusive: ['analysis', 'nodes'] }),
    'nodes': Flags.boolean({ description: 'Every activity with its exits and where it is reached from', exclusive: ['analysis', 'mermaid'] }),
    'version': Flags.option({
      default: 'current',
      description: 'Version to read from the instance. current: your draft if you have one, else published. Not used with --file',
      options: ['current', 'published', 'draft'] as const,
    })(),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'explain workflow', 'mermaid', 'diagram', 'paths', 'loops', 'dead exits'],
    output: '{text}; with --analysis: {activityCount, transitionCount, activitiesByType{}, pathCount, waits[], decisions[], parallelSplits[], loops[], deadExits[], unreachable[], scripts[], subflows[], ...}',
    seeAlso: ['workflow show', 'workflow export', 'workflow convert', 'workflow validate'],
    useFor: [
      'understanding what a legacy workflow does, step by step',
      'finding loops, dead exits and unreachable activities in a workflow',
      'a Mermaid diagram of a workflow',
    ],
    useInstead: [
      {command: 'workflow show', for: 'the activities, exits and transitions as records with their sys_ids, which the editing commands take'},
      {command: 'workflow export', for: 'the complete definition as JSON'},
      {command: 'workflow convert', for: 'a plan for rebuilding the workflow in Flow Designer'},
      {command: 'flow definition', for: 'a Flow Designer flow; this reads Workflow Editor workflows only'},
    ],
  }
  static summary = 'Show a legacy workflow as a nested outline, a node list, an analysis or a Mermaid graph.'

  protected checkInput(): void {
    const { flags } = this
    requireExportSource(this.args.workflow, flags.file)
    if ((flags.analysis || flags.mermaid) && (flags['flow-hints'] || flags['all-values'] || flags['full-scripts'])) {
      throw usageError('--flow-hints, --all-values and --full-scripts apply to the outline and --nodes.', ['Leave them out with --analysis and --mermaid.'])
    }
  }

  protected needsInstance(): boolean {
    return !this.flags.file && Boolean(this.args.workflow)
  }

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Outline)
    try {
      const data = await loadWorkflowExport(() => new WorkflowManager(this.instance), args.workflow, flags.file, flags.version)
      if (flags.json && flags.analysis) {
        console.log(JSON.stringify(analyzeWorkflow(data), null, 2))
        return
      }

      const options = { allValues: flags['all-values'], flowHints: flags['flow-hints'], fullScripts: flags['full-scripts'] }
      const text = flags.analysis ? renderWorkflowAnalysis(data)
        : flags.nodes ? renderWorkflowNodes(data, options)
          : flags.mermaid ? renderWorkflowMermaid(data)
            : renderWorkflowOutline(data, options)
      if (flags.json) console.log(JSON.stringify({ text }, null, 2))
      else this.log(text)
    } catch (error) {
      this._logger.error('Error occurred when outlining workflow.', error as Error)
      this.error(error as Error)
    }
  }
}
