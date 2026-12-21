import {describe, expect, it} from '@jest/globals'

import {inStableOrder, pageOf, shellWord} from '../../src/common/paging.js'

describe('pageOf', () => {
  it('goes by the total: more while records after this page match', () => {
    expect(pageOf(20, 0, 20, 59)).toEqual({count: 20, limit: 20, more: true, nextOffset: 20, offset: 0, total: 59})
    expect(pageOf(19, 40, 20, 59)).toEqual({count: 19, limit: 20, more: false, offset: 40, total: 59})
    // Rows the user may not read are left out after counting: a short page is not the end.
    expect(pageOf(15, 0, 20, 40)).toMatchObject({more: true, nextOffset: 15})
  })

  it('without a total, a full page means more may match', () => {
    expect(pageOf(20, 0, 20, undefined)).toMatchObject({more: true, nextOffset: 20})
    expect(pageOf(7, 0, 20, undefined)).toMatchObject({more: false})
  })

  it('an empty page past the end has no next page', () => {
    expect(pageOf(0, 100, 20, 59)).toMatchObject({more: false})
  })
})

describe('inStableOrder', () => {
  it('adds ORDERBYsys_id to a query with no order, and leaves one that has its own', () => {
    expect(inStableOrder('active=true')).toBe('active=true^ORDERBYsys_id')
    expect(inStableOrder('')).toBe('ORDERBYsys_id')
    expect(inStableOrder('active=true^ORDERBYDESCnumber')).toBe('active=true^ORDERBYDESCnumber')
    expect(inStableOrder('ORDERBYnumber')).toBe('ORDERBYnumber')
  })
})

describe('shellWord', () => {
  it('quotes what a shell would split or expand', () => {
    expect(shellWord('active=true')).toBe('active=true')
    expect(shellWord('active=true^ORpriority=1')).toBe("'active=true^ORpriority=1'")
    expect(shellWord("it's")).toBe(String.raw`'it'\''s'`)
  })
})
