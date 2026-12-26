 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../../common/authenticated-command.js'
import { type CommandGuide } from '../../../common/command-guide.js'
import { parseInput, parseVariables, requireDraftRef, resolveActivity, resolveDraftVersion } from '../../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../../services/workflow-display.service.js'

export class ActivityAdd extends AuthenticatedCommand<typeof ActivityAdd> {

  static args = {
  }
  static description = 'Creates one activity of --type on your checked-out draft of a legacy Workflow Editor workflow.\n\n' +
    'The activity is created through the Workflow Editor\'s activity form, so its variables are saved and its ' +
    'default exits are created as in the UI. Set variables with --var element=value (repeatable) or --vars-file ' +
    '(a JSON object; --var wins for the same element); nex workflow definitions <type> lists the variables a type ' +
    'accepts. An Activity Designer type takes --input, a JSON object, instead.\n\n' +
    'Wiring: --insert-after <activity> or --insert-on <transition sys_id> drops the activity onto an existing ' +
    'line, as the editor does: that line then ends at the new activity, and a new line runs from it to the old ' +
    'target. --from and --to add transitions into and out of the new activity. --exit names the exit of the new ' +
    'activity used for --to and for the inserted line (its first exit by default), --from-exit the exit of --from ' +
    '(required when it has several), and --after-exit the line to insert on when several leave the activity. With ' +
    'none of these the activity is added unconnected. When the wiring fails after the activity was created, the ' +
    'activity stays on the draft and the error says so.\n\n' +
    'Name the draft with --workflow (the workflow name or sys_id) or --version (the draft version sys_id); it ' +
    'must be checked out to you (nex workflow checkout). An activity is given by its name, which must be unique ' +
    'on the draft, or by its sys_id. Nothing is live until nex workflow publish. This edits a legacy Workflow ' +
    'Editor workflow, not a Flow Designer flow.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --type Timer --name "Wait 1 day" --insert-after Begin --var duration=86400',
      description: 'Insert a one-day timer right after Begin',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --type "Approval - User" --name "Manager approval" --from "Wait 1 day" --to End --exit Approved --vars-file approval.json',
      description: 'Add an approval wired from the timer, Approved → End',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --type "Run Script" --name "Check stock" --json',
      description: 'Add an unconnected activity and read its sys_id and exits as JSON',
    },
  ]
static flags = {
    'after-exit': Flags.string({ description: 'With --insert-after: which exit\'s line to insert on, when the activity has several' }),
    'exit': Flags.string({ description: 'The new activity\'s exit used for --to / the inserted line (defaults to its first exit)' }),
    'from': Flags.string({ description: 'Activity (name or sys_id) to add a transition from' }),
    'from-exit': Flags.string({ description: 'Exit of --from to leave by (required when it has several)' }),
    'input': Flags.string({ description: 'Activity Designer input mapping as a JSON object' }),
    'insert-after': Flags.string({ description: 'Insert onto the line leaving this activity (name or sys_id)', exclusive: ['insert-on'] }),
    'insert-on': Flags.string({ description: 'Insert onto this transition (sys_id)' }),
    'name': Flags.string({ char: 'n', description: 'Name of the new activity', required: true }),
    'stage': Flags.string({ description: 'Stage name, value or sys_id' }),
    'to': Flags.string({ description: 'Activity (name or sys_id) to add a transition to' }),
    'type': Flags.string({ char: 't', description: 'Activity type name or sys_id (e.g. Timer, "Run Script", "Approval - User")', required: true }),
    'var': Flags.string({ description: 'Variable value as element=value (repeatable); wins over --vars-file for the same element', multiple: true }),
    'vars-file': Flags.string({ description: 'JSON file with variable values keyed by element' }),
    'version': Flags.string({ char: 'v', description: 'sys_id of your draft version, in place of --workflow' }),
    'workflow': Flags.string({ char: 'w', description: 'Workflow name or sys_id (uses your checked-out draft)' }),
    'x': Flags.integer({ description: 'Canvas x position; when omitted the activity is placed from its wiring' }),
    'y': Flags.integer({ description: 'Canvas y position; when omitted the activity is placed from its wiring' }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'wf_activity', 'add step', 'insert activity', 'timer', 'approval', 'run script'],
    output: '{message, activity, exits[], transitions[], success}',
    seeAlso: ['workflow definitions', 'workflow checkout', 'workflow show', 'workflow transition add', 'workflow publish'],
    useFor: [
      'adding a step (a timer, an approval, a script, a task) to a legacy workflow',
      'inserting an activity onto the line between two activities',
      'adding an activity and connecting it in one command',
    ],
    useInstead: [
      {command: 'workflow definitions', for: 'finding the activity type and the variables it takes, before adding'},
      {command: 'workflow activity update', for: 'changing an activity that is already on the draft'},
      {command: 'workflow transition add', for: 'connecting two activities that both exist'},
      {command: 'workflow checkout', for: 'getting the draft: this refuses a workflow that is not checked out to you'},
    ],
  }
  static summary = 'Add an activity to your checked-out draft of a legacy workflow and wire it in.'
private variables?: ReturnType<typeof parseVariables>

  protected checkInput(): void {
    const { flags } = this
    requireDraftRef(flags.workflow, flags.version)
    // Kept: a --vars-file that is a pipe can be read only once, and a file must not change between check and write.
    this.variables = parseVariables(flags.var, flags['vars-file'])
    parseInput(flags.input)
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(ActivityAdd)
    const json = flags.json ?? false
    try {
      const wm = new WorkflowManager(this.instance)
      const version = await resolveDraftVersion(wm, flags.workflow, flags.version)
      const activity = async (ref?: string): Promise<string | undefined> => {
        if (ref) return resolveActivity(wm, version, ref)
      }

      let insertOn = flags['insert-on']
      if (flags['insert-after']) insertOn = await this.lineLeaving(wm, version, flags['insert-after'], flags['after-exit'])

      const from = await activity(flags.from)
      const result = await wm.addActivity(version, {
        connectFrom: from ? { activity: from, condition: flags['from-exit'] } : undefined,
        connectTo: await activity(flags.to),
        definition: flags.type,
        exitCondition: flags.exit,
        input: parseInput(flags.input),
        insertOn,
        name: flags.name,
        stage: flags.stage,
        variables: this.variables as Parameters<WorkflowManager['addActivity']>[1]['variables'],
        x: flags.x,
        y: flags.y,
      })
      const lines = new WorkflowDisplayService().formatChange(`Activity '${result.name}' added.`, {
        activity: result.activitySysId,
        exits: result.conditions.map(c => c.name),
        transitions: result.transitionSysIds.length > 0 ? result.transitionSysIds : undefined,
      }, json)
      for (const line of lines) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when adding activity.', error as Error)
      this.error(error as Error)
    }
  }

  private async lineLeaving(wm: WorkflowManager, version: string, ref: string, exit?: string): Promise<string> {
    const source = await resolveActivity(wm, version, ref)
    const definition = await wm.getWorkflowDefinition(version, { includeStatus: false, includeVariables: false })
    const conditions = definition.activities.find(a => a.sysId === source)?.conditions ?? []
    const lines = definition.transitions.filter(t => t.from === source
      && (!exit || conditions.find(c => c.sysId === t.condition)?.name.toLowerCase() === exit.toLowerCase()))
    if (lines.length === 1) return lines[0].sysId
    if (lines.length === 0) throw new Error(`No line leaves '${ref}'${exit ? ` by exit '${exit}'` : ''}.`)
    throw new Error(`${lines.length} lines leave '${ref}'; choose one with --after-exit or use --insert-on <transition sys_id>.`)
  }
}
