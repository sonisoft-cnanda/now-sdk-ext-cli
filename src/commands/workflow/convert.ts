import { Args, Flags } from '@oclif/core'
import { generateFluentFlow, planFlowConversion, renderFlowPlan, WorkflowManager } from '@sonisoft/now-sdk-ext-core'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { loadWorkflowExport, requireExportSource } from '../../common/workflow-args.js'

export class Convert extends AuthenticatedCommand<typeof Convert> {

  static args = {
    workflow: Args.string({ description: 'Workflow name or sys_id, or a version sys_id (or use --file)', required: false }),
  }
  static description = 'Maps each activity of a legacy workflow to its Flow Designer equivalent. Nothing changes on the instance.\n\n' +
    'The plan maps approvals to Ask For Approval with branches on its state, If/Switch to if/else, tasks, timers, ' +
    'waits and parallel lines, turns scratchpad values into flow variables, and lists what needs a person: ' +
    'scripts to port, loops, steps shared by several paths, catalog variables, subflows, spoke activities. It is ' +
    'printed as text; --json prints {files, plan} instead, and --plan saves the plan as a JSON file.\n\n' +
    '--fluent writes the skeleton into a now-sdk app folder, at src/fluent/flows/<name>.now.ts unless --directory ' +
    'names another folder inside the app; an existing file is refused without --force. The file builds as ' +
    'generated, with TODO(convert) comments and the legacy scripts where design work remains. No flow is created ' +
    'on the instance.\n\n' +
    'Give a workflow name or sys_id (or a version sys_id) to read it from the instance, or --file with a nex ' +
    'workflow export document to work offline with no credential; not both. --version chooses between your draft ' +
    'and the published version when the workflow is read from the instance by name.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> "Laptop Request"',
      description: 'Print the conversion plan',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --file laptop.json --plan laptop.plan.json --fluent ./my-app',
      description: 'From a saved export: save the plan and write the Fluent skeleton into a now-sdk app',
    },
    {
      command: '<%= config.bin %> <%= command.id %> "Laptop Request" --version published --json',
      description: 'Plan from the published version, as JSON with the generated file contents',
    },
  ]
static flags = {
    'directory': Flags.string({ default: 'src/fluent/flows', description: 'Folder inside the app for the flow file (with --fluent)' }),
    'file': Flags.string({ char: 'f', description: 'Read a `nex workflow export` JSON file instead of the instance' }),
    'fluent': Flags.string({ description: 'Write the Fluent skeleton into this now-sdk app folder' }),
    'force': Flags.boolean({ description: 'Overwrite an existing flow file (with --fluent)' }),
    'plan': Flags.string({ description: 'Save the plan as JSON to this file, as well as printing it' }),
    'version': Flags.option({
      default: 'current',
      description: 'Version to read from the instance. current: your draft if you have one, else published. Not used with --file',
      options: ['current', 'published', 'draft'] as const,
    })(),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'migrate workflow', 'workflow to flow', 'flow designer', 'fluent', 'now-sdk', 'conversion plan'],
    output: '{files[{path, content}], plan{format, source, kind, name, identifier, trigger, flowVariables[], steps[], openDecisions[], coverage{direct, partial, manual}}}',
    seeAlso: ['workflow export', 'workflow outline', 'workflow show', 'flow definition'],
    useFor: [
      'planning the migration of a legacy workflow to Flow Designer',
      'generating a Fluent (now-sdk) flow file to start the rewrite from',
      'listing what in a workflow cannot be converted without a person',
    ],
    useInstead: [
      {command: 'workflow outline', for: 'reading what the workflow does; --flow-hints marks likely Flow Designer constructs without a plan'},
      {command: 'workflow export', for: 'saving the workflow definition itself as JSON'},
      {command: 'flow copy', for: 'copying an existing Flow Designer flow; this starts from a legacy workflow and creates no flow'},
      {command: 'flow create', for: 'a new Flow Designer flow from a manifest; this starts from a legacy workflow and creates no flow'},
    ],
  }
  static summary = 'Plan the move of a legacy workflow to Flow Designer and write a Fluent flow skeleton.'

  protected checkInput(): void {
    const { flags } = this
    requireExportSource(this.args.workflow, flags.file)
    if (flags.plan && flags.file && resolve(flags.plan) === resolve(flags.file)) {
      throw usageError('--plan would overwrite the export given with --file.', ['Give --plan another file name.'])
    }
  }

  protected needsInstance(): boolean {
    return !this.flags.file && Boolean(this.args.workflow)
  }

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Convert)
    try {
      const data = await loadWorkflowExport(() => new WorkflowManager(this.instance), args.workflow, flags.file, flags.version)
      const plan = planFlowConversion(data)
      const files = generateFluentFlow(plan, { directory: flags.directory })
      const notes: string[] = []

      if (flags.fluent) {
        const targets = files.map(f => ({ ...f, target: resolve(join(flags.fluent as string, f.path)) }))
        const existing = targets.filter(t => existsSync(t.target))
        if (existing.length > 0 && !flags.force) {
          throw new Error(`${existing.map(t => t.target).join(', ')} already exists. Pass --force to overwrite it.`)
        }

        for (const t of targets) {
          mkdirSync(dirname(t.target), { recursive: true })
          writeFileSync(t.target, t.content, 'utf8')
          notes.push(`Wrote ${t.target} (${t.content.split('\n').length} lines). Build it with \`now-sdk build\` in the app.`)
        }
      }

      if (flags.plan) {
        writeFileSync(flags.plan, JSON.stringify(plan, null, 2) + '\n', 'utf8')
        notes.push(`Saved the plan to ${flags.plan}.`)
      }

      if (flags.json) {
        console.log(JSON.stringify({ files, plan }, null, 2))
        return
      }

      this.log(renderFlowPlan(plan))
      if (notes.length > 0) this.log(['', ...notes].join('\n'))
    } catch (error) {
      this._logger.error('Error occurred when converting workflow.', error as Error)
      this.error(error as Error)
    }
  }
}
