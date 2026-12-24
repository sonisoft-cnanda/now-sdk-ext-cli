import {Flags} from '@oclif/core'
import {RecordVersionManager, type RecordVersionsResult, type VersionComparison} from '@sonisoft/now-sdk-ext-core'

import {changeLines, clean, limitFlag, RecordCommand, recordFlags, versionLine} from '../../common/record-command.js'

export default class RecordVersions extends RecordCommand<typeof RecordVersions> {
  static description = `List the versions of a customization (a business rule, a script include, a layout), or compare one with the version in use. Read-only.

Version 1 is the newest. --diff N shows what changed since version N, line by line for scripts. Values are shown
as they are and can hold secrets.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table sys_script_include --sys-id 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> -t sys_script -s 0123456789abcdef0123456789abcdef --diff 2 --auth dev',
  ]
  static flags = {
    ...recordFlags,
    diff: Flags.integer({char: 'd', description: 'Compare this version with the one in use.', max: 200, min: 1}),
    limit: limitFlag(),
  }

  public async run(): Promise<RecordVersionsResult | VersionComparison> {
    const {diff, limit, table} = this.flags
    this.requireSysId(this.flags['sys-id'])
    const manager = new RecordVersionManager(this.instance)
    if (diff) {
      const comparison = await manager.compareVersion(table, this.flags['sys-id'], diff)
      this.print(`${clean(comparison.record.label)}: from version ${diff} to the one in use`, versionLine(comparison.version), versionLine(comparison.current),
        ...(comparison.changes.length > 0 ? changeLines(comparison.changes) : ['No difference.']))
      return comparison
    }

    const result = await manager.listVersions(table, this.flags['sys-id'], limit)
    this.print(`${clean(result.record.label)} (${result.record.updateName})`, ...result.versions.map(version => versionLine(version)), ...(result.hasMore ? ['There are more; raise --limit.'] : []))
    if (result.captures.length > 0) this.print('Captured in:', ...result.captures.map(capture => `  ${clean(capture.updateSet.name)} (${clean(capture.updateSet.state)})  ${clean(capture.updatedOn)}  ${clean(capture.updatedBy)}`))
    this.print(...result.notes)
    return result
  }
}
