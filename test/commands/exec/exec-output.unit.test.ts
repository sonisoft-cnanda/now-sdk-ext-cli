import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { captureOutput } from '@oclif/test'
import type { BackgroundScriptExecutionResult } from '@sonisoft/now-sdk-ext-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const mockExecuteScript = jest.fn<(script: string, scope: string, instance: unknown) => Promise<BackgroundScriptExecutionResult>>()

// The output lines are core's own class, so the command reads `line` as it does on a real result.
const { ScriptExecutionOutputLine } = await import('@sonisoft/now-sdk-ext-core')

// unstable_mockModule, not jest.mock: this suite is ESM, and jest.mock does not
// intercept ESM imports — the command would talk to the real core instead.
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  resolveSessionCredentials: async (alias: string) => (await import('@servicenow/sdk-cli/dist/auth/index.js')).getCredentials(alias),
  BackgroundScriptExecutor: jest.fn().mockImplementation(() => ({
    executeScript: mockExecuteScript,
  })),
  Logger: jest.fn().mockImplementation(() => ({
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    trace: jest.fn(),
  })),
  // Everything AuthenticatedCommand.init() and common/policy.ts reach for.
  ALLOW_ENV: 'NEX_POLICY_ALLOW',
  DENY_ENV: 'NEX_POLICY_DENY',
  allowFromEnvironment: jest.fn<any>().mockReturnValue(undefined),
  configureLogging: jest.fn(),
  redactValue: jest.fn((value: unknown) => value),
  denyFromEnvironment: jest.fn<any>().mockReturnValue(undefined),
  denyLayer: jest.fn<any>().mockReturnValue({ name: 'test-deny' }),
  flushLogs: jest.fn<any>().mockResolvedValue(undefined),
  grantLayer: jest.fn<any>().mockReturnValue({ name: 'test-grant' }),
  installPolicy: jest.fn(),
  isPolicyRefusal: jest.fn<any>().mockReturnValue(false),
  setRemediationWriter: jest.fn(),
  NowStringUtil: {
    isStringEmpty(str: string | null | undefined): boolean {
      return !str || str.trim().length === 0
    },
  },
  ServiceNowInstance: jest.fn().mockImplementation(() => ({
    getHost: jest.fn().mockReturnValue('https://test.service-now.com'),
    getUserName: jest.fn().mockReturnValue('test-user'),
  })),
}))

jest.unstable_mockModule('@servicenow/sdk-cli/dist/auth/index.js', () => ({
  getCredentials: jest.fn<any>().mockResolvedValue({
    instanceUrl: 'https://test.service-now.com',
    password: 'test-password',
    type: 'basic',
    username: 'test-user',
  }),
}))

// Loaded after the mocks are registered. Run as a class, not via runCommand(), which
// would load the built command from dist/ and escape these mocks.
const { Exec } = await import('../../../src/commands/exec/index.js')
const ROOT = process.cwd()

const LINES = ['*** Script: Open incidents: 42', '*** Script: Done']
// Core's BackgroundScriptExecutionResult (BackgroundScriptExecutor.d.ts).
const executed: BackgroundScriptExecutionResult = {
  affectedRecords: '',
  consoleResult: LINES,
  output: LINES,
  raw: '<HTML><BODY><PRE>*** Script: Open incidents: 42<BR/>*** Script: Done<BR/></PRE></BODY></HTML>',
  rawResult: '*** Script: Open incidents: 42\n*** Script: Done\n',
  result: '*** Script: Open incidents: 42\n*** Script: Done\n',
  scriptResults: LINES.map(line => new ScriptExecutionOutputLine(line).asScriptLine()),
}

