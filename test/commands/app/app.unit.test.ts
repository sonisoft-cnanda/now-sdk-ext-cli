/**
 * The app commands, run in process with core replaced: nothing here contacts an instance or reads a credential.
 *
 * stdout is what the commands wrote through console.log, which is where oclif's this.log and this.logJson end
 * up. this.log is left real, so that "silent under --json" is what is tested and not assumed.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { AppRepoInstallRequest, AppRepoInstallResponse, AppRepoOperationResult, CompanyApplication, CompanyApplicationsResponse, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

import { A, B, companyApp, companyAppsResponse, repoInstallResult, repoInstallStarted } from '../../services/app-store.fixtures.js'

const getCompanyApplications = jest.fn<() => Promise<CompanyApplicationsResponse>>()
const getCompanyApplicationByScope = jest.fn<(scope: string) => Promise<CompanyApplication | null>>()
const installFromAppRepo = jest.fn<(request: AppRepoInstallRequest) => Promise<AppRepoInstallResponse>>()
const installFromAppRepoAndWait = jest.fn<(request: AppRepoInstallRequest, poll?: number, timeout?: number) => Promise<AppRepoOperationResult>>()
const installBatch = jest.fn<(definition: object) => Promise<boolean>>()
const changeApplication = jest.fn<() => Promise<boolean>>()
const uninstall = jest.fn<() => Promise<boolean>>()
const Application = jest.fn().mockImplementation(() => ({ changeApplication, uninstall }))
const ApplicationManager = jest.fn().mockImplementation(() => ({ installBatchDefinition: installBatch }))

jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  Application,
  ApplicationManager,
  AppRepoApplication: jest.fn().mockImplementation(() => ({ installFromAppRepo, installFromAppRepoAndWait })),
  CompanyApplications: jest.fn().mockImplementation(() => ({ getCompanyApplicationByScope, getCompanyApplications })),
  isPolicyRefusal: () => false,
  // As core has it.
  NowStringUtil: { isStringEmpty: (value: unknown) => !(value !== undefined && value !== null && value !== '' && `${value}`.trim() !== '') },
}))
// The real base of every command, for its exit codes and for -j; only the credential and the instance are left out.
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
      // As AuthenticatedCommand does: after the parse, before a credential is looked for.
      this.checkInput()
    }

    async run(): Promise<unknown> { return undefined }
  },
}))
const { App } = await import('../../../src/commands/app/index.js')
const { Install } = await import('../../../src/commands/app/install.js')
const { RepoInstall } = await import('../../../src/commands/app/repo-install.js')
const { RepoList } = await import('../../../src/commands/app/repo-list.js')
const { Uninstall } = await import('../../../src/commands/app/uninstall.js')

type Runnable = { run(argv: string[]): Promise<unknown> }
let written: string[]
let work: string
const exitOf = (error: Error | undefined): number | undefined => (error as undefined | { oclif?: { exit?: number } })?.oclif?.exit
const suggestionsOf = (error: Error | undefined): string[] => (error as undefined | { suggestions?: string[] })?.suggestions ?? []

/** Run a command. `stdout` is everything it put on stdout, `error` what it failed with in text mode. */
async function run(command: Runnable, argv: string[]): Promise<{ error?: Error; stdout: string }> {
  const { error } = await captureOutput(async () => command.run(argv))
  return { error, stdout: written.join('\n') }
}

/** stdout as the one JSON document it has to be under --json: anything else on stdout makes this throw. */
function document(stdout: string): Record<string, unknown> {
  expect(stdout).not.toBe('')
  return JSON.parse(stdout) as Record<string, unknown>
}

/** Write a batch definition file and return its path. */
function definition(content: unknown, name = 'apps.json'): string {
  const file = path.join(work, name)
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content))
  return file
}

const installed = companyApp({ isInstalled: true, name: 'Asset Tools', version: '2.0.0' })
const available = companyApp({ name: 'Fleet', scope: 'x_acme_fleet', short_description: '', sys_id: B, versions: [] })
const blocked = companyApp({ can_install_or_upgrade: false, name: 'Legacy', scope: 'x_acme_legacy', sys_id: 'c'.repeat(32) })
// Core's BatchInstallation: a name and packages of {id, type, requested_version, ...}.
const BATCH = {
  name: 'Release 5',
  packages: [
    { id: A, load_demo_data: false, notes: 'core app', requested_customization_version: '1.0.2', requested_version: '2.1.0', type: 'application' },
    { id: B, requested_version: '1.4.0', type: 'application' },
  ],
}

