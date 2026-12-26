import {describe, expect, it} from '@jest/globals'

import {describeHttpFailure, explainHttpError, parseHttpError} from '../../src/common/http-error.js'

// As core raised it on a real instance, when a business rule aborted the assignment of a task to a group.
const ABORTED = 'Error during request. Status: 403 Body: {"error":{"message":"Operation Failed","detail":"Operation against file \'incident\' was aborted by Business Rule \'Abort changes on group^e154e7d993151b10aacd7bfdfaba1040\'. Business Rule Stack:Abort changes on group"},"status":"failure"}'

describe('an HTTP error from core', () => {
  it('is read into its status and the instance\'s own words, without the rule\'s sys_id', () => {
    expect(parseHttpError(ABORTED)).toEqual({
      detail: 'Operation against file \'incident\' was aborted by Business Rule \'Abort changes on group\'. Business Rule Stack:Abort changes on group',
      message: 'Operation Failed', status: 403,
    })
  })

  it('becomes one sentence, with the reason where it can be read', () => {
    const error = new Error(ABORTED)
    expect(explainHttpError(error)).toBe(true)
    expect(error.message).toBe('The instance refused the request (HTTP 403): Operation Failed. Operation against file \'incident\' was aborted by Business Rule \'Abort changes on group\'. Business Rule Stack:Abort changes on group.')
    expect((error as Error & {http?: unknown}).http).toMatchObject({message: 'Operation Failed', status: 403})
  })

  it.each([
    ['Error during request. Status: 404 Body: {"error":{"message":"No Record found","detail":"Record doesn\'t exist or ACL restricts the record retrieval"},"status":"failure"}', 'The instance did not find what was asked for (HTTP 404): No Record found. Record doesn\'t exist or ACL restricts the record retrieval.'],
    ['Error during request. Status: 500 Body: <html><body>Internal error</body></html>', 'The instance failed (HTTP 500).'],
    ['Error during request. Status: 401 Body: [no response body]', 'The instance did not accept the credential (HTTP 401).'],
    ['Error during request. Status: 418 Body: {"error":"short and stout"}', 'The instance did not complete the request (HTTP 418): short and stout.'],
  ])('describes %#', (message, sentence) => {
    expect(describeHttpFailure(parseHttpError(message)!)).toBe(sentence)
  })

  it('leaves every other error alone', () => {
    const plain = new Error('Resolution notes are required')
    expect(explainHttpError(plain)).toBe(false)
    expect(plain.message).toBe('Resolution notes are required')
    expect(explainHttpError('a string')).toBe(false)
    expect(parseHttpError('Request failed with status 403')).toBeUndefined()
  })
})
