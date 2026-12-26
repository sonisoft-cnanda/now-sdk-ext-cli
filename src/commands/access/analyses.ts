import {Args, Flags} from '@oclif/core'
import {AccessAnalyzer, type SavedAnalysis, type SavedResult} from '@sonisoft/now-sdk-ext-core'

import type {CommandGuide} from '../../common/command-guide.js'

import {AccessCommand} from '../../common/access-command.js'
import {usageError} from '../../common/exit-codes.js'
import {clean, limitFlag} from '../../common/record-command.js'

const line = (analysis: SavedAnalysis): string =>
  `${analysis.sysId}  ${clean(analysis.lastRun)}  ${analysis.subject.kind} ${clean(analysis.subject.name)}  ${clean(analysis.table)}${analysis.field ? `.${clean(analysis.field)}` : ''} ${analysis.record}  ${clean(analysis.operations)}`

export default class AccessAnalyses extends AccessCommand<typeof AccessAnalyses> {
  static args = {
    analysis: Args.string({description: 'sys_id of one analysis, to see its results.'}),
  }
  static description = `Lists the newest runs first. The default is 20; --offset plus --limit cannot exceed 200.
Give a saved analysis sys_id to read its results by operation instead of listing runs.`
  static examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --limit 10 --offset 10',
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --json',
  ]
  static flags = {limit: limitFlag(), offset: Flags.integer({default: 0, description: 'Skip this many results. Offset plus limit cannot exceed 200.', max: 199, min: 0})}
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['history', 'saved results', 'permissions', 'ACL'],
    output: '{analyses[], hasMore} or {analysis, results[]} with an analysis sys_id',
    seeAlso: ['access analysis', 'access check'],
    useFor: ['finding the ID of a saved access report', 'reviewing previous permission decisions'],
    useInstead: [
      {command: 'access run', for: 'evaluating a record now and optionally saving the result'},
    ],
  }
  static summary = 'List saved Access Analyzer runs or show one by sys_id.'

  public async run(): Promise<{analyses: SavedAnalysis[]; hasMore: boolean} | {analysis: SavedAnalysis; results: SavedResult[]}> {
    const analyzer = new AccessAnalyzer(this.instance)
    if (this.args.analysis) {
      this.requireSysId(this.args.analysis)
      const shown = await analyzer.getAnalysis(this.args.analysis)
      this.print(line(shown.analysis), ...shown.results.map(result => `  ${clean(result.operation)}: ${clean(result.overall)} (access controls ${clean(result.acl) || '-'}, data filtration ${clean(result.dataFiltration) || '-'})`))
      return shown
    }

    const {limit, offset} = this.flags
    if (limit + offset > 200) throw usageError('--offset plus --limit cannot exceed 200.')
    const {analyses, hasMore} = await analyzer.listAnalyses({limit: limit + offset})
    const result = {analyses: analyses.slice(offset), hasMore}
    this.print(...result.analyses.map(analysis => line(analysis)), `${result.analyses.length} saved analysis(es).${result.hasMore ? ' There are more; raise --limit.' : ''}`)
    return result
  }
}
