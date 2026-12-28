 
import { Flags } from '@oclif/core'
import { UpdateSetManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import {writeHints} from '../../common/hints.js'
import { UpdateSetDisplayService } from '../../services/update-set-display.service.js'

export class Inspect extends AuthenticatedCommand<typeof Inspect> {

  static args = {
  }
  static description = "Returns the set's name, state and description, the number of captured changes (sys_update_xml records), " +
    'and those changes grouped by type with the target name of each. At most 10000 captures are read.\n\n' +
    'It lists names, not sys_ids or payloads. For the sys_id of a capture, which nex update-set move-capture ' +
    'needs, read the captures with nex query --table sys_update_xml --query "update_set=<sys_id>". Review the description before completing.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --sys-id us-001',
      description: 'Inspect an update set by sys_id',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --sys-id us-001 --json',
      description: 'Inspect with JSON output',
    },
  ]
  static flags = {
    'sys-id': Flags.string({
      char: 's',
      description: 'sys_id of the update set to inspect',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['update set description', 'contents', 'captures', 'customer updates', 'sys_update_xml', 'components'],
    output: '{updateSet{sys_id, name, state, description}, totalRecords, components[{type, count, items[]}]}',
    seeAlso: ['update-set complete', 'update-set export', 'update-set move-capture'],
    useFor: [
      'what changes an update set contains',
      'counting the captures of a set before completing it',
      'checking that a change was captured in the expected set',
    ],
    useInstead: [
      {command: 'update-set', for: "finding the set's sys_id first"},
      {command: 'update-set export', for: 'the full XML payload of every capture'},
      {command: 'query', for: 'capture sys_ids and other sys_update_xml columns'},
    ],
  }
static summary = 'Show what an update set holds: its captured changes, grouped by type.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Inspect)
    const displayService = new UpdateSetDisplayService()

    try {
      const updateSetMgr = new UpdateSetManager(this.instance)

      this.log(`Inspecting update set: ${flags['sys-id']}`)
      const result: any = await updateSetMgr.inspectUpdateSet(flags['sys-id'])

      const lines = displayService.formatInspection(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }

      const {description, state} = result.updateSet
      if (state === 'in progress' && typeof description === 'string' && !description.trim()) {
        writeHints(['Description is blank. For a non-Default set, include --notes when completing on this instance after reviewing the captures. See nex update-set complete --help.'])
      }
    } catch (error) {
      this._logger.error("Error occurred when inspecting update set.", error as Error)
      this.error(error as Error)
    }
  }
}
