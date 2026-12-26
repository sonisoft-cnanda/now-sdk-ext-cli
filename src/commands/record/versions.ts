import {Flags} from '@oclif/core'
import {RecordVersionManager, type RecordVersionsResult, type VersionComparison} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {writeHints} from '../../common/hints.js'
import {changeLines, clean, limitFlag, RecordCommand, recordFlags, versionLine} from '../../common/record-command.js'

export default class RecordVersions extends RecordCommand<typeof RecordVersions> {
  static description = 'For records that keep versions: a business rule, a script include, a form layout. Each version has its ' +
    'number (1 is the newest), time (UTC), author, state and where it came from: an update set, an upgrade or ' +
    'an application. The update sets that hold the record are listed below. Returns --limit versions (20 by ' +
    'default, 200 at most) and says when there are more.\n\n' +
    '--diff N shows what changed from version N to the one in use, line by line for scripts. The version in ' +
    'use cannot be compared with itself. Values are shown as they are and can hold secrets.\n\n' +
    'An empty list does not prove that the record was never changed: versions exist only for customizations ' +
    'that someone changed or an upgrade or application installed. Data records such as incidents have none.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --table sys_script_include --sys-id 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --table sys_script --sys-id 0123456789abcdef0123456789abcdef --diff 2',
  ]
  static flags = {
    ...recordFlags,
    diff: Flags.integer({char: 'd', description: 'Compare this version with the one in use, by its number: 1 to 200.', max: 200, min: 1}),
    limit: limitFlag(),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['sys_update_version', 'version history', 'compare to current', 'diff', 'who changed the script', 'update set'],
    output: '{record{table, sysId, updateName, label}, versions[{number, sysId, state, action, source{table, sysId, name}, application, revertedFrom, createdOn, createdBy}], hasMore, captures[{updateSet{sysId, name, state}, action, updatedOn, updatedBy}], notes[]}; with --diff: {record, version, current, changes[{table, sysId, label, status, fields[]}]}',
    seeAlso: ['record revert', 'record history', 'update-set inspect'],
    useFor: [
      'who changed a business rule or a script include, and what changed',
      'which update sets hold a customization',
      'the version number to revert to',
    ],
    useInstead: [
      {command: 'record revert', for: 'going back to one of the versions'},
      {command: 'record history', for: 'field changes of a data record such as an incident, from the audit log'},
      {command: 'record journal', for: 'comments and work notes'},
      {command: 'update-set inspect', for: 'everything one update set holds'},
    ],
  }
  static summary = 'List the versions of a customization, or compare one with the version in use (--diff).'

  protected checkInput(): void {
    this.requireSysId(this.flags['sys-id'])
  }

  public async run(): Promise<RecordVersionsResult | VersionComparison> {
    const {diff, limit, table} = this.flags
    const manager = new RecordVersionManager(this.instance)
    if (diff) {
      const comparison = await manager.compareVersion(table, this.flags['sys-id'], diff)
      this.print(`${clean(comparison.record.label)}: from version ${diff} to the one in use`, versionLine(comparison.version), versionLine(comparison.current),
        ...(comparison.changes.length > 0 ? changeLines(comparison.changes) : ['No difference.']))
      writeHints([`to see what going back to version ${diff} would change: nex record revert --table ${comparison.record.table} --sys-id ${comparison.record.sysId} --to ${diff}${this.connection()} (it changes nothing without --yes)`])
      return comparison
    }

    const result = await manager.listVersions(table, this.flags['sys-id'], limit)
    this.print(`${clean(result.record.label)} (${result.record.updateName})`, ...result.versions.map(version => versionLine(version)), ...(result.hasMore ? ['There are more; raise --limit.'] : []))
    if (result.captures.length > 0) this.print('Captured in:', ...result.captures.map(capture => `  ${clean(capture.updateSet.name)} (${clean(capture.updateSet.state)})  ${clean(capture.updatedOn)}  ${clean(capture.updatedBy)}`))
    this.print(...result.notes)
    return result
  }
}
