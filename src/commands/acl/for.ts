import AccessRules from '../access/rules.js'

export default class AclFor extends AccessRules {
  static examples = ['<%= config.bin %> <%= command.id %> incident.state --auth dev']
}