beforeEach(() => {
  jest.clearAllMocks()
  written = []
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { written.push(args.join(' ')) })
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-app-unit-'))
  getCompanyApplications.mockResolvedValue(companyAppsResponse([installed, available, blocked]))
  getCompanyApplicationByScope.mockResolvedValue(available)
  installFromAppRepo.mockResolvedValue(repoInstallStarted())
  installFromAppRepoAndWait.mockResolvedValue(repoInstallResult())
  installBatch.mockResolvedValue(true)
  changeApplication.mockResolvedValue(true)
  uninstall.mockResolvedValue(true)
})

afterEach(() => {
  jest.restoreAllMocks()
  fs.rmSync(work, { force: true, recursive: true })
  // oclif leaves the exit code of a failed command on the process.
  process.exitCode = undefined
})

describe('nex app repo-list', () => {
  const entry = (app: CompanyApplication) => ({
    available_versions: app.versions.length, can_install_or_upgrade: app.can_install_or_upgrade, current_version: app.version || null,
    dependencies: app.dependencies || null, isInstalled: app.isInstalled, latest_version: app.latest_version, name: app.name,
    scope: app.scope, short_description: app.short_description, sys_id: app.sys_id, vendor: app.vendor,
  })

  it('--json puts one JSON document on stdout, and nothing else', async () => {
    const { error, stdout } = await run(RepoList, ['--json'])
    expect(error).toBeUndefined()
    expect(document(stdout)).toEqual({ applications: [entry(installed), entry(available), entry(blocked)], processingTime: 150, total: 3 })
  })

  it('-j is --json', async () => {
    const { stdout } = await run(RepoList, ['-j'])
    expect(document(stdout).total).toBe(3)
  })

  it('--json returns the applications the filter kept', async () => {
    expect(document((await run(RepoList, ['--installed', '--json'])).stdout)).toEqual({ applications: [entry(installed)], processingTime: 150, total: 1 })
    written = []
    expect(document((await run(RepoList, ['--installable', '--json'])).stdout)).toEqual({ applications: [entry(available)], processingTime: 150, total: 1 })
  })

  it('the text output is what it was', async () => {
    const { error, stdout } = await run(RepoList, [])
    expect(error).toBeUndefined()
    const rule = '─'.repeat(100)
    expect(stdout.split('\n')).toEqual([
      'Fetching company repository applications...', '',
      'Found 3 application(s)',
      'Processing Time: 150ms', '',
      rule,
      '1. Asset Tools',
      '   Scope:           x_acme_assets',
      `   Sys ID:          ${A}`,
      '   Vendor:          Acme',
      '   Latest Version:  2.1.0',
      '   Installed:       Yes (v2.0.0)',
      '   Can Install:     Yes',
      '   Description:     Tools for asset managers',
      '   Available Versions: 3',
      '   Recent Versions:',
      '     - v2.1.0 (2025-06-01)',
      '     - v2.0.0 (2025-03-01)',
      '     - v1.0.0 (2025-01-01)',
      rule,
      '2. Fleet',
      '   Scope:           x_acme_fleet',
      `   Sys ID:          ${B}`,
      '   Vendor:          Acme',
      '   Latest Version:  2.1.0',
      '   Installed:       No',
      '   Can Install:     Yes',
      '   Available Versions: 0',
      rule,
      '3. Legacy',
      '   Scope:           x_acme_legacy',
      `   Sys ID:          ${'c'.repeat(32)}`,
      '   Vendor:          Acme',
      '   Latest Version:  2.1.0',
      '   Installed:       No',
      '   Can Install:     No',
      '   Description:     Tools for asset managers',
      '   Available Versions: 3',
      '   Recent Versions:',
      '     - v2.1.0 (2025-06-01)',
      '     - v2.0.0 (2025-03-01)',
      '     - v1.0.0 (2025-01-01)',
      rule,
      '', 'Total: 3 application(s)',
      '', 'Summary:',
      '  Installed:   1',
      '  Installable: 1',
      '  Other:       1',
    ])
  })

  it('a failed read is an error, and under --json the one document on stdout', async () => {
    getCompanyApplications.mockRejectedValue(new Error('Request failed with status code 403'))
    const text = await run(RepoList, [])
    expect(text.error?.message).toBe('Request failed with status code 403')
    expect(exitOf(text.error)).toBe(1)
    written = []
    const json = await run(RepoList, ['--json'])
    expect((document(json.stdout).error as { message: string }).message).toBe('Request failed with status code 403')
  })
})

