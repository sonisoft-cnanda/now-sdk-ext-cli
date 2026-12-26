import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { captureOutput } from '@oclif/test'
import type { ExportRecordOptions, ExportRecordResult, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const exportRecord = jest.fn<(options: ExportRecordOptions) => Promise<ExportRecordResult>>()

// unstable_mockModule, not jest.mock: this suite is ESM, and jest.mock does not intercept ESM imports.
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  isPolicyRefusal: () => false,
  XMLRecordManager: jest.fn().mockImplementation(() => ({ exportRecord })),
}))
// The real base of every command, so that an error leaves with the exit code nex gives it.
const { NexCommand } = await import('../../../src/common/nex-command.js')
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends NexCommand {
    static enableJsonFlag = true
    _logger = { error: jest.fn() }
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    async run(): Promise<void> {}
  },
}))
const { XmlExport } = await import('../../../src/commands/xml/export.js')

const SYS_ID = 'a'.repeat(32)
const XML = '<?xml version="1.0" encoding="UTF-8"?>\n'
  + '<unload unload_date="2026-01-05 10:00:00">\n'
  + `<sys_script_include action="INSERT_OR_UPDATE"><name>IncidentUtils</name><sys_id>${SYS_ID}</sys_id></sys_script_include>\n`
  + '</unload>'
// Core's ExportRecordResult (XMLRecordModels.d.ts).
const exported: ExportRecordResult = { sysId: SYS_ID, table: 'sys_script_include', unloadDate: '2026-01-05 10:00:00', xml: XML }
const ARGV = ['--table', 'sys_script_include', '--sys-id', SYS_ID]

let stdout: string[]
let stderr: string[]
let directory: string

beforeEach(() => {
  jest.clearAllMocks()
  stdout = []
  stderr = []
  // oclif's this.log() ends in console.log and this.logToStderr() in console.error; the XML and the JSON
  // document go through console.log. These two are stdout and stderr.
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { stdout.push(args.map(String).join(' ')) })
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { stderr.push(args.map(String).join(' ')) })
  exportRecord.mockResolvedValue(exported)
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-xml-export-'))
})

afterEach(() => {
  jest.restoreAllMocks()
  fs.rmSync(directory, { force: true, recursive: true })
  // oclif sets process.exitCode on error; a leftover value would fail the jest run.
  process.exitCode = undefined
})

describe('nex xml export', () => {
  it('writes the XML document to stdout and nothing else, so that > record.xml is a file that parses', async () => {
    const { error } = await captureOutput(async () => XmlExport.run(ARGV))
    expect(error).toBeUndefined()
    expect(exportRecord).toHaveBeenCalledWith({ sysId: SYS_ID, table: 'sys_script_include' })
    // What a redirect captures: console.log ends each call with a newline.
    const captured = stdout.map(line => `${line}\n`).join('')
    expect(captured).toBe(`${XML}\n`)
    // The XML declaration is only valid as the first characters of the document.
    expect(captured.startsWith('<?xml')).toBe(true)
  })

  it('puts the progress line and the summary on stderr', async () => {
    await captureOutput(async () => XmlExport.run(ARGV))
    const text = stderr.join('\n')
    expect(text).toContain(`Exporting record ${SYS_ID} from table 'sys_script_include'...`)
    expect(text).toContain('XML Export')
    expect(text).toContain('Table:        sys_script_include')
    expect(text).toContain(`Sys ID:       ${SYS_ID}`)
    expect(text).toContain('Unload Date:  2026-01-05 10:00:00')
    expect(text).not.toContain('<?xml')
  })

  it('with --output writes the XML to the file and prints the summary, not the XML, on stdout', async () => {
    const file = path.join(directory, 'record.xml')
    const { error } = await captureOutput(async () => XmlExport.run([...ARGV, '--output', file]))
    expect(error).toBeUndefined()
    expect(fs.readFileSync(file, 'utf8')).toBe(XML)
    const text = stdout.join('\n')
    expect(text).toContain(`XML written to ${file}`)
    expect(text).toContain(`Written to:   ${file}`)
    expect(text).not.toContain('<?xml')
    expect(stderr.join('\n')).toContain('Exporting record')
  })

  it.each(['--json', '-j'])('prints one JSON document and no progress line with %s', async flag => {
    const { error } = await captureOutput(async () => XmlExport.run([...ARGV, flag]))
    expect(error).toBeUndefined()
    expect(stdout).toHaveLength(1)
    expect(JSON.parse(stdout[0])).toEqual({ sysId: SYS_ID, table: 'sys_script_include', unloadDate: '2026-01-05 10:00:00', xml: XML })
    expect(stderr).toEqual([])
  })

  it('prints nothing on stdout and exits 1 when the export fails', async () => {
    exportRecord.mockRejectedValue(new Error(`Failed to export record sys_script_include/${SYS_ID}. Status: 404`))
    const { error } = await captureOutput(async () => XmlExport.run(ARGV))
    expect(error?.message).toContain('Status: 404')
    expect((error as { oclif?: { exit?: number } }).oclif?.exit).toBe(1)
    expect(stdout).toEqual([])
  })
})