describe('exec - a script file: stdout is the output of the script', () => {
  let scriptFile: string
  let stdout: string[]
  let stderr: string[]

  beforeEach(() => {
    jest.clearAllMocks()
    scriptFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nex-exec-output-')), 'report.js')
    fs.writeFileSync(scriptFile, 'gs.print("Open incidents: " + {count});')
    stdout = []
    stderr = []
    // oclif's this.log() ends in console.log and this.logToStderr() in console.error; the command prints the
    // lines of the script through console.log. These two are stdout and stderr.
    jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { stdout.push(args.map(String).join(' ')) })
    jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { stderr.push(args.map(String).join(' ')) })
    mockExecuteScript.mockResolvedValue(executed)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    fs.rmSync(path.dirname(scriptFile), { force: true, recursive: true })
    // oclif sets process.exitCode on error; a leftover value would fail the jest run.
    process.exitCode = undefined
  })

  it('writes only the lines of the script to stdout, as the instance returned them', async () => {
    const { error } = await captureOutput(async () => Exec.run(['global', scriptFile, '--auth', 'qa'], ROOT))

    expect(error).toBeUndefined()
    // What `> report.txt` captures.
    expect(stdout).toEqual(LINES)
    expect(mockExecuteScript).toHaveBeenCalledWith('gs.print("Open incidents: " + {count});', 'global', expect.anything(), expect.anything())
  })

  it('puts the progress lines on stderr, once each', async () => {
    await captureOutput(async () => Exec.run(['global', scriptFile, '--auth', 'qa'], ROOT))

    expect(stderr).toEqual([`Executing script from file: ${scriptFile}`, 'Scope: global'])
  })

  it('does not print a Params line when --params is absent', async () => {
    await captureOutput(async () => Exec.run(['global', scriptFile, '--auth', 'qa'], ROOT))

    const everything = [...stdout, ...stderr].join('\n')
    expect(everything).not.toContain('Params')
    expect(everything).not.toContain('undefined')
  })

  it('names the parameters on stderr when --params is given, and still sends them into the script', async () => {
    const { error } = await captureOutput(async () => Exec.run(['x_my_app', scriptFile, '--params', '{"count":"42"}', '--auth', 'qa'], ROOT))

    expect(error).toBeUndefined()
    expect(stderr).toEqual([`Executing script from file: ${scriptFile}`, 'Scope: x_my_app', 'Params: {"count":"42"}'])
    expect(stdout).toEqual(LINES)
    expect(mockExecuteScript).toHaveBeenCalledWith('gs.print("Open incidents: " + 42);', 'x_my_app', expect.anything(), expect.anything())
  })

  it('leaves the progress lines out under --json, and prints the lines of the script as text', async () => {
    const { error } = await captureOutput(async () => Exec.run(['global', scriptFile, '--auth', 'qa', '--json'], ROOT))

    expect(error).toBeUndefined()
    expect(stdout).toEqual(LINES)
    expect(stderr).toEqual([])
  })

  it('still refuses to start the REPL without a terminal, as a usage error, before a credential is read', async () => {
    const { getCredentials } = await import('@servicenow/sdk-cli/dist/auth/index.js')
    const stdin = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY')
    Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: false })
    try {
      const { error } = await captureOutput(async () => Exec.run(['global', '--auth', 'qa'], ROOT))

      expect(error?.message).toContain('needs a script file')
      expect((error as { oclif?: { exit?: number } }).oclif?.exit).toBe(2)
      expect(getCredentials).not.toHaveBeenCalled()
      expect(mockExecuteScript).not.toHaveBeenCalled()
      expect(stdout).toEqual([])
    } finally {
      if (stdin) Object.defineProperty(process.stdin, 'isTTY', stdin)
      else delete (process.stdin as { isTTY?: boolean }).isTTY
    }
  })

  it('writes nothing to stdout when the script could not be run', async () => {
    mockExecuteScript.mockRejectedValue(new Error('Error executing script: Status 500'))

    const { error } = await captureOutput(async () => Exec.run(['global', scriptFile, '--auth', 'qa'], ROOT))

    expect(error?.message).toContain('Status 500')
    expect(stdout).toEqual([])
  })
})
