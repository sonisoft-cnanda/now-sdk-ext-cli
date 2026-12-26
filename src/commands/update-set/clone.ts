 
import { Flags } from '@oclif/core'
import { UpdateSetManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { UpdateSetDisplayService } from '../../services/update-set-display.service.js'

export class Clone extends AuthenticatedCommand<typeof Clone> {

  static args = {
  }
  static description = 'Creates a new In progress update set named --name, with the description of the source set, and copies ' +
    'the captured changes of the source (sys_update_xml records: name, type, target name, payload and ' +
    'category) into it, at most 10000. The source set is not changed. The result names both sets and says how ' +
    'many captures were copied out of how many found.\n\n' +
    'A capture that fails to copy is not reported on its own: compare recordsCloned with totalSourceRecords. ' +
    'Captures are copied one request at a time, so a large set takes a while. The new set is not made the ' +
    'working set.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --source us-001 --name "Cloned Set"',
      description: 'Clone an update set',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --source us-001 --name "Cloned Set" --json',
      description: 'Clone with JSON output',
    },
  ]
  static flags = {
    'name': Flags.string({
      char: 'n',
      description: 'Name for the cloned update set',
      required: true,
    }),
    'source': Flags.string({
      char: 's',
      description: 'sys_id of the update set to copy',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['duplicate update set', 'copy update set', 'backup'],
    output: '{sourceUpdateSetId, sourceUpdateSetName, newUpdateSetId, newUpdateSetName, recordsCloned, totalSourceRecords}',
    seeAlso: ['update-set move', 'update-set inspect', 'update-set use'],
    useFor: [
      'a copy of an update set to keep before changing the original',
      'starting a new set from the captures of another',
    ],
    useInstead: [
      {command: 'update-set move', for: 'moving the captures instead of copying them'},
      {command: 'update-set export', for: 'a file of the set to load on another instance'},
      {command: 'update-set create', for: 'an empty new set'},
    ],
  }
static summary = 'Copy an update set and its captured changes into a new In progress set.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Clone)
    const displayService = new UpdateSetDisplayService()

    try {
      const updateSetMgr = new UpdateSetManager(this.instance)

      this.log(`Cloning update set: ${flags.source} as "${flags.name}"`)
      const result: any = await updateSetMgr.cloneUpdateSet(flags.source, flags.name, (progress: any) => {
        this.log(progress)
      })

      const lines = displayService.formatCloneResult(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when cloning update set.", error as Error)
      this.error(error as Error)
    }
  }
}