describe('nex app uninstall', () => {
  const ARGS = ['--applicationId', A, '--scope', 'x_acme_assets']

  it('--json puts one JSON document on stdout once the application is gone', async () => {
    const { error, stdout } = await run(Uninstall, [...ARGS, '--json'])
    expect(error).toBeUndefined()
    expect(document(stdout)).toEqual({ applicationId: A, scope: 'x_acme_assets', uninstalled: true })
    expect(Application).toHaveBeenCalledWith(expect.anything(), 'x_acme_assets', A)
    expect(changeApplication).toHaveBeenCalledTimes(1)
    expect(uninstall).toHaveBeenCalledTimes(1)
  })

  it('the text output is what it was', async () => {
    const { error, stdout } = await run(Uninstall, ARGS)
    expect(error).toBeUndefined()
    expect(stdout.split('\n')).toEqual(['App Uninstall Command Executed.', 'Uninstalling app', 'Passed checks. Uninstalling app.', 'Application uninstalled successfully.'])
  })

  it('a failed uninstall exits 1, and under --json prints the error document and no result', async () => {
    uninstall.mockRejectedValue(new Error('Uninstall worker failed'))
    const text = await run(Uninstall, ARGS)
    expect(text.error?.message).toBe('Uninstall worker failed')
    expect(exitOf(text.error)).toBe(1)
    expect(text.stdout).not.toContain('Application uninstalled successfully.')
    written = []
    const json = document((await run(Uninstall, [...ARGS, '--json'])).stdout)
    expect(json.uninstalled).toBeUndefined()
    expect((json.error as { message: string }).message).toBe('Uninstall worker failed')
    expect(process.exitCode).toBe(1)
  })
})

describe('nex app', () => {
  const ARGS = ['--uninstall', '--applicationId', A, '--scope', 'x_acme_assets']

  it('--json puts one JSON document on stdout once the application is gone', async () => {
    const { error, stdout } = await run(App, [...ARGS, '--json'])
    expect(error).toBeUndefined()
    expect(document(stdout)).toEqual({ applicationId: A, scope: 'x_acme_assets', uninstalled: true })
    expect(Application).toHaveBeenCalledWith(expect.anything(), 'x_acme_assets', A)
    expect(uninstall).toHaveBeenCalledTimes(1)
  })

  it('the text output is what it was', async () => {
    const { error, stdout } = await run(App, ARGS)
    expect(error).toBeUndefined()
    expect(stdout.split('\n')).toEqual(['App command', 'Uninstalling app', 'Passed checks. Uninstalling app.'])
  })

  it('still fails without --uninstall, and removes nothing', async () => {
    const { error } = await run(App, ['--applicationId', A, '--scope', 'x_acme_assets'])
    expect(error?.message).toBe('No action specified')
    expect(uninstall).not.toHaveBeenCalled()
  })
})

