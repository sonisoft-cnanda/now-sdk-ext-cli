 
import { Flags } from '@oclif/core'
import { UpdateSetManager, WorkingSetError, WorkingSetManager } from '@sonisoft/now-sdk-ext-core'

import { type CommandGuide } from '../../common/command-guide.js'
import { WorkingSetCommand } from '../../common/working-set-command.js'
import { UpdateSetDisplayService } from '../../services/update-set-display.service.js'
import { WorkingSetDisplayService } from '../../services/working-set-display.service.js'

export class Current extends WorkingSetCommand<typeof Current> {

  static args = {
  }
  static description = `Returns the update set that the update set picker reports as current for this user, with its state and
application read from sys_update_set. Without --set nothing is changed.

--set still switches the working set and will be deprecated: prefer nex update-set use, which does the same
and refuses a Default. --set makes the set your working set for every later session: it also makes the set's
application current (apps.current_app), which a set of another application needs to stick. The previous
working set is printed; put it back with nex update-set restore. The switch runs a background script, so
--read-only and --deny-execute refuse it.`
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %>',
      description: 'Get the current update set',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --set 0123456789abcdef0123456789abcdef',
      description: 'Set the current update set by sys_id',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --json',
      description: 'Get the current update set as JSON',
    },
  ]
  static flags = {
    'set': Flags.string({
      char: 's',
      description: 'sys_id of an In progress update set to make the working set. Will be deprecated: use nex update-set use.',
      required: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['working set', 'current update set', 'which update set', 'update set picker'],
    output: 'without --set: {currentUpdateSet{name, state, sys_id, application}}; with --set: {current{application, updateSet}, previous{application, updateSet}}',
    seeAlso: ['update-set use', 'update-set restore', 'update-set'],
    useFor: [
      'which update set my changes are captured in now',
      'checking the current set and its application before making a change',
    ],
    useInstead: [
      {command: 'update-set use', for: 'making an update set the working set (preferred over --set, which will be deprecated)'},
      {command: 'update-set restore', for: 'putting back the working set you had before a switch'},
      {command: 'scope', for: 'the current application only'},
    ],
  }
static summary = 'Show the current update set: name, sys_id, state and application.'
protected workingSetAction = 'current --set'

  async run(): Promise<void> {
    const { flags } = await this.parse(Current)
    const displayService = new UpdateSetDisplayService()

    try {
      const updateSetMgr = new UpdateSetManager(this.instance)

      const jsonOutput = flags.json ?? false

      if (flags.set) {
        // The picker call alone is undone by the next session for a set of another application.
        const result = await new WorkingSetManager(this.instance).useUpdateSet(flags.set, { allowDefault: true })
        if (jsonOutput) {
          console.log(JSON.stringify({ current: result.current, previous: result.previous }, null, 2))
        } else {
          for (const line of new WorkingSetDisplayService().used({ ...result, updateSet: new WorkingSetDisplayService().summary(result.updateSet) })) this.log(line)
        }
      } else {
        if (!jsonOutput) this.log('Fetching current update set...')
        const result: any = await updateSetMgr.getCurrentUpdateSet()

        const lines = displayService.formatCurrentUpdateSet(result, jsonOutput)
        for (const line of lines) {
          jsonOutput ? console.log(line) : this.log(line)
        }
      }
    } catch (error) {
      // A refused or unverified switch renders its code, detail and restore pair.
      if (error instanceof WorkingSetError) throw error
      this._logger.error("Error occurred when getting/setting current update set.", error as Error)
      this.error(error as Error)
    }
  }
}
