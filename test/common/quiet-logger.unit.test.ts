import { describe, expect, it, jest } from '@jest/globals'
import { Errors } from '@oclif/core'
import { type Logger, refusalFor } from '@sonisoft/now-sdk-ext-core'

import { isDeliberate, quietOnDeliberateErrors } from '../../src/common/quiet-logger.js'

function logger(): {error: jest.Mock; info: jest.Mock; wrapped: Logger} {
  const error = jest.fn()
  const info = jest.fn()
  return {error, info, wrapped: quietOnDeliberateErrors({error, info} as unknown as Logger)}
}

describe('quietOnDeliberateErrors', () => {
  it('logs an unexpected error at error, as before', () => {
    const {error, info, wrapped} = logger()
    const failure = new TypeError('x is undefined')
    wrapped.error('Error occurred when adding comment to task.', failure)
    expect(error).toHaveBeenCalledWith('Error occurred when adding comment to task.', failure)
    expect(info).not.toHaveBeenCalled()
  })

  it('logs an error the CLI raised on purpose at info: oclif prints it, once', () => {
    const {error, info, wrapped} = logger()
    wrapped.error('Error occurred when explaining field.', new Errors.CLIError('Table incident has no column "stat".', {code: 'not_found'}))
    expect(error).not.toHaveBeenCalled()
    expect(info).toHaveBeenCalledWith('Error occurred when explaining field.', {code: 'not_found', name: 'Error'})
  })

  it('logs a policy refusal at info, without its message or decision', () => {
    const {error, info, wrapped} = logger()
    const refusal = refusalFor('write', '--read-only')
    expect(isDeliberate(refusal)).toBe(true)
    wrapped.error('Error occurred when adding comment to task.', refusal)
    expect(error).not.toHaveBeenCalled()
    expect(info).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(info.mock.calls[0])).not.toContain('decision')
    expect(info.mock.calls[0][1]).toMatchObject({name: refusal.name})
  })

  it('logs a message with no error at error', () => {
    const {error, wrapped} = logger()
    wrapped.error('Something failed.')
    expect(error).toHaveBeenCalledWith('Something failed.', undefined)
  })
})
