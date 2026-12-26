import {Flags} from '@oclif/core'
import {type MoveCaptureResult, WorkingSetManager} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {WorkingSetCommand} from '../../common/working-set-command.js'
import {WorkingSetDisplayService} from '../../services/working-set-display.service.js'

export default class UpdateSetMoveCapture extends WorkingSetCommand<typeof UpdateSetMoveCapture> {
  static description = `The capture must be in --source, and it is read back after the move. Refused before the move when either
set is not In progress, or the target belongs to another application, is a Default, already holds a capture
of the same record, or a newer capture of the record exists elsewhere. The reason is appended to the
capture's comments.

nex update-set move is the bulk form: every capture of a set, or a list of them, with none of these checks
and no reason recorded.`
  static examples = ['<%= config.bin %> <%= command.id %> --capture 0123456789abcdef0123456789abcdef --source 0123456789abcdef0123456789abcdee --target 0123456789abcdef0123456789abcded --reason "STORY-123 belongs in the story set"']
  static flags = {
    capture: Flags.string({description: 'sys_update_xml sys_id.', required: true}),
    reason: Flags.string({description: 'Why the capture moves (letters, digits and simple punctuation).', required: true}),
    source: Flags.string({description: 'The set the capture is in now.', required: true}),
    target: Flags.string({description: 'The In progress, non-Default set of the same application to move it to.', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['wrong update set', 'customer update', 'sys_update_xml', 'recapture'],
    output: '{capture, name, application, from{sysId, name, state, application, isDefault}, to{sysId, name, state, application, isDefault}}',
    seeAlso: ['update-set move', 'update-set inspect', 'update-set complete'],
    useFor: [
      'a change that was captured in the wrong update set',
      "moving a capture out of a Default set into the story's set",
    ],
    useInstead: [
      {command: 'update-set move', for: 'many captures at once, or every capture of a set (no checks, no reason recorded)'},
      {command: 'update-set inspect', for: 'seeing which captures a set holds'},
    ],
  }
  static summary = 'Move one capture (sys_update_xml) between two In progress sets of its own application.'
  protected workingSetAction = 'move-capture'

  public async run(): Promise<MoveCaptureResult> {
    const {capture, reason, source, target} = this.flags
    const display = new WorkingSetDisplayService()
    const result = await new WorkingSetManager(this.instance).moveCapture({capture, reason, sourceSet: source, targetSet: target})
    const safe = {...result, from: display.summary(result.from), name: result.name.replaceAll(/\p{Cc}/gu, ' '), to: display.summary(result.to)}
    if (!this.jsonEnabled()) for (const line of display.moved(safe)) this.log(line)
    return safe
  }
}