describe('nex app install', () => {
  it('without --definitionPath is a usage error that says what to pass; it used to exit 0 having done nothing', async () => {
    for (const argv of [[], ['--batch']]) {
      const { error } = await run(Install, argv)
      expect(error?.message).toContain('Missing required flag definitionPath')
      expect(exitOf(error)).toBe(2)
      // In process the command has no topic; from the binary this reads "nex app install --definitionPath ...".
      expect(suggestionsOf(error).join('\n')).toMatch(/Example: .*install --definitionPath \.\/apps-to-install\.json/)
    }

    expect(ApplicationManager).not.toHaveBeenCalled()
  })

  it('runs the batch install with --definitionPath alone: --batch is not needed', async () => {
    const file = definition(BATCH)
    const { error, stdout } = await run(Install, ['--definitionPath', file])
    expect(error).toBeUndefined()
    expect(installBatch).toHaveBeenCalledTimes(1)
    expect(installBatch).toHaveBeenCalledWith(JSON.parse(fs.readFileSync(file, 'utf8')))
    // The packages, not the literal "true" it used to print.
    expect(stdout.split('\n')).toEqual([
      'App Install Command Executed.',
      'Installing app',
      '✓ Batch install completed: 2 package(s) installed or upgraded',
      '  Batch:       Release 5',
      `  Definition:  ${file}`,
      '  Packages:',
      `    1. ${A}  application  version 2.1.0  customization version 1.0.2`,
      `    2. ${B}  application  version 1.4.0`,
    ])
  })

  it('still accepts --batch, and resolves a relative path', async () => {
    const file = definition(BATCH)
    const { error } = await run(Install, ['--batch', '--definitionPath', path.relative(process.cwd(), file)])
    expect(error).toBeUndefined()
    expect(installBatch).toHaveBeenCalledWith(JSON.parse(fs.readFileSync(file, 'utf8')))
  })

  it('--json puts one JSON document on stdout: the packages that were installed or upgraded', async () => {
    const file = definition(BATCH)
    const { error, stdout } = await run(Install, ['--definitionPath', file, '--json'])
    expect(error).toBeUndefined()
    expect(document(stdout)).toEqual({ definitionPath: file, name: 'Release 5', packages: BATCH.packages, success: true })
  })

  it('a file that does not exist is a usage error that names the path, before anything is sent', async () => {
    const missing = path.join(work, 'nope.json')
    const { error } = await run(Install, ['--definitionPath', missing])
    expect(error?.message).toBe(`The batch definition file ${missing} does not exist.`)
    expect(exitOf(error)).toBe(2)
    expect(ApplicationManager).not.toHaveBeenCalled()
  })

  it('a path that cannot be read as a file names the path', async () => {
    const { error } = await run(Install, ['--definitionPath', work])
    expect(error?.message).toBe(`The batch definition file ${work} is a directory, not a file.`)
    expect(exitOf(error)).toBe(2)
    expect(installBatch).not.toHaveBeenCalled()
  })

  it('a file that is not JSON, or has no package to install, is a usage error that names the path', async () => {
    const cases: Array<[unknown, RegExp]> = [
      ['{"name": "x", packages', /is not valid JSON/],
      [{ name: 'x' }, /has no packages to install/],
      [{ name: 'x', packages: [] }, /has no packages to install/],
      [{ applications: [{ name: 'Asset Tools', scope: 'x_acme_assets', version: '2.1.0' }] }, /has no packages to install/],
      [{ packages: [BATCH.packages[0], { requested_version: '1.0.0', type: 'application' }] }, /has no id on package 2 of 2/],
      ['null', /has no packages to install/],
    ]
    for (const [content, message] of cases) {
      const file = definition(content)
      const { error } = await run(Install, ['--definitionPath', file])
      expect(error?.message).toMatch(message)
      expect(error?.message).toContain(file)
      expect(exitOf(error)).toBe(2)
    }

    expect(installBatch).not.toHaveBeenCalled()
  })

  it('a usage error under --json is the one document on stdout, with exit code 2', async () => {
    const missing = path.join(work, 'nope.json')
    const { stdout } = await run(Install, ['--definitionPath', missing, '--json'])
    const { error } = document(stdout) as { error: { message: string; oclif: { exit: number } } }
    expect(error.message).toContain(missing)
    expect(error.oclif.exit).toBe(2)
    expect(process.exitCode).toBe(2)
  })

  it('a failed or timed-out batch exits 1 and prints no result', async () => {
    installBatch.mockRejectedValue(new Error('Batch install timed out'))
    const { error, stdout } = await run(Install, ['--definitionPath', definition(BATCH)])
    expect(error?.message).toBe('Batch install timed out')
    expect(exitOf(error)).toBe(1)
    expect(stdout).not.toContain('Batch install completed')
  })
})

