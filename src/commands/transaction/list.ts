import {Flags} from '@oclif/core'
import {
  type ClusterTransaction,
  ClusterTransactionManager,
  type GetTransactionsOptions,
  isPolicyRefusal,
} from '@sonisoft/now-sdk-ext-core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {mayHaveMore} from '../../common/list-paging.js'
import {TransactionDisplayService} from '../../services/transaction-display.service.js'

type TransactionListResult = {count: number; limit: number; more: boolean; transactions: ClusterTransaction[]}

/** The number of rows core reads when no --limit is given. */
const DEFAULT_LIMIT = 1000

export default class TransactionList extends AuthenticatedCommand<typeof TransactionList> {
  static description = 'Asks the instance to collect the active transactions of its nodes, waits for the collection, and returns them.\n\n' +
    'The rows are read from the v_cluster_transaction list. Up to --limit are returned (1000 by default), and ' +
    '--query is an encoded query on that list, such as user=admin. The list does not report how many rows it ' +
    'holds in all, and there is no --offset: when as many rows as --limit come back, the text says more ' +
    'transactions may be running and --json has more: true. The wait for the collection is polled every ' +
    '--poll-interval-ms (1000 by default) and fails after --timeout-ms (60000 by default); Ctrl+C aborts it.\n\n' +
    'Text output shows sys_id, node, user, age, state, type, thread and URL, with long values cut. --json adds ' +
    'foreground, query_count, db_time, acl_time, br_count, br_time, business_rule and event_count; every value ' +
    'is text, as the list shows it. The sys_id is what nex transaction kill takes. The list is a moment in ' +
    'time: a transaction may have ended by the time you read it. Every request is a read, so --read-only ' +
    'allows it.'
  static examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --json',
    '<%= config.bin %> <%= command.id %> --query "user=admin" --limit 50',
    '<%= config.bin %> <%= command.id %> --timeout-ms 120000 --poll-interval-ms 2000',
  ]
  static flags = {
    limit: Flags.integer({char: 'l', description: 'Maximum transactions to return; a positive integer. Default: 1000.'}),
    'poll-interval-ms': Flags.integer({description: 'Milliseconds between polls of the collection; 0 or more. Default: 1000.'}),
    query: Flags.string({char: 'q', description: 'Encoded query on v_cluster_transaction to filter by, e.g. user=admin. Default: none.'}),
    'timeout-ms': Flags.integer({description: 'Milliseconds to wait for the collection before failing; 0 or more. Default: 60000.'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['active transactions', 'running requests', 'stuck', 'long-running', 'slow instance', 'cluster nodes', 'v_cluster_transaction'],
    output: '{count, limit, more, transactions[{sys_id, node_id, user, age, state, type, thread, url, foreground, query_count, db_time, acl_time, br_count, br_time, business_rule, event_count}]}',
    seeAlso: ['transaction kill', 'health check'],
    useFor: [
      'what is running on the instance right now, and for how long',
      'finding a long-running or stuck transaction and its sys_id',
      'which user or URL is behind a slow request',
    ],
    useInstead: [
      {command: 'health check', for: 'an overall health report: version, cluster nodes, stuck jobs, semaphores'},
      {command: 'query syslog', for: 'what the instance logged; this shows only what is running now'},
      {command: 'flow debug list', for: 'flow debug runs left open, which are flow contexts, not transactions'},
    ],
  }
  static summary = 'List the transactions running on the cluster nodes: user, age, state, URL.'

  /** Ranges the parser does not check, refused before a credential is looked for. */
  protected checkInput(): void {
    const {flags} = this
    const example = [`${this.config.bin} transaction list --limit 50 --timeout-ms 120000 --poll-interval-ms 2000`]
    if (flags['poll-interval-ms'] !== undefined && (!Number.isFinite(flags['poll-interval-ms']) || flags['poll-interval-ms'] < 0)) {
      throw usageError(`--poll-interval-ms must be a non-negative integer; it was ${flags['poll-interval-ms']}.`, example)
    }

    if (flags['timeout-ms'] !== undefined && (!Number.isFinite(flags['timeout-ms']) || flags['timeout-ms'] < 0)) {
      throw usageError(`--timeout-ms must be a non-negative integer; it was ${flags['timeout-ms']}.`, example)
    }

    if (flags.limit !== undefined && (!Number.isInteger(flags.limit) || flags.limit <= 0)) {
      throw usageError(`--limit must be a positive integer; it was ${flags.limit}.`, example)
    }
  }

  public async run(): Promise<TransactionListResult> {
    const {flags} = await this.parse(TransactionList)

    const controller = new AbortController()
    const onSigint = () => controller.abort()
    process.once('SIGINT', onSigint)

    try {
      const options: GetTransactionsOptions = {
        signal: controller.signal,
        ...(flags['poll-interval-ms'] === undefined ? {} : {pollIntervalMs: flags['poll-interval-ms']}),
        ...(flags['timeout-ms'] === undefined ? {} : {timeoutMs: flags['timeout-ms']}),
        ...(flags.limit === undefined ? {} : {limit: flags.limit}),
        ...(flags.query === undefined ? {} : {query: flags.query}),
      }
      const transactions = await new ClusterTransactionManager(this.instance).getTransactions(options)
      this._logger.info('Active transaction collection completed.', {count: transactions.length})

      // The list page returns no total: as many rows as the limit is the only sign that more are running.
      const limit = flags.limit ?? DEFAULT_LIMIT
      const more = mayHaveMore(transactions.length, limit)
      if (!this.jsonEnabled()) {
        const display = new TransactionDisplayService()
        for (const line of display.formatTransactions(transactions, {limit})) this.log(line)
      }

      return {count: transactions.length, limit, more, transactions}
    } catch (error) {
      this._logger.error('Active transaction collection failed.', error as Error)
      if (isPolicyRefusal(error)) throw error
      this.error(error as Error, {suggestions: ['Check authentication and collection timeout settings, then try again.']})
    } finally {
      process.off('SIGINT', onSigint)
    }
  }
}
