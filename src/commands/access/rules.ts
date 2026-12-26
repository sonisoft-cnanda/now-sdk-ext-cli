import {Args, Flags} from '@oclif/core'
import {type FieldAccessRule, FieldAccessRules, type FieldAccessRulesResult} from '@sonisoft/now-sdk-ext-core'

import {AccessCommand} from '../../common/access-command.js'
import {clean} from '../../common/record-command.js'

const USES = {inactive: 'inactive', not_used: 'not used', unclear: 'UNCLEAR', used: 'USED'} as const

export default class AccessRules extends AccessCommand<typeof AccessRules> {
  // In the order they are given on the command line.
  static args = {
    table: Args.string({description: 'The table.', required: true}),
    field: Args.string({description: 'The field, if not included as table.field.'}), // eslint-disable-line perfectionist/sort-objects
  }
  static description = `List every access control rule that could guard a field, and which of them the instance uses. Read-only.

Rules on the table, its parents and the wildcards, nearest name first. Only the nearest name with an active rule
counts, for the table and for the field separately. For an answer about a user, use nex access check.`
  static examples = ['<%= config.bin %> <%= command.id %> incident state --auth dev', '<%= config.bin %> <%= command.id %> incident state --operation write --used --auth dev']
  static flags = {
    operation: Flags.string({char: 'o', description: 'Only this operation.', options: ['read', 'write', 'create', 'delete']}),
    used: Flags.boolean({description: 'Leave out rules that are inactive or not used.'}),
  }

  public async run(): Promise<FieldAccessRulesResult> {
    const [table, field, extra] = this.args.field === undefined ? this.args.table.split('.') : [this.args.table, this.args.field]
    if (!table || !field || extra !== undefined) this.error('Supply table.field.', {exit: 2})
    const all = await new FieldAccessRules(this.instance).forField(table, field)
    const {operation, used} = this.flags
    const operations = all.operations.filter(entry => !operation || entry.operation === operation).map(entry => ({...entry, rules: entry.rules.filter(rule => !used || rule.use === 'used' || rule.use === 'unclear')}))
    this.print(`${all.table}.${all.field} (${clean(all.type)}, defined on ${all.definedOn})`)
    for (const entry of operations) this.print(`${entry.operation}:${entry.hidden > 0 ? `  (${entry.hidden} more that you may not read)` : ''}`, ...entry.rules.map(rule => `  ${ruleLine(rule)}`))
    this.print(...all.notes.map(note => `Note: ${clean(note)}`),
      `nex access check USER ${table} --record SYS_ID --field ${field}`,
      `nex access run USER ${table} --record SYS_ID --field ${field}`)
    return {...all, operations}
  }
}

function ruleLine(rule: FieldAccessRule): string {
  const parts = [
    rule.roles.length > 0 || rule.hiddenRoles > 0 ? `roles ${[...rule.roles.map(role => clean(role)), ...(rule.hiddenRoles > 0 ? [`${rule.hiddenRoles} hidden`] : [])].join(', ')}` : 'no roles',
    ...(rule.hasCondition ? ['condition'] : []), ...(rule.hasScript ? ['script'] : []), ...(rule.limited ? ['only some records'] : []), ...(rule.adminOverrides ? [] : ['binds admins too']),
  ]
  return `${USES[rule.use].padEnd(8)}  ${clean(rule.name)}  ${rule.decisionType === 'deny_unless' ? 'deny unless' : 'allow if'}: ${parts.join('; ')}  (${rule.sysId})`
}
