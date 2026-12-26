 
import { Args, Flags } from '@oclif/core'
import { WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { WorkflowDisplayService } from '../../services/workflow-display.service.js'

export class Definitions extends AuthenticatedCommand<typeof Definitions> {

  static args = {
    type: Args.string({ description: 'Activity type name (exact) or sys_id to describe; omit it to list the types', required: false }),
  }
  static description = 'Without an argument, lists the activity types of the legacy Workflow Editor: name, category and sys_id.\n\n' +
    'The list is ordered by name and holds at most 500 types. --name matches part of the name, --category the ' +
    'exact category, and --core-only leaves out Activity Designer and Orchestration activities. The three filter ' +
    'the list only: with a type they are refused.\n\n' +
    'With a type name or sys_id it describes that type as this instance defines it: its description, the exits a ' +
    'new activity starts with, and the variables it accepts (types, choices, defaults, hints) or, for an Activity ' +
    'Designer type, its inputs and outputs. The variable names are what nex workflow activity add --var takes. ' +
    'The name must match exactly; when a core type and Activity Designer types share a name, the core type is ' +
    'described.\n\n' +
    '--script adds the type\'s implementation, which shows how each variable is used and which results drive the ' +
    'exits. --usage instead samples activities of the type in published workflows on this instance and reports, ' +
    'for each variable, how often it is set and its most common values. Both need a type, and they cannot be ' +
    'combined. These are Workflow Editor activity types, not Flow Designer actions.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --category Approvals',
      description: 'List approval activity types',
    },
    {
      command: '<%= config.bin %> <%= command.id %> Timer',
      description: 'Describe the Timer activity type and its variables',
    },
    {
      command: '<%= config.bin %> <%= command.id %> "Approval - User" --usage',
      description: 'See how this instance\'s published workflows configure user approvals',
    },
    {
      command: '<%= config.bin %> <%= command.id %> If --script',
      description: 'Read the If activity\'s implementation',
    },
  ]
static flags = {
    'category': Flags.string({ char: 'c', description: 'When listing: exact category, such as Approvals, Timers or Utilities' }),
    'core-only': Flags.boolean({ default: false, description: 'When listing: leave out Activity Designer and Orchestration activities' }),
    'name': Flags.string({ char: 'n', description: 'When listing: name contains this text' }),
    'sample': Flags.integer({ default: 100, dependsOn: ['usage'], description: 'With --usage: how many activities to sample, from 1 to 500' }),
    'script': Flags.boolean({ default: false, description: 'With a type: include its implementation script' }),
    'usage': Flags.boolean({ default: false, description: 'With a type: show how published workflows on this instance configure it' }),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['wf_workflow', 'workflow editor', 'legacy workflow', 'activity type', 'activity definition', 'wf_element_definition', 'activity variables', 'timer', 'approval', 'run script'],
    output: 'list: [{sysId, name, category, sysClassName}]; one type: {sysId, name, category, sysClassName, description, attributes, variables[], defaultConditions[], inputs[], outputs[], script}; --usage: {definitionSysId, definitionName, publishedActivities, sampled, fields[{name, setCount, examples[]}]}',
    seeAlso: ['workflow activity add', 'workflow activity update', 'workflow show'],
    useFor: [
      'which activity types can be added to a legacy workflow',
      'the variables an activity type takes, before nex workflow activity add --var',
      'how this instance\'s published workflows configure an activity type',
    ],
    useInstead: [
      {command: 'workflow list', for: 'the workflows themselves; this lists activity types, not workflow definitions'},
      {command: 'workflow show', for: 'the activities of one workflow and the values they are set to'},
      {command: 'flow definition', for: 'a Flow Designer action; actions are not Workflow Editor activity types'},
    ],
  }
  static summary = 'List legacy workflow activity types, or describe one: its variables, exits and script.'

  /** The list and one type take different flags. The filters used to be dropped without a word when a type was named. */
  protected checkInput(): void {
    const { args, flags } = this
    const id = `${this.config.bin} workflow definitions`
    if (args.type) {
      const filters = [['--category', flags.category !== undefined], ['--name', flags.name !== undefined], ['--core-only', flags['core-only']]]
        .filter(([, given]) => given).map(([name]) => name as string)
      if (filters.length > 0) {
        const one = filters.length === 1
        throw usageError(`${filters.join(', ')} ${one ? 'filters' : 'filter'} the list of types; ${one ? 'it does' : 'they do'} not apply when one type ("${args.type}") is described.`, [
          `Describe the type: ${id} ${JSON.stringify(args.type)}`,
          `List types: ${id} ${filters.map(name => (name === '--core-only' ? name : `${name} <value>`)).join(' ')}`,
        ])
      }
    } else if (flags.script || flags.usage) {
      throw usageError('--script and --usage need an activity type.', [`${id} <type> ${flags.usage ? '--usage' : '--script'}`, `List the types: ${id}`])
    }

    if (flags.script && flags.usage) {
      throw usageError('--script and --usage are separate views; run them one at a time.', [`${id} ${JSON.stringify(args.type)} --script`, `${id} ${JSON.stringify(args.type)} --usage`])
    }
  }

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Definitions)
    const json = flags.json ?? false
    const display = new WorkflowDisplayService()
    try {
      const wm = new WorkflowManager(this.instance)
      let lines: string[]
      if (!args.type) {
        lines = display.formatActivityTypes(await wm.listActivityDefinitions({
          category: flags.category, includeDesigner: !flags['core-only'], name: flags.name,
        }), json)
      } else if (flags.usage) {
        lines = display.formatActivityUsage(await wm.getActivityUsage(args.type, { sampleSize: flags.sample }), json)
      } else {
        lines = display.formatActivityType(await wm.getActivityDefinition(args.type, { includeScript: flags.script }), json)
      }

      for (const line of lines) {
        json ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error('Error occurred when reading activity types.', error as Error)
      this.error(error as Error)
    }
  }
}
