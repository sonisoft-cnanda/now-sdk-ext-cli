import type {CommandGuide} from '../../common/command-guide.js'

import AccessRules from '../access/rules.js'

export default class AclFor extends AccessRules {
  static description = `Alias of nex access rules. Accepts table.field or TABLE FIELD. Use --used to omit inactive and unused rules while retaining uncertain matches. This does not check a particular user.`
  static examples = [
    '<%= config.bin %> <%= command.id %> incident.state',
    '<%= config.bin %> <%= command.id %> incident state --operation write --used',
  ]
  static guide: CommandGuide = {
    ...AccessRules.guide,
    seeAlso: ['access rules', 'acl list', 'acl show'],
    useFor: ['tracing which ACLs apply to a field', 'checking wildcard and inherited rules for a write'],
    useInstead: [{command: 'access check', for: 'evaluating permissions for one user'}],
  }
  static summary = 'Find the ACLs that guard a field, including parent and wildcard rules.'
}
