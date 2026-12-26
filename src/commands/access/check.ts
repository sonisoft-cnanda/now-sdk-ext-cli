import {Args, Flags} from '@oclif/core'
import {AccessAnalyzer, type AccessOperation, type AccessReport} from '@sonisoft/now-sdk-ext-core'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {reportLines} from '../../services/access-display.service.js'

export default class AccessCheck extends AccessCommand<typeof AccessCheck> {
  // In the order they are given on the command line.
  static args = {
    user: Args.string({description: userArg.description}),
    table: Args.string({description: "The table; for a record, the record's own class."}), // eslint-disable-line perfectionist/sort-objects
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
    operation: Flags.string({aliases: ['operations'], char: 'o', delimiter: ',', description: 'Only this operation. Repeat for more.', multiple: true, options: ['create', 'read', 'write', 'delete']}),
    read: Flags.boolean({allowNo: true, default: true, description: 'Also read the record as the user.'}),
    save: Flags.boolean({description: 'Save the analysis on the instance; see nex access analyses.'}),
    'sys-id': Flags.string({aliases: ['record'], char: 's', description: 'sys_id of the record.'}),
    table: Flags.string({description: 'Table instead of positional arguments.'}),
    user: Flags.string({description: 'User instead of positional arguments.'}),
    'with-role': Flags.string({description: 'Also say what this role allows by itself.'}),
  }

  public async run(): Promise<AccessReport> {
    const {field, operation, read, save, 'sys-id': record, 'with-role': withRole} = this.flags
    const user = this.flags.user ?? this.args.user
    const table = this.flags.table ?? this.args.table
    if (!user || !table || (this.flags.user && this.args.user) || (this.flags.table && this.args.table)) {
      this.error('Provide USER TABLE or --user USER --table TABLE, not both.', {exit: 2})
    }

    if (this.flags.elevate && read && record) this.error('Use --no-read to check a record with --elevate.', {exit: 2})
    if (record !== undefined) this.requireSysId(record)
    const report = await this.asUser(() => new AccessAnalyzer(this.instance).checkAccess({field, operations: operation as AccessOperation[] | undefined, readAsUser: read, record, save, table, user, withRole}))
    this.print(...reportLines(report, read))
    if (this.incomplete(report)) {
      this.print('Incomplete access check. Review the operations, read result and notes.')
      process.exitCode = 1
    }

    return report
  }

  private incomplete(report: AccessReport): boolean {
    const {field, operation, read, save, 'sys-id': record, 'with-role': withRole} = this.flags
    const wanted = operation ?? (field ? ['read', 'write'] : record ? ['read', 'write', 'delete'] : ['create', 'read', 'write', 'delete'])
    const incomplete = (entries: AccessReport['operations']) => wanted.some(name => !entries.some(entry => entry.operation === name && entry.decision !== 'not_evaluated'))
    return incomplete(report.operations) || Boolean(withRole && (!report.role || incomplete(report.role.operations))) ||
      Boolean(record && read && (!report.readAsUser || report.readAsUser.result === 'not_checked')) || report.queryRulesTruncated || Boolean(save && !report.savedAs)
  }
}
