import {describe, expect, it} from '@jest/globals'

import {suggestionsFor} from '../../src/hooks/not-found.js'

const table = {required: true, type: 'option'}
const commands = [
  {flags: {table}, id: 'schema'},
  {flags: {field: table, table}, id: 'schema:field'},
  {flags: {table}, id: 'query'},
  {flags: {table}, id: 'query:columns'},
  {flags: {}, id: 'query:syslog'},
  {flags: {}, id: 'acl:list'},
  {flags: {}, id: 'auth:list'},
  {args: {scope: {required: true}}, flags: {}, id: 'exec'},
  {flags: {}, guide: {keywords: ['count', 'how many']}, id: 'aggregate:count'},
  {flags: {}, hidden: true, id: 'secret'},
] as any[]

describe('command not found: suggestions', () => {
  it('turns a positional table name into the flag', () => {
    const lines = suggestionsFor(['schema', 'incident'], commands, 'nex')
    expect(lines[0]).toBe('"incident" is not a subcommand, and nex schema takes no positional arguments. Did you mean: nex schema --table incident')
    expect(lines).toContain('Usage: nex schema --table <value>')
    expect(lines).toContain('Commands under nex schema: field')
  })

  it('corrects a misspelt subcommand, and writes names with spaces', () => {
    const lines = suggestionsFor(['query', 'colums'], commands, 'nex')
    expect(lines[0]).toBe('Did you mean: nex query columns')
    expect(lines.join('\n')).not.toContain(':columns')
  })

  it('works under a topic that is not itself a command', () => {
    expect(suggestionsFor(['acl', 'lst'], commands, 'nex')).toEqual(['Did you mean: nex acl list', 'Commands under nex acl: list'])
  })

  it('corrects a misspelt top-level command', () => {
    expect(suggestionsFor(['querry'], commands, 'nex')).toEqual(['Did you mean: nex query'])
  })

  it('finds a command by its last word when one word was typed', () => {
    expect(suggestionsFor(['columns'], commands, 'nex')).toEqual(['Did you mean: nex query columns'])
  })

  it('does not name every list command for "table list"', () => {
    expect(suggestionsFor(['table', 'list'], commands, 'nex')).toEqual([])
  })

  it('finds a command by a keyword in its guide', () => {
    expect(suggestionsFor(['count'], commands, 'nex')).toEqual(['Did you mean: nex aggregate count'])
  })

  it('never suggests a hidden command, and says nothing when nothing is close', () => {
    expect(suggestionsFor(['secrt'], commands, 'nex')).toEqual([])
    expect(suggestionsFor(['frobnicate'], commands, 'nex')).toEqual([])
  })
})
