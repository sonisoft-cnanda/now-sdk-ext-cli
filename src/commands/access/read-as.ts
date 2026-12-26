import {Args, Flags} from '@oclif/core'
import {TableAPIRequest, UserImpersonation} from '@sonisoft/now-sdk-ext-core'

import type {CommandGuide} from '../../common/command-guide.js'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {usageError} from '../../common/exit-codes.js'
import {clean, limitFlag} from '../../common/record-command.js'

type Row = Record<string, unknown>

export default class AccessReadAs extends AccessCommand<typeof AccessReadAs> {
  // In the order they are given on the command line.
  static args = {
    user: userArg,
    table: Args.string({description: 'The table to read.', required: true}), // eslint-disable-line perfectionist/sort-objects
  }
  static description = `Requires admin or impersonator and write permission to switch users. The instance logs impersonation.
The temporary session can only read and is ended afterwards. Cannot be combined with --elevate.
Returns up to 20 rows by default, at most 1000. Only literal field=value filters are accepted.`
  static examples = [
    '<%= config.bin %> <%= command.id %> abel.tuter incident --query active=true --fields number,short_description',
    '<%= config.bin %> <%= command.id %> abel.tuter task --limit 5 --json',
  ]
  static flags = {
    fields: Flags.string({char: 'f', description: 'Comma-separated fields.'}),
    limit: limitFlag(1000),
    query: Flags.string({char: 'q', description: 'Literal field=value filters separated by ^. No scripts.'}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['impersonation', 'visibility', 'missing records', 'permissions'],
    output: '{user, records[]}',
    seeAlso: ['access rules', 'access roles'],
    useFor: ['seeing which rows another user receives', 'checking which columns are visible under impersonation'],
    useInstead: [
      {command: 'query', for: 'reading as the current user without switching sessions'},
      {command: 'access check', for: 'explaining why access was denied'},
    ],
  }
  static summary = 'Read table records in a separate session impersonating another user.'

  public async run(): Promise<{records: Row[]; user: string}> {
    if (!/^[a-z][a-z0-9_]*$/i.test(this.args.table)) throw usageError('The table must be a table name. Nothing was sent.')
    const {fields, limit, query} = this.flags
    if (this.flags.elevate) throw usageError('Cannot combine read-as with --elevate.')
    if (fields !== undefined && !fields.split(',').every(name => /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/i.test(name))) {
      throw usageError('--fields must contain comma-separated field names.')
    }

    if (query !== undefined && (/[\p{Cc}:%&]/u.test(query) || !query.split('^').every(term => /^[a-z][a-z0-9_.]*=[^=]*$/.test(term)))) {
      throw usageError('--query accepts only literal field=value terms separated by ^, without scripts.')
    }

    const result = await this.asUser(() => new UserImpersonation(this.instance).withImpersonation(this.args.user, async (as, user) => {
      const {bodyObject} = await new TableAPIRequest(as).get<{result?: Row[]}>(this.args.table, {...(fields ? {sysparm_fields: fields} : {}), ...(query ? {sysparm_query: query} : {}), sysparm_exclude_reference_link: 'true', sysparm_limit: limit})
      if (!Array.isArray(bodyObject?.result)) throw new Error('The instance gave no list of records.')
      return {records: bodyObject.result, user: user.userName}
    }))
    this.print(...result.records.map(record => Object.entries(record).map(([field, value]) => `${clean(field)}=${clean(typeof value === 'object' ? JSON.stringify(value) : value)}`).join('  ')), `${result.records.length} record(s) as ${clean(result.user)}.`)
    return result
  }
}
