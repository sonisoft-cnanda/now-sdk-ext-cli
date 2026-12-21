/**
 * Command lines that cannot work exit 2, through the real binary, with no credential anywhere.
 *
 * Every case runs against an empty, throwaway credential store. Each line here is one its command refuses, so
 * none of them goes further than the check; a line that was accepted would stop at "no credential" (exit 3).
 * Before these checks ran ahead of the credential, the same lines exited 1 on an instance: seen there for
 * nex metadata delete and nex metadata column remove with a confirmation that does not match.
 */

import {afterAll, beforeAll, describe, expect, it} from '@jest/globals'
import {execFile} from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {promisify} from 'node:util'

const execFileAsync = promisify(execFile)
const REPO = process.cwd()
const RUN = path.join(REPO, 'bin', 'run.js')
const BUILT = fs.existsSync(path.join(REPO, 'dist', 'commands'))
const ID = '0123456789abcdef0123456789abcdef'
const OTHER = 'fedcba9876543210fedcba9876543210'
let home: string

async function nex(args: string[]): Promise<{code: number; stderr: string; stdout: string}> {
  const env: NodeJS.ProcessEnv = {...process.env, SN_CRED_STORE: 'file', SN_CRED_STORE_PATH: path.join(home, 'credentials.json'), SN_SDK_CREDENTIALS_DIR: path.join(home, 'sdk'), XDG_CONFIG_HOME: home}
  delete env.NODE_ENV
  for (const key of Object.keys(env)) if (key.startsWith('JEST_') || key === 'SN_INSTANCE_ALIAS') delete env[key]
  try {
    const {stderr, stdout} = await execFileAsync(process.execPath, [RUN, ...args], {env, timeout: 60_000})
    return {code: 0, stderr, stdout}
  } catch (error) {
    const failure = error as {code?: number; stderr?: string; stdout?: string}
    return {code: failure.code ?? -1, stderr: failure.stderr ?? '', stdout: failure.stdout ?? ''}
  }
}

/** oclif wraps a long line and marks each continuation; read the message as one sentence. */
const flat = (text: string): string => text.replaceAll(/\s*›\s*/g, ' ').replaceAll(/\s+/g, ' ')

const maybe = BUILT ? describe : describe.skip

// [the command line, what the error says]
const refused: Array<[string, string]> = [
  [`transaction kill --transaction-id ${ID}`, 'Refusing to submit a transaction kill request without --confirm'],
  ['transaction kill --transaction-id zzz --confirm', '--transaction-id must be exactly 32 hexadecimal characters'],
  ['transaction list --limit 0', '--limit must be a positive integer; it was 0'],
  ['transaction list --timeout-ms -1', '--timeout-ms must be a non-negative integer; it was -1'],
  // The child has no terminal.
  ['flow debug --flow x_app.my_flow', 'nex flow debug needs a terminal'],
  ['workflow publish', 'pass --workflow <name or sys_id>, or --version-id <draft version sys_id>'],
  ['workflow discard', 'pass the workflow name or sys_id as the argument, or --version <draft version sys_id>'],
  ['workflow show', 'Name the workflow: pass its name or sys_id as the argument, or --version'],
  ['workflow outline', 'Name the workflow: pass its name or sys_id as the argument, or --file'],
  ['workflow activity update --workflow Laptop --activity Approve', 'Nothing to change: pass at least one of --var, --vars-file, --rename, --stage, --input, --x and --y'],
  ['workflow condition update --workflow Laptop --activity Approve --exit Rejected', 'Nothing to change: pass at least one of --condition, --rename and --order'],
  ['workflow activity update --activity Approve --rename Approval', 'pass --workflow <name or sys_id>, or --version <draft version sys_id>'],
  ['workflow definitions Timer --category Timers', '--category filters the list of types; it does not apply when one type ("Timer") is described'],
  ['workflow definitions --usage', '--script and --usage need an activity type'],
  [`metadata delete --table sys_script_include --sys-id ${ID} --scope x_acme --confirm-table sys_script_include --confirm-sys-id ${OTHER}`,
    'Delete confirmation must match --table and --sys-id exactly'],
  [`metadata column remove --table incident --column u_root_cause --confirm incident.u_rootcause --scope global --update-set ${ID}`,
    '--confirm must name the table and column being removed, as <table>.<column>'],
  [`metadata column remove --table incident --column u_root_cause --confirm incident.u_root_cause --update-set ${ID}`, 'Supply exactly one of --scope and --scope-id'],
  [`metadata layout set --section ${ID} --scope global --update-set ${ID}`, 'Supply the whole layout as field names'],
  ['metadata choice get incident x;y', '--column has an invalid identifier'],
  [`acl delete ${ID} --confirm ${OTHER} --scope x_acme`, '--confirm must repeat the ACL\'s sys_id exactly'],
  [`acl add-role ${ID} itil`, 'Supply exactly one of --scope and --scope-id'],
  [`acl update ${ID} --scope x_acme`, 'Pass at least one change'],
  ['acl list', 'Pass at least one of --table, --name, --scope and --scope-id'],
]

maybe('command lines that cannot work, before any credential', () => {
  beforeAll(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-usage-')) })
  afterAll(() => { fs.rmSync(home, {force: true, recursive: true}) })

  it.each(refused)('nex %s exits 2 and says how to write it', async (line, message) => {
    const result = await nex(line.split(' '))
    const stderr = flat(result.stderr)
    expect(stderr).toContain(message)
    expect(result.code).toBe(2)
    expect(result.stderr).not.toMatch(/credential/i)
    // One error, and no log line ahead of it.
    expect(result.stderr).not.toMatch(/^\d{4}-\d{2}-\d{2} /m)
  })

  // flow debug has no --json output.
  it.each(refused.filter(([line]) => !line.startsWith('flow debug')))('nex %s --json exits 2 with one error document', async (line, message) => {
    const result = await nex([...line.split(' '), '--json'])
    expect(result.code).toBe(2)
    const document = JSON.parse(result.stdout) as {error: {message: string; oclif: {exit: number}; suggestions?: string[]}}
    expect(document.error.message).toContain(message)
    expect(document.error.oclif.exit).toBe(2)
  })

  it('a metadata or ACL usage error carries the command\'s usage line', async () => {
    const metadata = flat((await nex(['metadata', 'column', 'remove', '--table', 'incident', '--column', 'u_root_cause', '--confirm', 'nope', '--scope', 'global', '--update-set', ID])).stderr)
    expect(metadata).toContain('Usage: nex metadata column remove --update-set <value> --column <value> --confirm <value> --table <value> [flags]')
    expect(metadata).toContain('All flags: nex metadata column remove --help')
    const acl = flat((await nex(['acl', 'delete', ID, '--confirm', OTHER, '--scope', 'x_acme'])).stderr)
    expect(acl).toContain('Usage: nex acl delete <sys_id> --confirm <value> [flags]')
  })

  describe('what can work is still accepted (it reaches the credential step, exit 3)', () => {
    // Reads only: nothing here could change an instance if a credential were found.
    it.each([
      ['transaction list --limit 5 --timeout-ms 1000'],
      ['workflow show Laptop'],
      ['workflow definitions Timer --script'],
      ['workflow definitions --category Timers --core-only'],
      ['acl list incident'],
      [`acl show ${ID}`],
      ['metadata list-layout get --table incident --view ess'],
    ])('nex %s', async line => {
      const result = await nex(line.split(' '))
      expect(result.stderr).toMatch(/credential/i)
      expect(result.code).toBe(3)
    })
  })
})
