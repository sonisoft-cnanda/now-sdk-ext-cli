import type {CommandGuide} from '../../common/command-guide.js'

import AccessAnalyses from './analyses.js'

export default class AccessAnalysis extends AccessAnalyses {
  static args = {analysis: {...AccessAnalyses.args.analysis, required: true}}
  static description = `Requires the saved analysis sys_id, not the sys_id of the record that was checked. Use nex access analyses to find it.`
  static examples = [
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --json',
  ]
  static guide: CommandGuide = {
    ...AccessAnalyses.guide,
    output: '{analysis, results[{sysId, operation, overall, acl, dataFiltration, accessHandler}]}',
    seeAlso: ['access run', 'access check'],
    useFor: ['reading the results of a saved run', 'comparing ACL and data filtration decisions'],
    useInstead: [{command: 'access analyses', for: 'finding a saved analysis by browsing recent runs'}],
  }
  static summary = 'Show one saved access analysis and its decisions by operation.'
}
