import {beforeEach, describe, expect, it, jest} from '@jest/globals'
import {isPolicyRefusal, redactMessage, refusalFor, stripSecretsFromError} from '@sonisoft/now-sdk-ext-core'

const getTransactions = jest.fn<any>()
const killTransaction = jest.fn<any>()
const managerConstructor = jest.fn(() => ({getTransactions, killTransaction}))
const policyRefusalCheck = jest.fn(isPolicyRefusal)

jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  ...jest.requireActual('@sonisoft/now-sdk-ext-core'),
  resolveSessionCredentials: async (alias: string) => (await import('@servicenow/sdk-cli/dist/auth/index.js')).getCredentials(alias),
  ClusterTransactionManager: managerConstructor,
  isPolicyRefusal: policyRefusalCheck,
  ServiceNowInstance: jest.fn(() => ({})),
}))

jest.unstable_mockModule('@servicenow/sdk-cli/dist/auth/index.js', () => ({
  getCredentials: jest.fn<any>().mockResolvedValue({instanceUrl: 'https://test.service-now.com', password: 'test-password', type: 'basic', username: 'test-user'}),
}))

const {getCredentials} = await import('@servicenow/sdk-cli/dist/auth/index.js') as unknown as {getCredentials: jest.Mock<any>}
const {default: TransactionList} = await import('../../src/commands/transaction/list.js')
const {default: TransactionKill} = await import('../../src/commands/transaction/kill.js')

const record = {
  acl_time: '1', age: '2', br_count: '3', br_time: '4', business_rule: 'rule', db_time: '5',
  event_count: '6', foreground: 'true', node_id: 'node', query_count: '7', state: 'running',
  sys_id: '0123456789abcdef0123456789abcdef', thread: 'worker', type: 'background',
  url: '/incident_list.do', user: 'admin',
}

async function capture<T>(action: () => Promise<T>): Promise<{error?: Error; result?: T}> {
  try {
    return {result: await action()}
  } catch (error) {
    return {error: error as Error}
  }
}

