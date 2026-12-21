/**
 * nex store search and nex store validate, run in process with core replaced: nothing here contacts an instance
 * or reads a credential. The results are core's shapes: searchApplications returns the array of applications,
 * validateBatchDefinition returns a BatchValidationResult.
 *
 * stdout is what the commands wrote through console.log, which is where oclif's this.log ends up and where these
 * two commands print their JSON document themselves.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { ApplicationDetailModel, BatchValidationResult, ServiceNowInstance, StoreAppSearchOptions } from '@sonisoft/now-sdk-ext-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

import { A, B, batchValidation, C, storeApp, validatedApp } from '../../services/app-store.fixtures.js'

const searchApplications = jest.fn<(options: StoreAppSearchOptions) => Promise<ApplicationDetailModel[]>>()
const validateBatchDefinition = jest.fn<(definitionPath: string) => Promise<BatchValidationResult>>()

jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  ApplicationManager: jest.fn().mockImplementation(() => ({ searchApplications, validateBatchDefinition })),
  isPolicyRefusal: () => false,
}))
// The real base of every command; only the credential and the instance are left out.
const { NexCommand } = await import('../../../src/common/nex-command.js')
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends NexCommand {
    static enableJsonFlag = true
    _logger = { error: jest.fn() }
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    protected checkInput(): void {}
    async init(): Promise<void> {
      await super.init()
      const ctor = this.constructor as typeof Command
      this.flags = (await this.parse({ enableJsonFlag: ctor.enableJsonFlag, flags: ctor.flags, strict: true })).flags
      this.checkInput()
    }

    async run(): Promise<unknown> { return undefined }
  },
}))
const { Search } = await import('../../../src/commands/store/search.js')
const { Validate } = await import('../../../src/commands/store/validate.js')

type Runnable = { run(argv: string[]): Promise<unknown> }
let written: string[]
let work: string
let file: string

async function run(command: Runnable, argv: string[]): Promise<{ error?: Error; stdout: string }> {
  const { error } = await captureOutput(async () => command.run(argv))
  return { error, stdout: written.join('\n') }
}

const apps = [
  storeApp(),
  storeApp({ isInstalled: true, isInstalledAndUpdateAvailable: true, latest_version: '2.0.0', name: 'Asset Tools', scope: 'sn_asset_tools', sys_id: B, vendor: 'Acme', version: '1.4.0' }),
]
const validation = batchValidation([
  validatedApp(),
  validatedApp({ id: B, installed_version: '1.4.0', isUpdateAvailable: true, isVersionMatch: false, name: 'Asset Tools', needsAction: true, requested_version: '2.0.0', validationStatus: 'update_needed' }),
  { error: 'Application not found on instance', id: C, isInstalled: false, isUpdateAvailable: false, isVersionMatch: false, needsAction: true, requested_version: '1.0.0', validationStatus: 'not_installed' },
])

beforeEach(() => {
  jest.clearAllMocks()
  written = []
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { written.push(args.join(' ')) })
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-store-unit-'))
  file = path.join(work, 'batch.json')
  fs.writeFileSync(file, JSON.stringify({ name: 'Release 5', packages: [{ id: A, requested_version: '4.2.1', type: 'application' }] }))
  searchApplications.mockResolvedValue(apps)
  validateBatchDefinition.mockResolvedValue(validation)
})

afterEach(() => {
  jest.restoreAllMocks()
  fs.rmSync(work, { force: true, recursive: true })
  process.exitCode = undefined
})

describe('nex store search', () => {
  it('lists the applications core returned; it used to print "No results returned from store search."', async () => {
    const { error, stdout } = await run(Search, ['--term', 'ITSM'])
    expect(error).toBeUndefined()
    expect(searchApplications).toHaveBeenCalledWith({ limit: 20, searchKey: 'ITSM', tabContext: 'available_for_you' })
    const rule = '─'.repeat(80)
    expect(stdout.split('\n')).toEqual([
      'Searching store applications (tab: available_for_you)...',
      'Search term: ITSM',
      '', '=== Store Search Results ===',
      'Found 2 application(s)',
      rule,
      '1. ITSM Virtual Agent',
      '   Scope:      sn_itsm_va',
      '   Version:    4.2.1',
      '   Installed:  No',
      '   Vendor:     ServiceNow',
      `   Sys ID:     ${A}`,
      rule,
      '2. Asset Tools',
      '   Scope:      sn_asset_tools',
      '   Version:    1.4.0',
      '   Latest:     2.0.0',
      '   Installed:  Yes',
      '   Vendor:     Acme',
      `   Sys ID:     ${B}`,
      rule,
      '', 'Total: 2 application(s)',
    ])
  })

  it('says so when the tab has no application', async () => {
    searchApplications.mockResolvedValue([])
    const { stdout } = await run(Search, ['--tab', 'updates'])
    expect(stdout).toContain('Found 0 application(s)')
    expect(stdout).toContain('No applications found matching the search criteria.')
    expect(stdout).not.toContain('No results returned')
  })

  it('--json is still one JSON document: the array core returned', async () => {
    const { error, stdout } = await run(Search, ['--tab', 'installed', '--limit', '5', '--json'])
    expect(error).toBeUndefined()
    expect(JSON.parse(stdout)).toEqual(apps)
    expect(searchApplications).toHaveBeenCalledWith({ limit: 5, searchKey: undefined, tabContext: 'installed' })
  })
})

describe('nex store validate', () => {
  it('reports what core returned: valid or not, the counts and each application', async () => {
    const { error, stdout } = await run(Validate, ['--file', file])
    expect(error).toBeUndefined()
    expect(validateBatchDefinition).toHaveBeenCalledWith(file)
    const rule = '─'.repeat(60)
    expect(stdout.split('\n')).toEqual([
      `Validating batch definition file: ${file}...`,
      '', '=== Validation Result ===',
      rule,
      '  Valid:               Yes',
      '  Applications:        3',
      '  Already valid:       1',
      '  Needs installation:  1',
      '  Needs upgrade:       1',
      '  Errors:              0',
      rule,
      '  1. ITSM Virtual Agent',
      `     Sys ID:     ${A}`,
      '     Status:     valid',
      '     Requested:  4.2.1',
      '     Installed:  4.2.1',
      '  2. Asset Tools',
      `     Sys ID:     ${B}`,
      '     Status:     update_needed',
      '     Requested:  2.0.0',
      '     Installed:  1.4.0',
      `  3. ${C}`,
      '     Status:     not_installed',
      '     Requested:  1.0.0',
      '     Installed:  No',
      '     Error:      Application not found on instance',
      rule,
      'Validation passed: no application reported an error.',
    ])
  })

  it('reports a batch as not valid when an application could not be checked', async () => {
    validateBatchDefinition.mockResolvedValue(batchValidation([
      validatedApp(),
      { error: 'Request failed with status code 403', id: B, isInstalled: false, isUpdateAvailable: false, isVersionMatch: false, needsAction: false, requested_version: '2.0.0', validationStatus: 'error' },
    ]))
    const { stdout } = await run(Validate, ['--file', file])
    expect(stdout).toContain('  Valid:               No')
    expect(stdout).toContain('  Errors:              1')
    expect(stdout).toContain('Validation failed: 1 application(s) could not be checked.')
  })

  it('--json is still one JSON document: the result core returned', async () => {
    const { error, stdout } = await run(Validate, ['--file', file, '--json'])
    expect(error).toBeUndefined()
    expect(JSON.parse(stdout)).toEqual(validation)
  })
})
