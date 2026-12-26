import {Errors, Flags} from '@oclif/core'
import {resolveSessionCredentials, ServiceNowInstance, type SetComparison, UpdateSetComparison, type UpdateSetComparisonReport} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {credentialAlias} from '../../common/credential-mode.js'
import {PromotionCommand} from '../../common/promotion-command.js'
import {clean} from '../../common/record-command.js'

const LABEL: Record<SetComparison['status'], string> = {different: 'DIFFERENT', matching: 'ok', missing: 'MISSING', not_committed: 'NOT COMMITTED', unknown: 'UNKNOWN'}

export default class UpdateSetCompare extends PromotionCommand<typeof UpdateSetCompare> {
  static description = `Check whether the complete update sets of one instance arrived on another. Read-only.

--source is where the sets were made and --auth where they should have been committed. Sets are found by their
origin, not by their name, and compared update by update as they were captured. UNKNOWN means that something
could not be read completely, so nothing is concluded. Exit code 1 when any set is not ok.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --source dev --auth test',
    '<%= config.bin %> <%= command.id %> --source dev --auth test --since 30d --json',
  ]
  static flags = {
    set: Flags.string({description: 'Only this set, by its sys_id on the source. Repeatable.', multiple: true}),
    since: Flags.string({description: 'Complete sets changed since: 14d, 48h, or a UTC date (YYYY-MM-DD). Default 14d.', exclusive: ['set']}),
    source: Flags.string({description: 'Auth alias of the instance where the sets were made.', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['drift', 'missing update sets', 'dev and test', 'promotion check'],
    output: '{sets[{sysId, name, status, reason, differences[]}], notes[]}; status is matching, missing, different, not_committed or unknown',
    seeAlso: ['update-set retrieve', 'update-set load'],
    useFor: [
      'which finished sets of dev are missing on test',
      'proving after a promotion that every update arrived as it was captured',
    ],
    useInstead: [
      {command: 'update-set inspect', for: 'what one set holds'},
      {command: 'record versions', for: 'how one record differs between versions on one instance'},
    ],
  }
  static summary = 'Check that the complete update sets of one instance arrived on another.'

  protected checkInput(): void {
    for (const id of this.flags.set ?? []) this.requireId(id, '--set')
  }

  public async run(): Promise<UpdateSetComparisonReport> {
    const {set: sets, since, source} = this.flags
    const alias = await credentialAlias(source); const credential = await resolveSessionCredentials(alias)
    if (!credential) throw new Errors.CLIError(`No credentials for the source alias "${source}". Nothing was sent.`, {code: 'NEX_AUTH_ALIAS_NOT_FOUND'})
    const report = await new UpdateSetComparison(new ServiceNowInstance({...this.instanceSettings(alias, credential), alias}), this.instance).compare({...(sets ? {sets} : {}), ...(since ? {since} : {})})
    for (const set of report.sets) {
      this.print(`${LABEL[set.status]}  ${clean(set.name)} (${set.sysId})  ${clean(set.updatedOn)}${set.reason ? `  ${clean(set.reason)}` : ''}`,
        ...set.differences.slice(0, 20).map(entry => `    ${clean(entry.name)}: ${entry.kind.replaceAll('_', ' ')}${entry.fields ? ` (${entry.fields.map(field => clean(field)).join(', ')})` : ''}`),
        ...(set.differences.length > 20 ? [`    and ${set.differences.length - 20} more; --json lists all`] : []))
    }

    const wrong = report.sets.filter(set => set.status !== 'matching').length
    this.print(`${report.sets.length} complete set(s), ${wrong} not ok.`, ...report.notes)
    if (wrong > 0) process.exitCode = 1
    return report
  }
}
