import {describe, expect, it} from '@jest/globals'

import {DURATION_FORMS, parseDuration} from '../../src/common/duration.js'

describe('parseDuration', () => {
  it.each([
    ['90s', 90_000],
    ['15m', 900_000],
    ['2h', 7_200_000],
    ['1d', 86_400_000],
    ['99999d', 99_999 * 86_400_000],
  ])('%s is %d milliseconds', (text, expected) => {
    expect(parseDuration(text)).toBe(expected)
  })

  it.each([
    '', '15', 'm', '15min', '15 m', ' 15m', '15m ', '1.5h', '-5m', '0m', '00s', '15M', '2H', '1w', '1h30m', 'PT15M', '100000s', 'abc',
  ])('refuses %j', text => {
    expect(parseDuration(text)).toBeUndefined()
  })

  it('names every unit it accepts in the text an error shows', () => {
    for (const unit of ['s (seconds)', 'm (minutes)', 'h (hours)', 'd (days)']) expect(DURATION_FORMS).toContain(unit)
    // The examples in that text are themselves accepted.
    for (const example of DURATION_FORMS.split(': ')[1].split(', ')) expect(parseDuration(example)).toBeGreaterThan(0)
  })
})
