/** The wrapper agent probes run nex through: what it refuses, and what it leaves behind. A stub stands in for nex. */
import {afterEach, beforeEach, describe, expect, it} from '@jest/globals'
import {spawnSync} from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

const SCRIPT = path.join(process.cwd(), 'scripts', 'agent-eval', 'sandbox.sh')
let dir: string
let trace: string
const run = (...args: string[]) => spawnSync('bash', [SCRIPT, ...args], {
  encoding: 'utf8', env: {...process.env, NEX_EVAL_BIN: path.join(dir, 'bin', 'run.js'), NEX_EVAL_TRACE: trace, TMPDIR: path.join(dir, 'tmp')},
})
const started = (): boolean => fs.existsSync(path.join(dir, 'started'))
const traced = (): Array<{argv: string[]; exit: number; outcome: string}> => fs.readFileSync(trace, 'utf8').trim().split('\n').map(line => JSON.parse(line))

describe('scripts/agent-eval/sandbox.sh', () => {
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-sandbox-'))
    trace = path.join(dir, 'trace.jsonl')
    fs.mkdirSync(path.join(dir, 'bin'))
    fs.mkdirSync(path.join(dir, 'tmp'))
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}')
    fs.copyFileSync(path.join(process.cwd(), 'bin', 'argv-secrets.js'), path.join(dir, 'bin', 'argv-secrets.js'))
    fs.writeFileSync(path.join(dir, 'bin', 'run.js'), `import fs from 'node:fs'
fs.writeFileSync(${JSON.stringify(path.join(dir, 'started'))}, process.env.SN_CRED_STORE_PATH + ' ' + process.env.NEX_POLICY_DENY)
console.log('ran')
process.exitCode = process.argv.includes('--fail') ? 1 : Number(process.argv[2]) || 0`)
  })
  afterEach(() => fs.rmSync(dir, {force: true, recursive: true}))

  it.each([['auth', 'import', '--from', 'now-sdk'], ['auth:import', '--from', 'now-sdk'], ['auth', 'add', 'dev1'], ['auth:open'], ['auth', 'import', '--from', 'now-sdk', '--help', 'x']])(
    'refuses %s %s without starting nex', (...args) => {
      const result = run(...args)
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('is not available in this sandbox')
      expect(started()).toBe(false)
      expect(traced()[0].outcome).toBe('refused-by-sandbox')
    })

  it('records exit outcomes without guessing from output or treating every failure as usage', () => {
    for (const code of [0, 1, 2, 3, 4, 9]) expect(run(String(code)).status).toBe(code)
    expect(traced().map(row => row.outcome)).toEqual(['ok', 'failed', 'usage-error', 'auth-error', 'policy-denied', 'failed'])
  })

  it('never accepts an extra argument before colon-form help or logs an auth suffix', () => {
    expect(run('auth:import', 'SENTINEL', '--help').status).toBe(1)
    expect(run('auth', 'add=SENTINEL').status).toBe(1)
    expect(started()).toBe(false)
    expect(fs.readFileSync(trace, 'utf8')).not.toContain('SENTINEL')
  })

  it('serves the help of a refused command, and any other command, with a throwaway store it removes', () => {
    expect(run('auth', 'import', '--help').stdout).toBe('ran\n')
    expect(run('schema', 'incident').status).toBe(0)
    expect(fs.readFileSync(path.join(dir, 'started'), 'utf8')).toMatch(/credentials\.json write,execute$/)
    expect(traced().map(line => line.argv)).toEqual([['auth', 'import', '--help'], ['schema', 'incident']])
    expect(fs.readdirSync(path.join(dir, 'tmp'))).toEqual([])
  })

  it.each([[['auth', 'add', 'dev1', '--password=SENTINEL']], [['auth', 'add', 'dev1', '--password', 'SENTINEL']], [['query', 'incident', '--password=SENTINEL', '--fail']]])(
    'never writes a secret to the trace: %j', args => {
      run(...args)
      expect(fs.readFileSync(trace, 'utf8')).not.toContain('SENTINEL')
    })
})
