import {Args, Flags} from '@oclif/core'
import {TableAPIRequest, UserImpersonation} from '@sonisoft/now-sdk-ext-core'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {clean, limitFlag} from '../../common/record-command.js'

type Row = Record<string, unknown>

export default class AccessReadAs extends AccessCommand<typeof AccessReadAs> {
  // In the order they are given on the command line.
  static args = {
    user: userArg,
    table: Args.string({description: 'The table to read.', required: true}), // eslint-disable-line perfectionist/sort-objects
  }
  static description = `Read records as another user, to see exactly what that user gets.

It impersonates the user, as Impersonate User does, on a session of its own that can only read and is ended
afterwards. Needs the admin or impersonator role, and the instance logs the impersonation. nex access check
says why a record is missing.`
  static examples = ['<%= config.bin %> <%= command.id %> abel.tuter incident --query active=true --fields number,short_description --auth dev']
  static flags = {
    fields: Flags.string({char: 'f', description: 'Comma-separated fields.'}),
    limit: limitFlag(1000),
    query: Flags.string({char: 'q', description: 'Literal field=value filters separated by ^. No scripts.'}),
  }

  public async run(): Promise<{records: Row[]; user: string}> {
    if (!/^[a-z][a-z0-9_]*$/i.test(this.args.table)) this.error('The table must be a table name. Nothing was sent.', {exit: 2})
    const {fields, limit, query} = this.flags
    if (this.flags.elevate) this.error('Cannot combine read-as with --elevate.', {exit: 2})
    if (fields !== undefined && !fields.split(',').every(name => /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/i.test(name))) {
      this.error('--fields must contain comma-separated field names.', {exit: 2})
    }

    if (query !== undefined && (/[\p{Cc}:%&]/u.test(query) || !query.split('^').every(term => /^[a-z][a-z0-9_.]*=[^=]*$/.test(term)))) {
      this.error('--query accepts only literal field=value terms separated by ^, without scripts.', {exit: 2})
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
