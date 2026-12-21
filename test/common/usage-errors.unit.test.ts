import {describe, expect, it} from '@jest/globals'
import {Errors} from '@oclif/core'

import {exitCodeFor} from '../../src/common/exit-codes.js'
import {distance, explainUsageError, firstExample, isUsageError, nearest, usageLine} from '../../src/common/usage-errors.js'

const schema = {
  examples: [{command: '<%= config.bin %> <%= command.id %> --table incident --auth dev', description: 'Discover'}],
  flags: {
    auth: {char: 'a', type: 'option'},
    'include-choices': {type: 'boolean'},
    json: {char: 'j', type: 'boolean'},
    table: {char: 't', required: true, type: 'option'},
  },
  id: 'schema',
}

/** An error shaped like oclif's parse errors, whose classes are not exported. */
function parseError(message: string, extra: Record<string, unknown> = {}): Error {
  return Object.assign(new Errors.CLIError(`${message}\nSee more help with --help`, {exit: 2}), {parse: {}, ...extra})
}

describe('nearest', () => {
  it('measures edit distance', () => {
    expect(distance('tabel', 'table')).toBe(2)
    expect(distance('query', 'query')).toBe(0)
    expect(distance('', 'abc')).toBe(3)
  })

  it('finds a transposed or misspelt name', () => {
    expect(nearest('tabel', ['table', 'json', 'auth'])).toEqual(['table'])
    expect(nearest('querry', ['query', 'schema'])).toEqual(['query'])
  })

  it('offers nothing when nothing is close', () => {
    expect(nearest('frobnicate', ['query', 'schema', 'search'])).toEqual([])
  })

  it('honours a tighter edit limit: "table list" is not "acl list"', () => {
    expect(nearest('table list', ['acl list', 'auth list'], 3, 2)).toEqual([])
  })

  it('puts the closest first and stops at the limit', () => {
    expect(nearest('lis', ['list', 'lisp', 'limit', 'like'], 2)).toHaveLength(2)
    expect(nearest('colums', ['columns', 'column', 'app'])[0]).toMatch(/^column/)
  })
})

describe('usageLine and firstExample', () => {
  it('names the command, its required flags, and that more flags exist', () => {
    expect(usageLine('nex', schema)).toBe('nex schema --table <value> [flags]')
    // An argument that stands for a flag is shown once, as the argument.
    const positional = {...schema, args: {table: {required: false}}, positionalFlags: {table: true}}
    expect(usageLine('nex', positional)).toBe('nex schema <table> [flags]')
    const optional = {args: {table: {required: false}}, flags: {table: {type: 'option'}}, id: 'acl:list', positionalFlags: {table: true}}
    expect(usageLine('nex', optional)).toBe('nex acl list [table]')
  })

  it('shows arguments, required ones in angle brackets', () => {
    expect(usageLine('nex', {args: {scope: {required: true}, file: {}}, flags: {}, id: 'exec'})).toBe('nex exec <scope> [file]')
  })

  it('writes a nested id with spaces', () => {
    expect(usageLine('nex', {flags: {table: {required: true, type: 'option'}, field: {required: true, type: 'option'}}, id: 'schema:field'}))
      .toBe('nex schema field --table <value> --field <value>')
  })

  it('fills in the placeholders of the first example', () => {
    expect(firstExample('nex', schema)).toBe('nex schema --table incident --auth dev')
    expect(firstExample('nex', {examples: ['<%= config.bin %> <%= command.id %> 0123 --json'], id: 'update-set:use'})).toBe('nex update-set use 0123 --json')
    expect(firstExample('nex', {id: 'x'})).toBeUndefined()
  })
})

describe('explainUsageError', () => {
  it('leaves anything that is not a parse error alone', () => {
    const plain = new Error('boom')
    expect(isUsageError(plain)).toBe(false)
    expect(explainUsageError(plain, 'nex', schema)).toBe(false)
    expect(explainUsageError(new Errors.CLIError('No credential'), 'nex', schema)).toBe(false)
  })

  it('takes a flag value its parser refused for a usage error, and says it in one sentence', () => {
    // As oclif rethrows it: no `parse` property, so it used to leave with exit code 1.
    const refused = new Errors.CLIError('Parsing --limit \n\tExpected an integer but received: abc\nSee more help with --help')
    expect(isUsageError(refused)).toBe(true)
    expect(explainUsageError(refused, 'nex', schema)).toBe(true)
    expect(refused.message).toBe('The value of --limit was not accepted. Expected an integer but received: abc')
    // Still a usage error after the rewrite, which is when the exit code is worked out.
    expect(isUsageError(refused) || (refused as {nexUsage?: boolean}).nexUsage === true).toBe(true)
    expect(exitCodeFor(refused)).toBe(2)
    expect((refused as {suggestions?: string[]}).suggestions?.[0]).toMatch(/^Usage: nex schema /)
    // A message that only mentions parsing is not one.
    expect(isUsageError(new Errors.CLIError('Parsing the response failed'))).toBe(false)
  })

  it('suggests the nearest flag for an unknown one', () => {
    const error = parseError('Nonexistent flag: --tabel', {flags: ['--tabel'], showHelp: true}) as Error & {showHelp?: boolean; suggestions?: string[]}
    expect(explainUsageError(error, 'nex', schema)).toBe(true)
    expect(error.suggestions?.[0]).toBe('--tabel is not a flag of this command. Did you mean --table?')
    expect(error.message).toBe('Nonexistent flag: --tabel')
    // oclif would otherwise print every flag of the command, global ones included.
    expect(error.showHelp).toBe(false)
  })

  it('gives the usage, an example and the help command for a missing flag', () => {
    const error = parseError('The following error occurred:\n  Missing required flag table') as Error & {suggestions?: string[]}
    explainUsageError(error, 'nex', schema)
    expect(error.suggestions).toEqual([
      'Usage: nex schema --table <value> [flags]',
      'Example: nex schema --table incident --auth dev',
      'All flags: nex schema --help',
    ])
  })

  it('turns a stray positional into the flag it was meant for', () => {
    const error = parseError('Unexpected argument: incident', {args: ['incident']}) as Error & {suggestions?: string[]}
    explainUsageError(error, 'nex', schema)
    expect(error.suggestions?.[0]).toBe('This command takes no positional arguments. Did you mean: nex schema --table incident')
  })

  it('keeps suggestions the error already had', () => {
    const error = parseError('Nonexistent flag: --zzz', {flags: ['--zzz'], suggestions: ['kept']}) as Error & {suggestions?: string[]}
    explainUsageError(error, 'nex', schema)
    expect(error.suggestions?.[0]).toBe('kept')
  })
})
