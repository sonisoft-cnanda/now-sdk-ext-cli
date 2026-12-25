import {Args, Flags} from '@oclif/core'
import {AccessAnalyzer, type AccessOperation, type AccessReport} from '@sonisoft/now-sdk-ext-core'

import {AccessCommand, operationLines, userArg} from '../../common/access-command.js'
import {clean} from '../../common/record-command.js'

const READS = {not_checked: 'NOT CHECKED', not_returned: 'did not come back', refused: 'was refused', returned: 'came back'} as const  

export default class AccessCheck extends AccessCommand<typeof AccessCheck> {
  // In the order they are given on the command line.
  static args = {
    user: userArg,
    table: Args.string({description: "The table; for a record, the record's own class.", required: true}), // eslint-disable-line perfectionist/sort-objects
  }
  static description = `Explain what a user may do with a table, a record or a field, and which rules stop them.

The instance's Access Analyzer evaluates every access control. A record is also really read as the user, on a
read-only session of its own that is ended afterwards; --no-read leaves that out. Without --sys-id conditions
and scripts cannot be evaluated, so the answer is at best "depends on the record".

Exits 1 when a question could not be answered.`
  static examples = [
    '<%= config.bin %> <%= command.id %> abel.tuter incident --sys-id 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> abel.tuter incident -s 0123456789abcdef0123456789abcdef --field state --operation write --auth dev',
    '<%= config.bin %> <%= command.id %> abel.tuter incident -s 0123456789abcdef0123456789abcdef --with-role itil --auth dev',
  ]
  static flags = {
    field: Flags.string({char: 'f', dependsOn: ['sys-id'], description: 'Check this field of the record.'}),
    operation: Flags.string({char: 'o', description: 'Only this operation. Repeat for more.', multiple: true, options: ['create', 'read', 'write', 'delete']}),
    read: Flags.boolean({allowNo: true, default: true, description: 'Also read the record as the user.'}),
    save: Flags.boolean({description: 'Save the analysis on the instance; see nex access analyses.'}),
    'sys-id': Flags.string({char: 's', description: 'sys_id of the record.'}),
    'with-role': Flags.string({description: 'Also say what this role allows by itself.'}),
  }

  public async run(): Promise<AccessReport> {
    const {field, operation, read, save, 'sys-id': record, 'with-role': withRole} = this.flags
    if (record !== undefined) this.requireSysId(record)
    const report = await this.asUser(() => new AccessAnalyzer(this.instance).checkAccess({field, operations: operation as AccessOperation[] | undefined, readAsUser: read, record, save, table: this.args.table, user: this.args.user, withRole}))
    this.print(
      `${clean(report.user.userName)} on ${report.table}${report.field ? `.${report.field}` : ''}${report.record ? ` ${report.record}` : ''}`, ...operationLines(report.operations),
      ...(report.readAsUser && read ? [`Read as the user: the record ${READS[report.readAsUser.result]}${report.readAsUser.fieldReturned === false ? ', without the field' : ''}${report.readAsUser.reason ? ` (${clean(report.readAsUser.reason)})` : ''}`] : []),
      ...(report.queryRules.some(rule => rule.ran) ? ['Business rules that filter rows and ran for the user:', ...report.queryRules.filter(rule => rule.ran).map(rule => `  ${rule.sysId}  ${clean(rule.name)} (${clean(rule.table)})`)] : []),
      ...(report.role ? [`Role ${clean(report.role.name)} by itself (${report.role.heldByUser ? 'the user has it' : 'the user does not have it'}):`, ...operationLines(report.role.operations).map(line => `  ${line}`)] : []),
      ...report.notes.map(note => `Note: ${clean(note)}`), ...(report.savedAs ? [`Saved as ${report.savedAs}`] : []),
    )
    if (report.operations.some(entry => entry.decision === 'not_evaluated') || (read && report.readAsUser?.result === 'not_checked')) process.exitCode = 1
    return report
  }
}
