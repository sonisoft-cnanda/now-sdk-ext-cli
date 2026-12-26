import AccessAnalyses from './analyses.js'

export default class AccessAnalysis extends AccessAnalyses {
  static args = {analysis: {...AccessAnalyses.args.analysis, required: true}}
  static description = 'Show one saved access analysis and its results.'
  static examples = ['<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef']
}
