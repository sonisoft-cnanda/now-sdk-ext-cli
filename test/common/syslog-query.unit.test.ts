import {describe, expect, it} from '@jest/globals'

import {glideDateTime, SYSLOG_LEVEL_LIST, SYSLOG_LEVELS, syslogLevel, syslogQuery} from '../../src/common/syslog-query.js'

const SINCE = new Date(Date.UTC(2026, 11, 21, 2, 45, 0))
const WINDOW = 'sys_created_on>=2026-12-21 02:45:00'
const NEWEST_FIRST = 'ORDERBYDESCsys_created_on'

describe('syslogLevel', () => {
  it.each([
    ['error', 'error', '2'],
    ['warning', 'warning', '1'],
    ['info', 'info', '0'],
    ['debug', 'debug', '-1'],
    ['ERROR', 'error', '2'],
    ['Warning', 'warning', '1'],
    ['warn', 'warning', '1'],
    ['Information', 'info', '0'],
    [' debug ', 'debug', '-1'],
  ])('%j is %s, stored as %s', (typed, name, value) => {
    expect(syslogLevel(typed)).toEqual({name, value})
  })

  it.each(['', 'fatal', 'err', '2', 'errors', 'toString', 'constructor'])('%j is not a level', typed => {
    expect(syslogLevel(typed)).toBeUndefined()
  })

  it('lists each name with the value it stands for', () => {
    expect(SYSLOG_LEVEL_LIST).toBe('error (stored as 2), warning (1), info (0), debug (-1), trace (-2)')
    expect(Object.keys(SYSLOG_LEVELS).sort()).toEqual(['debug', 'error', 'info', 'trace', 'warning'])
  })
})

describe('glideDateTime', () => {
  it('is the UTC date and time, to the second, whatever the local zone', () => {
    expect(glideDateTime(new Date('2026-12-20T21:45:09.987-06:00'))).toBe('2026-12-21 03:45:09')
    expect(glideDateTime(new Date(Date.UTC(2026, 0, 2, 3, 4, 5)))).toBe('2026-01-02 03:04:05')
  })
})

describe('syslogQuery', () => {
  it('with nothing given asks for the newest entries first', () => {
    expect(syslogQuery({})).toBe(NEWEST_FIRST)
    expect(syslogQuery({query: '  '})).toBe(NEWEST_FIRST)
  })

  it('turns the window into a plain timestamp condition, with no script in it', () => {
    const query = syslogQuery({since: SINCE})
    expect(query).toBe(`${WINDOW}^${NEWEST_FIRST}`)
    expect(query).not.toContain('javascript:')
    expect(query).not.toContain('RELATIVE')
  })

  it('applies the window, the level and the caller\'s query together', () => {
    expect(syslogQuery({level: '2', since: SINCE})).toBe(`${WINDOW}^level=2^${NEWEST_FIRST}`)
    expect(syslogQuery({level: '-1'})).toBe(`level=-1^${NEWEST_FIRST}`)
    // Two carets are a caret in a value: a trailing one would join the order to the condition before it.
    expect(syslogQuery({query: 'source=x^'})).toBe(`source=x^${NEWEST_FIRST}`)
    expect(syslogQuery({query: 'source=x^^'})).toBe(`source=x^^^${NEWEST_FIRST}`)
    expect(syslogQuery({level: '2', query: 'sourceLIKEincident', since: SINCE})).toBe(`${WINDOW}^level=2^sourceLIKEincident^${NEWEST_FIRST}`)
  })

  it('keeps an OR in the caller\'s query inside the window', () => {
    // In an encoded query ^OR joins the condition before it, so the window stays an AND over both.
    expect(syslogQuery({query: 'sourceLIKEincident^ORsourceLIKEchange', since: SINCE})).toBe(`${WINDOW}^sourceLIKEincident^ORsourceLIKEchange^${NEWEST_FIRST}`)
  })

  it('puts the window and the level into every ^NQ alternative', () => {
    expect(syslogQuery({level: '2', query: 'source=a^NQsource=b', since: SINCE}))
      .toBe(`${WINDOW}^level=2^source=a^NQ${WINDOW}^level=2^source=b^${NEWEST_FIRST}`)
    // An empty alternative is dropped: with the window added it would match every entry.
    expect(syslogQuery({query: 'source=a^NQ', since: SINCE})).toBe(`${WINDOW}^source=a^${NEWEST_FIRST}`)
  })

  it('leaves a sort order the caller gave, wherever it is in the query', () => {
    expect(syslogQuery({query: 'ORDERBYsource', since: SINCE})).toBe(`${WINDOW}^ORDERBYsource`)
    expect(syslogQuery({query: 'level=2^ORDERBYDESCsource'})).toBe('level=2^ORDERBYDESCsource')
    expect(syslogQuery({query: '^ORDERBYsys_created_on'})).toBe('ORDERBYsys_created_on')
  })

  it('does not take text in a value for an operator: a caret in a value is written twice', () => {
    // "a^NQb" and "x^ORDERBYy" as message text.
    expect(syslogQuery({query: 'messageLIKEa^^NQb', since: SINCE})).toBe(`${WINDOW}^messageLIKEa^^NQb^${NEWEST_FIRST}`)
    expect(syslogQuery({query: 'messageLIKEx^^ORDERBYy'})).toBe(`messageLIKEx^^ORDERBYy^${NEWEST_FIRST}`)
  })

  it('accepts a query written with a leading caret', () => {
    expect(syslogQuery({query: '^source=a', since: SINCE})).toBe(`${WINDOW}^source=a^${NEWEST_FIRST}`)
  })
})
