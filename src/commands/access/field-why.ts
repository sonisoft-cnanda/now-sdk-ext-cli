import type {CommandGuide} from '../../common/command-guide.js'

import BehaviorField from '../behavior/field.js'

export default class AccessFieldWhy extends BehaviorField {
  static description = `Alias of nex behavior field. Give table.field or FIELD --table TABLE and the record sys_id. Client scripts are listed but not run. This does not evaluate user permissions.`
  static examples = [
    '<%= config.bin %> <%= command.id %> incident.state --sys-id 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> hold_reason --table incident --sys-id 0123456789abcdef0123456789abcdef --json',
  ]
  static guide: CommandGuide = {
    ...BehaviorField.guide,
    seeAlso: ['behavior field', 'access rules', 'schema field'],
    useFor: ['why a form field is read-only or hidden', 'finding the policy that requires a value'],
    useInstead: [{command: 'access check', for: 'checking whether ACLs prevent a user from editing the field'}],
  }
  static summary = 'Trace the policies and dictionary settings affecting a field on a record.'
}
