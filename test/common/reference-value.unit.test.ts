import {describe, expect, it} from '@jest/globals'

import {referenceText} from '../../src/common/reference-value.js'
import {TaskDisplayService} from '../../src/services/task-display.service.js'
import {UpdateSetDisplayService} from '../../src/services/update-set-display.service.js'

const reference = {link: 'https://x.example/api/now/table/sys_user/6816f79cc0a8016401c5a33be04be441', value: '6816f79cc0a8016401c5a33be04be441'}

describe('referenceText', () => {
  it('gives the value of a reference object, preferring its display value', () => {
    expect(referenceText(reference)).toBe('6816f79cc0a8016401c5a33be04be441')
    expect(referenceText({display_value: 'System Administrator', link: 'x'})).toBe('System Administrator')
  })

  it('gives a plain value as text, and nothing for nothing', () => {
    expect(referenceText('global')).toBe('global')
    expect(referenceText(7)).toBe('7')
    expect(referenceText(null)).toBe('')
    expect(referenceText(undefined)).toBe('')
    expect(referenceText({})).toBe('')
  })
})

describe('results that carry a reference', () => {
  // Both seen on a real instance as "[object Object]".
  it('a task result prints who it is assigned to', () => {
    const lines = new TaskDisplayService().formatTaskResult({assigned_to: reference, number: 'INC0010001', state: '2', sys_id: 'a'.repeat(32)}, 'assign', false)
    const output = lines.join('\n')
    expect(output).toContain('6816f79cc0a8016401c5a33be04be441')
    expect(output).not.toContain('[object Object]')
  })

  it('a new update set prints its application, and --json gives it as a string', () => {
    const service = new UpdateSetDisplayService()
    const result = {application: {link: 'https://x.example/api/now/table/sys_scope/global', value: 'global'}, name: 'Story 1', state: 'in progress', sys_id: 'b'.repeat(32)}
    expect(service.formatCreateResult(result, false).join('\n')).toContain('Application: global')
    expect(JSON.parse(service.formatCreateResult(result, true)[0])).toEqual({application: 'global', name: 'Story 1', state: 'in progress', sys_id: 'b'.repeat(32)})
  })
})
