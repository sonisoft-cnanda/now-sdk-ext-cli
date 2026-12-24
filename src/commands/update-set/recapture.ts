import {Flags} from '@oclif/core'
import {type RecaptureResult, WorkingSetManager} from '@sonisoft/now-sdk-ext-core'

import {clean, recordFlags} from '../../common/record-command.js'
import {WorkingSetCommand} from '../../common/working-set-command.js'

export default class UpdateSetRecapture extends WorkingSetCommand<typeof UpdateSetRecapture> {
  static description = `Capture a record anew, in full, into your current update set, and check the capture against the record.

For a record whose capture is missing, old or partial, for example after an XML import. The record itself is not
changed, and no capture is taken from another set (use nex update-set move-capture for that). The set must be
your current one, In progress and not a Default.`
  static examples = ['<%= config.bin %> <%= command.id %> --table sys_script --sys-id 0123456789abcdef0123456789abcdef --update-set 0123456789abcdef0123456789abcdee --auth dev']
  static flags = {
    ...recordFlags,
    'update-set': Flags.string({description: 'sys_id of your current update set.', required: true}),
  }
  protected workingSetAction = 'recapture'

  public async run(): Promise<RecaptureResult> {
    const {'sys-id': sysId, table, 'update-set': updateSet} = this.flags
    const result = await new WorkingSetManager(this.instance).recaptureRecord({sysId, table, updateSet})
    if (!this.jsonEnabled()) this.log(`Captured ${clean(result.name)} in ${clean(result.updateSet.name)} (${result.capture}); ${result.fields} fields match the record.`)
    return result
  }
}
