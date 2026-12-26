import BehaviorField from '../behavior/field.js'

export default class AccessFieldWhy extends BehaviorField {
  static examples = ['<%= config.bin %> <%= command.id %> incident.state --record 0123456789abcdef0123456789abcdef']
}