describe('nex app repo-install', () => {
  const before = { installed_version: null, latest_version: '2.1.0', name: 'Fleet', scope: 'x_acme_fleet', sys_id: B }

  it('--json after a waited install is one document: outcome installed, with the version read back', async () => {
    getCompanyApplicationByScope.mockResolvedValueOnce(available).mockResolvedValueOnce({ ...available, isInstalled: true, version: '2.1.0' })
    const { error, stdout } = await run(RepoInstall, ['--scope', 'x_acme_fleet', '--json'])
    expect(error).toBeUndefined()
    expect(document(stdout)).toEqual({
      application: before, outcome: 'installed', percent_complete: 100, status_label: 'Successful', verified_version: '2.1.0', version: '2.1.0',
    })
    expect(installFromAppRepoAndWait).toHaveBeenCalledWith({ scope: 'x_acme_fleet', sys_id: B, version: '2.1.0' }, 5000, 1_800_000)
  })

  it('--json says so when the application does not show as installed afterwards', async () => {
    const { stdout } = await run(RepoInstall, ['--scope', 'x_acme_fleet', '--version', '2.0.0', '--json'])
    expect(document(stdout)).toMatchObject({ outcome: 'installed', verified_version: null, version: '2.0.0' })
  })

  it('--json with --no-wait is one document: outcome started, with the progress id', async () => {
    const { error, stdout } = await run(RepoInstall, ['--scope', 'x_acme_fleet', '--no-wait', '--json'])
    expect(error).toBeUndefined()
    expect(document(stdout)).toEqual({ application: before, outcome: 'started', percent_complete: 0, progress_id: B, status_label: 'Pending', version: '2.1.0' })
    expect(installFromAppRepoAndWait).not.toHaveBeenCalled()
  })

  it('--json for an application that is already installed is one document, and nothing is installed', async () => {
    getCompanyApplicationByScope.mockResolvedValue(installed)
    const { error, stdout } = await run(RepoInstall, ['--scope', 'x_acme_assets', '--json'])
    expect(error).toBeUndefined()
    expect(document(stdout)).toEqual({
      application: { installed_version: '2.0.0', latest_version: '2.1.0', name: 'Asset Tools', scope: 'x_acme_assets', sys_id: A },
      outcome: 'already_installed',
    })
    expect(installFromAppRepo).not.toHaveBeenCalled()
    expect(installFromAppRepoAndWait).not.toHaveBeenCalled()
  })

  it('the text output of a waited install is what it was', async () => {
    getCompanyApplicationByScope.mockResolvedValueOnce(available).mockResolvedValueOnce({ ...available, isInstalled: true, version: '2.1.0' })
    const { error, stdout } = await run(RepoInstall, ['--scope', 'x_acme_fleet'])
    expect(error).toBeUndefined()
    expect(stdout.split('\n')).toEqual([
      'App Repository Install Command Executed.', '',
      'Looking up application with scope: x_acme_fleet...',
      '✓ Found application: Fleet',
      '  Scope:          x_acme_fleet',
      `  Sys ID:         ${B}`,
      '  Latest Version: 2.1.0',
      '  Installed:      No',
      '', 'Target version: 2.1.0',
      '', 'Initiating installation from company repository...',
      'Waiting for installation to complete...',
      '(Poll interval: 5000ms, Timeout: 1800000ms)', '',
      '', '✓ Installation completed successfully!',
      '  Application:     Fleet',
      '  Scope:           x_acme_fleet',
      '  Version:         2.1.0',
      '  Final Status:    Successful',
      '  Progress:        100%',
      '', 'Verifying installation...',
      '✓ Verified: Application is now installed (version 2.1.0)',
    ])
  })

  it('a failed install exits 1, and under --json prints the error document and no result', async () => {
    installFromAppRepoAndWait.mockResolvedValue(repoInstallResult({ error: 'Dependency sn_hr_core is missing', percent_complete: 40, status: '3', status_label: 'Failed', success: false }))
    const text = await run(RepoInstall, ['--scope', 'x_acme_fleet'])
    expect(text.error?.message).toBe('Installation failed: Dependency sn_hr_core is missing')
    expect(exitOf(text.error)).toBe(1)
    written = []
    const json = document((await run(RepoInstall, ['--scope', 'x_acme_fleet', '--json'])).stdout)
    expect(json.outcome).toBeUndefined()
    expect((json.error as { message: string }).message).toBe('Installation failed: Dependency sn_hr_core is missing')
    expect(process.exitCode).toBe(1)
  })

  it('a scope the repository does not have is an error', async () => {
    getCompanyApplicationByScope.mockResolvedValue(null)
    const { error } = await run(RepoInstall, ['--scope', 'x_nope'])
    expect(error?.message).toBe(`Application with scope 'x_nope' not found in company repository`)
    expect(exitOf(error)).toBe(1)
  })
})
