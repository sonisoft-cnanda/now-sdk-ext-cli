 
import { Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../../common/authenticated-command.js'
import { type CommandGuide } from '../../../common/command-guide.js'
import { usageError } from '../../../common/exit-codes.js'
import { requireDraftRef, resolveActivity, resolveDraftVersion } from '../../../common/workflow-args.js'
import { WorkflowDisplayService } from '../../../services/workflow-display.service.js'

export class TransitionRemove extends AuthenticatedCommand<typeof TransitionRemove> {

  static args = {
  }
  static description = 'Deletes one line between two activities on your checked-out draft; both activities and the exit stay.\n\n' +
    'Name the line with --transition <sys_id>, which nex workflow show prints, or with --from and --to (activity ' +
    'names or sys_ids) together with --workflow or --version. When several lines join the two activities, --exit ' +
    'chooses the one that leaves by that exit. With --transition the draft is found from the transition, and ' +
    '--workflow and --version are not used. The target activity may be left unreachable. The draft must be ' +
    'checked out to you. This edits a legacy Workflow Editor workflow, not a Flow Designer flow.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --from "Manager approval" --to End',
      description: 'Remove the transition between two activities',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --transition 0123456789abcdef0123456789abcdef',
      description: 'Remove a transition by sys_id',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --workflow "Laptop Request" --from "Manager approval" --to End --exit Rejected --json',
      description: 'Remove the line that leaves by one exit, when several join the two activities',
    },
  ]
static flags = {
    'exit': Flags.string({ description: 'With --from/--to: the exit, when several lines join the two activities' }),
    'from': Flags.string({ description: 'Source activity (name or sys_id)', exclusive: ['transition'] }),
    'to': Flags.string({ description: 'Target activity (name or sys_id)', exclusive: ['transition'] }),
    'transition': Flags.string({ description: 'Transition sys_id, in place of --from and --to' }),
    'version': Flags.string({ char: 'v', description: 'sys_id of your draft version, in place of --workflow (with --from and --to)' }),
    'workflow': Flags.string({ char: 'w', description: 'Workflow name or sys_id (uses your checked-out draft)' }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'wf_transition', 'disconnect', 'delete line', 'arrow', 'edge'],
    output: '{message, transition, success}',
    seeAlso: ['workflow transition add', 'workflow show', 'workflow condition remove', 'workflow activity remove'],
    useFor: [
      'disconnecting two activities',
      'removing a line before drawing it to a different activity',
    ],
    useInstead: [
      {command: 'workflow condition remove', for: 'removing an exit together with every line that leaves by it'},
      {command: 'workflow activity remove', for: 'removing an activity with all its lines (--reconnect keeps the path joined)'},
      {command: 'workflow transition add', for: 'adding a line'},
    ],
  }
  static summary = 'Remove a transition from your checked-out legacy workflow draft, by sys_id or by its ends.'

  /** A transition is named by its sys_id, or by its two ends on a named draft. */
  protected checkInput(): void {
    const { flags } = this
    if (flags.transition) return
    if (!flags.from || !flags.to) {
      throw usageError('Name the transition: pass --transition <sys_id>, or both --from and --to.', [
        `${this.config.bin} workflow transition remove --workflow <workflow> --from <activity> --to <activity>`,
        `The transitions and their sys_ids: ${this.config.bin} workflow show <workflow>`,
      ])
    }

    requireDraftRef(flags.workflow, flags.version)
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(TransitionRemove)
    const json = flags.json ?? false
    try {
      const wm = new WorkflowManager(this.instance)
      const transition = flags.transition ?? await this.findTransition(wm, flags)
      await wm.removeTransition(transition)
      for (const line of new WorkflowDisplayService().formatChange('Transition removed.', { transition }, json)) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when removing transition.', error as Error)
      this.error(error as Error)
    }
  }

  private async findTransition(
    wm: WorkflowManager,
    flags: { exit?: string; from?: string; to?: string; version?: string; workflow?: string },
  ): Promise<string> {
    if (!flags.from || !flags.to) throw usageError('Name the transition: pass --transition <sys_id>, or both --from and --to.')
    const version = await resolveDraftVersion(wm, flags.workflow, flags.version)
    const from = await resolveActivity(wm, version, flags.from)
    const to = await resolveActivity(wm, version, flags.to)
    const definition = await wm.getWorkflowDefinition(version, { includeStatus: false, includeVariables: false })
    const exits = definition.activities.find(a => a.sysId === from)?.conditions ?? []
    const exitName = flags.exit?.toLowerCase()
    const matches = definition.transitions.filter(t => t.from === from && t.to === to
      && (!exitName || exits.find(c => c.sysId === t.condition)?.name.toLowerCase() === exitName))
    if (matches.length === 1) return matches[0].sysId
    throw new Error(matches.length === 0
      ? `No transition from '${flags.from}' to '${flags.to}'${flags.exit ? ` by exit '${flags.exit}'` : ''}.`
      : `${matches.length} transitions join '${flags.from}' and '${flags.to}'; choose one with --exit.`)
  }
}
