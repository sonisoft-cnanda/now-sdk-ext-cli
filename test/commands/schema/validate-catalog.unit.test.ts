import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {captureOutput} from '@oclif/test'

const validateCatalogConfiguration = jest.fn<(sysId: string) => Promise<unknown>>()

const actual = await import('@sonisoft/now-sdk-ext-core')
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  ...actual,
  resolveSessionCredentials: async () => ({instanceUrl: 'https://test.service-now.com', password: 'test-password', type: 'basic', username: 'test-user'}),
  SchemaDiscovery: jest.fn().mockImplementation(() => ({validateCatalogConfiguration})),
  ServiceNowInstance: jest.fn(() => ({})),
}))

const {ValidateCatalog} = await import('../../../src/commands/schema/validate-catalog.js')

const ITEM = '0123456789abcdef0123456789abcdef'
// What core's validateCatalogConfiguration throws for a sys_id that names no sc_cat_item, and for a read that fails.
const NOT_FOUND = `No catalog item with sys_id ${ITEM}.`
const READ_FAILED = 'Could not read the variables of the catalog item (item_option_new, HTTP 403).'

let logged: string[]
beforeEach(() => {
  logged = []
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { logged.push(args.map(String).join(' ')) })
})
afterEach(() => {
  jest.restoreAllMocks()
  validateCatalogConfiguration.mockReset()
  process.exitCode = undefined
})

describe('nex schema validate-catalog', () => {
  it.each([NOT_FOUND, READ_FAILED])('fails once with core\'s error and exit 1, and never says "Valid": %s', async message => {
    validateCatalogConfiguration.mockRejectedValue(new Error(message))
    const {error, stderr, stdout} = await captureOutput(async () => ValidateCatalog.run(['--sys-id', ITEM, '--auth', 'test']))
    expect(validateCatalogConfiguration).toHaveBeenCalledWith(ITEM)
    expect(error?.message).toBe(message)
    expect((error as {oclif?: {exit?: number}}).oclif?.exit).toBe(1)
    // The error is the one thing that reports the failure: no log line repeats it, and no result is printed.
    const printed = [stdout, stderr, ...logged].join('\n')
    expect(printed).not.toContain(message)
    expect(printed).not.toContain('Valid:')
  })

  it('with --json: one error document on stdout, exit 1', async () => {
    validateCatalogConfiguration.mockRejectedValue(new Error(NOT_FOUND))
    const {error} = await captureOutput(async () => ValidateCatalog.run(['--sys-id', ITEM, '--auth', 'test', '--json']))
    expect(error).toBeUndefined()
    expect(logged).toHaveLength(1)
    expect(JSON.parse(logged[0])).toMatchObject({error: {message: NOT_FOUND, oclif: {exit: 1}}})
    expect(process.exitCode).toBe(1)
  })

  it('says what the command does now: the item must exist', () => {
    expect(ValidateCatalog.description).toContain('a sys_id that matches no catalog item (sc_cat_item) fails')
    expect(ValidateCatalog.description).not.toContain('is reported as valid')
    expect(ValidateCatalog.flags['sys-id'].description).not.toContain('not checked')
  })
})
