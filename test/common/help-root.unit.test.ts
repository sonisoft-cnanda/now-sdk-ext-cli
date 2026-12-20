import {describe, expect, it} from '@jest/globals'

import {renderRoot} from '../../src/help/root.js'
import {covers, type MapSection, stale, TASK_MAP, unmapped} from '../../src/help/task-map.js'

const map: MapSection[] = [
  {rows: [{ids: ['schema'], label: 'schema', text: 'The columns of a table.'}], tag: 'read-only', title: 'UNDERSTAND A TABLE'},
  {rows: [
    {ids: ['aggregate:*'], label: 'aggregate count|query|group', text: 'Count on the server.'},
    {ids: ['task:comment', 'task:assign'], label: 'task comment|assign|resolve|close|approve|and|more', text: 'Work a task by its number.'},
  ], title: 'RECORDS'},
]
const own = [{id: 'schema', summary: 'Show columns'}, {id: 'aggregate:count'}, {id: 'aggregate:group'}, {id: 'task:comment'}, {id: 'task:assign'}]

describe('task map patterns', () => {
  it('a bare id covers that command only', () => {
    expect(covers('schema', 'schema')).toBe(true)
    expect(covers('schema', 'schema:field')).toBe(false)
  })

  it('topic:* covers direct children, not grandchildren or the topic itself', () => {
    expect(covers('flow:*', 'flow:run')).toBe(true)
    expect(covers('flow:*', 'flow:debug:run')).toBe(false)
    expect(covers('flow:*', 'flow')).toBe(false)
    expect(covers('workflow:activity:*', 'workflow:activity:add')).toBe(true)
  })

  it('reports commands no row covers, and rows that match nothing', () => {
    expect(unmapped(['schema', 'aggregate:count', 'brand:new'], map)).toEqual(['brand:new'])
    expect(stale(['schema'], map)).toEqual(['aggregate:*', 'task:comment', 'task:assign'])
  })

  it('the shipped map has no duplicate patterns', () => {
    const patterns = TASK_MAP.flatMap(section => section.rows.flatMap(row => row.ids))
    expect(patterns.filter((pattern, index) => patterns.indexOf(pattern) !== index)).toEqual([])
  })
})

describe('root help', () => {
  const render = (width: number, commands = own): string => renderRoot({bin: 'nex', extra: [{id: 'plugins'}, {id: 'autocomplete'}, {id: 'plugins:install'}], map, own: commands, version: '1.2.3', width})

  it('says what the tool is, how to get help, and lists each section with its tag', () => {
    const text = render(120)
    expect(text.split('\n')[0]).toMatch(/^nex: work with a ServiceNow instance/)
    expect(text).toContain('$ nex <command> --help')
    expect(text).toContain('$ nex help flags')
    expect(text).toContain('UNDERSTAND A TABLE (read-only)')
    expect(text).toContain('\nRECORDS\n')
  })

  it('puts a label and its text on one line, in a column', () => {
    expect(render(120)).toContain(`  ${'schema'.padEnd(30)}The columns of a table.`)
  })

  it('keeps a long label on one line when the text still fits, and wraps under the column when it does not', () => {
    expect(render(120)).toContain('  task comment|assign|resolve|close|approve|and|more  Work a task by its number.')
    const narrow = render(60).split('\n')
    const at = narrow.indexOf('  task comment|assign|resolve|close|approve|and|more')
    expect(at).toBeGreaterThan(-1)
    expect(narrow[at + 1]).toBe(`${' '.repeat(32)}Work a task by its number.`)
  })

  it('never exceeds the width', () => {
    for (const width of [80, 120]) {
      const tooLong = render(width).split('\n').filter(line => line.length > width && !line.startsWith('  task comment'))
      expect(tooLong).toEqual([])
    }
  })

  it('lists a command that no row covers, rather than dropping it', () => {
    const text = render(120, [...own, {id: 'brand:new', summary: 'Do a new thing'}, {hidden: true, id: 'secret'}])
    expect(text).toContain('MORE COMMANDS')
    expect(text).toContain(`  ${'brand new'.padEnd(30)}Do a new thing`)
    expect(text).not.toContain('secret')
    expect(render(120)).not.toContain('MORE COMMANDS')
  })

  it('ends with the version and the top-level commands plugins add', () => {
    expect(render(120).split('\n').at(-1)).toBe('nex 1.2.3. Also: nex autocomplete, nex plugins.')
  })
})