describe('transaction commands', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    getTransactions.mockResolvedValue([record])
    killTransaction.mockResolvedValue({accepted: true, sysId: record.sys_id})
  })

  it('calls getTransactions once and forwards only supplied retrieval options', async () => {
    const {error} = await capture(() => TransactionList.run(['--auth', 'test', '--poll-interval-ms', '5', '--timeout-ms', '10', '--query', 'user=admin', '--limit', '2']))
    expect(error).toBeUndefined()
    expect(getTransactions).toHaveBeenCalledTimes(1)
    expect(getTransactions).toHaveBeenCalledWith(expect.objectContaining({limit: 2, pollIntervalMs: 5, query: 'user=admin', timeoutMs: 10, signal: expect.any(AbortSignal)}))
  })

  it('does not pin core defaults when retrieval flags are omitted', async () => {
    await TransactionList.run(['--auth', 'test'])
    expect(Object.keys(getTransactions.mock.calls[0][0] as object)).toEqual(['signal'])
  })

  it.each([['--limit', '0'], ['--limit', '1.5'], ['--timeout-ms', '-1'], ['--poll-interval-ms', '-1']])(
    'rejects invalid %s before collection', async (flag, value) => {
      const {error} = await capture(() => TransactionList.run(['--auth', 'test', flag, value]))
      expect(error).toBeDefined()
      expect(getTransactions).not.toHaveBeenCalled()
    },
  )

  it('returns complete empty and populated result objects for native JSON serialization', async () => {
    getTransactions.mockResolvedValueOnce([])
    expect(await TransactionList.run(['--auth', 'test', '--json'])).toEqual({count: 0, limit: 1000, more: false, transactions: []})
    expect(await TransactionList.run(['--auth', 'test', '--json'])).toEqual({count: 1, limit: 1000, more: false, transactions: [record]})
  })

  it('emits exactly one complete JSON document on stdout', async () => {
    const output = jest.spyOn(console, 'log').mockImplementation(() => undefined)
    try {
      await TransactionList.run(['--auth', 'test', '--json'])
      const stdout = output.mock.calls.flat().join('\n')
      expect(JSON.parse(stdout)).toEqual({count: 1, limit: 1000, more: false, transactions: [record]})
      expect(output).toHaveBeenCalledTimes(1)
    } finally {
      output.mockRestore()
    }
  })

  it('fails collection without returning a partial success result', async () => {
    getTransactions.mockRejectedValueOnce(new Error('collection failed'))
    const {result} = await capture(() => TransactionList.run(['--auth', 'test', '--json']))
    expect(result).toBeUndefined()
    expect(getTransactions).toHaveBeenCalledTimes(1)
  })

  it('aborts a pending collection on SIGINT and never invokes termination', async () => {
    getTransactions.mockImplementationOnce(({signal}: {signal: AbortSignal}) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(new Error('Transaction collection was aborted')))
      process.emit('SIGINT')
    }))
    const {result} = await capture(() => TransactionList.run(['--auth', 'test', '--json']))
    expect(result).toBeUndefined()
    expect(killTransaction).not.toHaveBeenCalled()
  })

  it('submits exactly one confirmed identifier and never refreshes', async () => {
    const result = await TransactionKill.run(['--auth', 'test', '--transaction-id', record.sys_id, '--confirm', '--json'])
    expect(result).toEqual({accepted: true, sysId: record.sys_id})
    expect(killTransaction).toHaveBeenCalledTimes(1)
    expect(killTransaction).toHaveBeenCalledWith(record.sys_id)
    expect(getTransactions).not.toHaveBeenCalled()
  })

  it('refuses missing confirmation without constructing the manager', async () => {
    const {error} = await capture(() => TransactionKill.run(['--auth', 'test', '--transaction-id', record.sys_id]))
    expect(error).toBeDefined()
    expect(managerConstructor).not.toHaveBeenCalled()
  })

  it('refuses malformed identifiers without constructing the manager', async () => {
    const {error} = await capture(() => TransactionKill.run(['--auth', 'test', '--transaction-id', 'zzz', '--confirm']))
    expect(error).toBeDefined()
    expect(managerConstructor).not.toHaveBeenCalled()
  })

  it('does not return acceptance when the platform rejects the request', async () => {
    killTransaction.mockRejectedValueOnce(new Error('platform rejected request'))
    const {error, result} = await capture(() => TransactionKill.run(['--auth', 'test', '--transaction-id', record.sys_id, '--confirm']))
    expect(error).toBeDefined()
    expect(result).toBeUndefined()
    expect(killTransaction).toHaveBeenCalledTimes(1)
  })

  it('preserves a core policy refusal without reporting acceptance or refreshing', async () => {
    const refusal = refusalFor('write', '--deny-write', 'Remove --deny-write only after reviewing the mutation.')
    killTransaction.mockRejectedValueOnce(refusal)

    const {error, result} = await capture(() => TransactionKill.run([
      '--auth', 'test', '--transaction-id', record.sys_id, '--confirm', '--deny-write', '--json',
    ]))

    expect(result).toBeUndefined()
    // With --json a refusal is the error document on stdout and exit code 4 (refused by policy), like every
    // other failure under --json. It used to be thrown as text, which left stdout empty.
    expect(error).toBeUndefined()
    expect(process.exitCode).toBe(4)
    process.exitCode = undefined
    expect(policyRefusalCheck).toHaveBeenCalledWith(refusal)
    expect(isPolicyRefusal(refusal)).toBe(true)
    expect(killTransaction).toHaveBeenCalledTimes(1)
    expect(getTransactions).not.toHaveBeenCalled()
  })

  it.each([
    ['list', () => {
      const error = new Error('Could not parse the collection execution id: password=hunter2; JSESSIONID=opaque-cookie; X-UserToken=opaque-csrf')
      error.message = redactMessage(error.message)
      getTransactions.mockRejectedValueOnce(stripSecretsFromError(error))
      return TransactionList.run(['--auth', 'test', '--json', '--log-level', 'debug'])
    }],
    ['kill', () => {
      const error = new Error('kill failed: password=hunter2; JSESSIONID=opaque-cookie; X-UserToken=opaque-csrf')
      error.message = redactMessage(error.message)
      killTransaction.mockRejectedValueOnce(stripSecretsFromError(error))
      return TransactionKill.run([
        '--auth', 'test', '--transaction-id', record.sys_id, '--confirm', '--json', '--log-level', 'debug',
      ])
    }],
  ])('keeps %s failure output and logs credential-safe', async (_command, action) => {
    const stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const stdout = jest.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const consoleLog = jest.spyOn(console, 'log').mockImplementation(() => undefined)
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)

    try {
      const {error, result} = await capture(action)
      expect(error).toBeUndefined()
      expect(result).toBeUndefined()

      const emitted = [
        ...stdout.mock.calls, ...stderr.mock.calls, ...consoleLog.mock.calls, ...consoleError.mock.calls,
      ].flat().join(' ')
      for (const secret of ['hunter2', 'opaque-cookie', 'opaque-csrf', 'opaque-collection']) {
        expect(emitted).not.toContain(secret)
      }
      expect(emitted).not.toContain(record.url)
      expect(emitted).not.toContain(record.thread)
    } finally {
      stdout.mockRestore()
      stderr.mockRestore()
      consoleLog.mockRestore()
      consoleError.mockRestore()
    }
  })

  // A command line that cannot work exits 2, in text and --json mode, before a credential is looked for.
  describe('usage errors', () => {
    const cases: Array<[string, {run(argv: string[]): Promise<unknown>}, string[], string]> = [
      ['kill without --confirm', TransactionKill, ['--transaction-id', record.sys_id], 'Refusing to submit a transaction kill request without --confirm. Nothing was sent.'],
      ['kill with a malformed id', TransactionKill, ['--transaction-id', 'zzz', '--confirm'], '--transaction-id must be exactly 32 hexadecimal characters.'],
      ['list --limit 0', TransactionList, ['--limit', '0'], '--limit must be a positive integer; it was 0.'],
      ['list --timeout-ms -1', TransactionList, ['--timeout-ms', '-1'], '--timeout-ms must be a non-negative integer; it was -1.'],
      ['list --poll-interval-ms -1', TransactionList, ['--poll-interval-ms', '-1'], '--poll-interval-ms must be a non-negative integer; it was -1.'],
    ]

    it.each(cases)('%s exits 2 with how to write it', async (_name, command, argv, message) => {
      const {error} = await capture(() => command.run(['--auth', 'test', ...argv]))
      const usage = error as Error & {oclif?: {exit?: number}; suggestions?: string[]}
      expect(usage.message).toBe(message)
      expect(usage.oclif?.exit).toBe(2)
      expect(usage.suggestions?.some(line => / transaction (kill|list) /.test(line))).toBe(true)
      expect(getCredentials).not.toHaveBeenCalled()
      expect(managerConstructor).not.toHaveBeenCalled()
    })

    it.each(cases)('%s exits 2 under --json, with one error document', async (_name, command, argv, message) => {
      const output = jest.spyOn(console, 'log').mockImplementation(() => undefined)
      try {
        const {error} = await capture(() => command.run(['--auth', 'test', '--json', ...argv]))
        expect(error).toBeUndefined()
        expect(output).toHaveBeenCalledTimes(1)
        expect(JSON.parse(output.mock.calls.flat().join('\n'))).toMatchObject({error: {message, oclif: {exit: 2}}})
        expect(process.exitCode).toBe(2)
        expect(getCredentials).not.toHaveBeenCalled()
      } finally {
        output.mockRestore()
        process.exitCode = undefined
      }
    })

    it('a kill the platform rejects still exits 1', async () => {
      killTransaction.mockRejectedValueOnce(new Error('platform rejected request'))
      const {error} = await capture(() => TransactionKill.run(['--auth', 'test', '--transaction-id', record.sys_id, '--confirm']))
      expect((error as Error & {oclif?: {exit?: number}}).oclif?.exit).toBe(1)
    })
  })
})
