import type {CommandGuide} from '../../common/command-guide.js'

import AccessCheck from './check.js'

export default class AccessRun extends AccessCheck {
  static description = `Requires a record sys_id, admin and execute permission. Add --field for one column. Only --save writes the report to the instance. An incomplete analysis sets exit 1.`
  static examples = [
    '<%= config.bin %> <%= command.id %> abel.tuter incident --sys-id 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --user abel.tuter --table incident --sys-id 0123456789abcdef0123456789abcdef --field state --save',
  ]
  static flags = {
    ...AccessCheck.flags,
    read: {...AccessCheck.flags.read, default: false, hidden: true},
    'sys-id': {...AccessCheck.flags['sys-id'], required: true},
  }
  static guide: CommandGuide = {
    ...AccessCheck.guide,
    seeAlso: ['access analyses', 'access analysis', 'access rules'],
    useFor: ['evaluating record ACLs without switching users', 'saving a record analysis for later review'],
    useInstead: [{command: 'access check', for: 'checking a table without a record or including an impersonated read'}],
  }
  static summary = 'Run Access Analyzer on one record without an impersonated read by default.'
}
