import AccessCheck from './check.js'

export default class AccessRun extends AccessCheck {
  static description = 'Run a record analysis without an impersonated read. Use --save to store the result.'
  static examples = ['<%= config.bin %> <%= command.id %> --user abel.tuter --table incident --record 0123456789abcdef0123456789abcdef']
  static flags = {
    ...AccessCheck.flags,
    read: {...AccessCheck.flags.read, default: false, hidden: true},
    'sys-id': {...AccessCheck.flags['sys-id'], required: true},
  }
}
