import {Args, Flags} from '@oclif/core'
import {AccessAnalyzer, type AccessOperation, type AccessReport} from '@sonisoft/now-sdk-ext-core'

import type {CommandGuide} from '../../common/command-guide.js'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {usageError} from '../../common/exit-codes.js'
import {reportLines} from '../../services/access-display.service.js'

export default class AccessCheck extends AccessCommand<typeof AccessCheck> {
  // In the order they are given on the command line.
  static args = {
    user: Args.string({description: userArg.description}),
    table: Args.string({description: "The table; for a record, the record's own class."}), // eslint-disable-line perfectionist/sort-objects
  }
  static description = `Runs Access Analyzer as an admin and requires execute permission. Only --save stores the analysis.
Use USER TABLE --operation create without --sys-id for that user's table ACL decision. It does not insert a record or prove a particular payload will succeed. Treat depends_on_record and not_evaluated as unresolved.
With --sys-id it also reads the record in a separate impersonated session unless you pass --no-read.
Switching users needs write permission. Use --no-read with --elevate. Without a record, conditions and scripts may leave the decision open.
Use --with-role to compare a role on its own, not to grant it. Exit 1 means the check was incomplete, not that access was denied.`
  static examples = [
    '<%= config.bin %> <%= command.id %> abel.tuter incident',
    '<%= config.bin %> <%= command.id %> abel.tuter incident --operation create --json',
    '<%= config.bin %> <%= command.id %> abel.tuter incident --sys-id 0123456789abcdef0123456789abcdef --field state --operation write',
    '<%= config.bin %> <%= command.id %> abel.tuter incident --sys-id 0123456789abcdef0123456789abcdef --no-read --with-role itil',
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
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['permissions', 'denied', 'ACL', 'impersonation', 'Access Analyzer', 'before query'],
    output: '{user, table, record, field, operations[], queryRules[], queryRulesTruncated, readAsUser, role, savedAs, notes[]}',
    seeAlso: ['access run', 'access roles', 'access analyses'],
    useFor: ['whether a user can create records on a table', 'why a user cannot edit a record or field', 'checking table permissions before choosing a record', 'comparing a user with a role alone'],
    useInstead: [
      {command: 'access rules', for: 'listing candidate ACLs without evaluating a user'},
      {command: 'access read-as', for: 'seeing the actual rows returned to another user'},
    ],
  }
  static summary = 'Explain what a user can do with a table, record or field and which ACLs apply.'

  public async run(): Promise<AccessReport> {
    const {field, operation, read, save, 'sys-id': record, 'with-role': withRole} = this.flags
    const user = this.flags.user ?? this.args.user
    const table = this.flags.table ?? this.args.table
    if (!user || !table || (this.flags.user && this.args.user) || (this.flags.table && this.args.table)) {
      throw usageError('Provide USER TABLE or --user USER --table TABLE, not both.')
    }

    if (this.flags.elevate && read && record) throw usageError('Use --no-read to check a record with --elevate.')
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
