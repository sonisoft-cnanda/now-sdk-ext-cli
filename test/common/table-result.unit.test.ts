/**
 * A Table API response is a result only when its status is 200 and its `result` is a list of records (NSE-32).
 * Anything else used to become an empty list, which a caller read as "no records".
 */
import {describe, expect, it} from '@jest/globals'

import {checkedRecords, tableRecords} from '../../src/common/table-result.js'

type Failure = Error & {code?: string; oclif?: {exit?: number}}
const ok = (body: unknown, headers: Record<string, string> = {}) => ({bodyObject: body, config: {}, data: body, headers, status: 200, statusText: 'OK'})
const failure = (read: () => unknown): Failure => {
  try {
    read()
  } catch (error) {
    return error as Failure
  }

  throw new Error('did not fail')
}

describe('tableRecords', () => {
  it('returns the records of a 200 with a list, and the total the instance reported', () => {
    expect(tableRecords(ok({result: []}), 'incident')).toEqual({records: []})
    expect(tableRecords(ok({result: [{number: 'INC1'}]}, {'x-total-count': '1432'}), 'incident')).toEqual({records: [{number: 'INC1'}], total: 1432})
  })

  it.each([
    ['no result', ok({}), 'Reading incident returned no list of records: HTTP 200 with result missing.'],
    ['a null result', ok({result: null}), 'Reading incident returned no list of records: HTTP 200 with result null.'],
    ['an object', ok({result: {number: 'INC1'}}), 'Reading incident returned no list of records: HTTP 200 with result an object.'],
    ['a string body', ok('<html>secret</html>'), 'Reading incident returned no list of records: HTTP 200 with a body that is a string.'],
    ['no body', ok(undefined), 'Reading incident returned no list of records: HTTP 200 with a body that is missing.'],
    ['a list with a non-record', ok({result: [{a: 1}, 'x']}), 'Reading incident returned a result that is not a list of records: HTTP 200 with an entry that is a string.'],
    ['a failed status', {...ok({result: []}), status: 403}, 'Reading incident failed: HTTP 403.'],
    ['no response', undefined, 'Reading incident returned no response.'],
  ])('fails with exit 1 for %s, naming the status and the shape, not the body', (_what, response, message) => {
    const error = failure(() => tableRecords(response, 'incident'))
    expect(error.message).toBe(message)
    expect(error.message).not.toContain('secret')
    expect(error.oclif?.exit).toBe(1)
    expect(error.code).toBe('malformed_response')
  })

  it('checks a list a reader already took out of the response', () => {
    expect(checkedRecords([{level: '2'}], 'syslog')).toEqual([{level: '2'}])
    expect(failure(() => checkedRecords({level: '2'}, 'syslog')).message).toBe('Reading syslog returned no list of records: HTTP 200 with result an object.')
  })
})
