import {Flags} from '@oclif/core'
import {ClusterTransactionManager, isPolicyRefusal, type KillTransactionResult} from '@sonisoft/now-sdk-ext-core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'

export default class TransactionKill extends AuthenticatedCommand<typeof TransactionKill> {
  static description =
    'Submits the Kill action of the cluster transactions list for one transaction and reports that it was accepted.\n\n' +
    'Acceptance is not removal: the transaction may take a moment to clear and nothing is read back, so run ' +
    'nex transaction list again to confirm. --confirm is required; without it nothing is sent. The id is the ' +
    'sys_id that nex transaction list shows, 32 hexadecimal characters. A missing --confirm or a malformed id ' +
    'is a usage error (exit 2), raised before a credential is looked for. Before sending, nex checks that the ' +
    'instance has the Kill action and authorizes it for this transaction, and fails if not.\n\n' +
    'Killing a transaction aborts whatever it was doing, part way. Only pass an identifier you deliberately ' +
    "selected: killing another user's transaction aborts their work. It is a change to the instance, so " +
    '--read-only and --deny-write refuse it.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --transaction-id 8f9a1234567890abcdef1234567890c1 --confirm',
    '<%= config.bin %> <%= command.id %> --transaction-id 8f9a1234567890abcdef1234567890c1 --confirm --json',
  ]
  static flags = {
    confirm: Flags.boolean({description: 'Confirm submission of the kill request. Required: without it the command is refused (exit 2) and sends nothing.'}),
    'transaction-id': Flags.string({
      char: 't',
      description: 'Exact 32-character hexadecimal sys_id from `nex transaction list`.',
      required: true,
    }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['kill transaction', 'cancel transaction', 'stop request', 'abort', 'stuck', 'runaway script'],
    output: '{accepted, sysId}',
    seeAlso: ['transaction list', 'health check'],
    useFor: [
      'stopping a runaway or stuck transaction',
      'ending your own long-running script or query on the instance',
    ],
    useInstead: [
      {command: 'transaction list', for: 'finding the transaction and its sys_id first, and confirming afterwards that it is gone'},
      {command: 'flow cancel', for: 'stopping a flow run, which is not a transaction'},
      {command: 'flow debug cancel', for: 'ending a flow debug run'},
    ],
  }
  static summary = 'Ask the platform to stop one running transaction, chosen by its sys_id.'

  /** The id's form and the confirmation are checked before a credential is looked for: neither needs the instance. */
  protected checkInput(): void {
    const {flags} = this
    const {bin} = this.config
    const transactionId = flags['transaction-id'].trim()
    if (!/^[0-9a-f]{32}$/i.test(transactionId)) {
      throw usageError('--transaction-id must be exactly 32 hexadecimal characters.', [
        `The sys_id of each running transaction: ${bin} transaction list`,
        `${bin} transaction kill --transaction-id <sys_id> --confirm`,
      ])
    }

    if (!flags.confirm) {
      throw usageError('Refusing to submit a transaction kill request without --confirm. Nothing was sent.', [
        'Deliberately select an identifier, then rerun this command with --confirm:',
        `${bin} transaction kill --transaction-id ${transactionId} --confirm`,
      ])
    }
  }

  public async run(): Promise<KillTransactionResult> {
    const {flags} = await this.parse(TransactionKill)
    const transactionId = flags['transaction-id'].trim()

    try {
      const result = await new ClusterTransactionManager(this.instance).killTransaction(transactionId)
      this._logger.info('Transaction kill request accepted.', {sysId: result.sysId})

      if (!this.jsonEnabled()) {
        this.log(`Kill request accepted by the platform for transaction ${result.sysId}.`)
        this.log('The transaction may take a moment to clear. Run `nex transaction list` again to confirm.')
      }

      return result
    } catch (error) {
      this._logger.error('Transaction kill request failed.', error as Error)
      if (isPolicyRefusal(error)) throw error
      this.error(error as Error, {suggestions: ['Verify the selected transaction identifier and instance permissions.']})
    }
  }
}
