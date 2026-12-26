import {afterEach, describe, expect, it, jest} from '@jest/globals'
import {captureOutput} from '@oclif/test'
import {QueryBatchOperations, refusalFor} from '@sonisoft/now-sdk-ext-core'
import {BulkDelete} from '../../../src/commands/bulk/delete.js'
import {BulkUpdate} from '../../../src/commands/bulk/update.js'
import {AuthenticatedCommand} from '../../../src/common/authenticated-command.js'

afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
})

// Keep the real authenticated catch and oclif JSON rendering; omit login, policy installation and logging.
describe.each([
  ['update', BulkUpdate, 'queryUpdate', ['--data', '{"priority":"4"}']],
  ['delete', BulkDelete, 'queryDelete', []],
] as const)('bulk %s after matches', (_action, Command, method, args) => {
  it.each([false, true])('exits 4 on a policy refusal at the first write (json: %s)', async json => {
    jest.spyOn(AuthenticatedCommand.prototype, 'init').mockImplementation(async function (this: AuthenticatedCommand<any>) {
      const {flags} = await this.parse(Command)
      Object.assign(this, {flags, instance: {}, _logger: {error: jest.fn()}})
    })
    const refused = refusalFor('write', 'command-line flag')
    const operation = jest.spyOn(QueryBatchOperations.prototype, method).mockImplementation(async options => {
      options.onProgress?.('3 matching records')
      throw refused
    })
    const logJson = jest.spyOn(Command.prototype, 'logJson').mockImplementation(() => {})
    const {error} = await captureOutput(() => Command.run([
      '--table', 'incident', '--query', 'active=true', ...args, '--confirm', '--no-validate', '--deny-write', ...(json ? ['--json'] : []),
    ]))
    expect(operation).toHaveBeenCalledTimes(1)
    expect(operation).toHaveBeenCalledWith(expect.objectContaining({confirm: true}))
    const failure = {code: 'policy_refused', message: refused.message, oclif: {exit: 4}}
    if (json) {
      expect(process.exitCode).toBe(4)
      expect(logJson).toHaveBeenCalledTimes(1)
      expect(logJson.mock.calls[0][0]).toMatchObject({error: failure})
    } else {
      expect(error).toMatchObject(failure)
    }
  })
})
