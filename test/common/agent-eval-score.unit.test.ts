import {afterEach, beforeEach, describe, expect, it} from '@jest/globals'
import {execFileSync} from 'node:child_process'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const scripts = join(process.cwd(), 'scripts', 'agent-eval')
let dir: string
const score = (root = dir) => JSON.parse(execFileSync(process.execPath, [join(scripts, 'score.mjs'), root, '--json'], {encoding: 'utf8'}))
const call = (argv: string[], exit = 0, outcome?: string) => JSON.stringify({argv, exit, outcome, stdoutBytes: 10, stderrBytes: 20})

describe('agent discovery trials', () => {
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'agent-score-')) })
  afterEach(() => rmSync(dir, {force: true, recursive: true}))

  it('keeps legacy metrics while separating discovery, ordered opens and operational attempts', () => {
    writeFileSync(join(dir, 'trace-a.jsonl'), [
      call([]), call(['commands', '--search', 'columns', '--effect', 'read', '--json']),
      call(['skills', '--json']), call(['skills', '--markdown']), call(['skills', 'one', '--help']),
      call(['help', 'skills', 'one']), call(['skills', 'one', '-h']), call(['skills', 'bad'], 2),
      call(['skills', '-j', 'two']), call(['schema', 'incident'], 3, 'reached-instance'),
      call(['skills', 'one', '--json']), call(['skills', 'two']), call(['auth', 'add'], 1, 'refused-by-sandbox'),
    ].join('\n'))
    const {runs: [run], summary} = score()
    expect(run).toMatchObject({
      invocations: 13, firstCommand: 'commands --search columns --effect read --json', helpCalls: 4, helpBytes: 40,
      usageErrors: 1, discoveryCalls: 11, discoveryBytes: 110, operationalAttempts: 2, firstOperationalCommand: 'schema incident',
      guideOpened: true, guideName: 'two', guideOpens: [{invocation: 9, name: 'two'}, {invocation: 11, name: 'one'}, {invocation: 12, name: 'two'}],
    })
    expect(run.events[12]).toMatchObject({kind: 'operational', outcome: 'refused-by-sandbox'})
    expect(summary).toMatchObject({medianDiscoveryCalls: 11, medianDiscoveryBytes: 110, medianHelpBytes: 40})
  })

  it('counts version as discovery but not help-like literal arguments after the separator', () => {
    writeFileSync(join(dir, 'trace-version.jsonl'), [call(['--version']), call(['query', '--', '-h'], 2)].join('\n'))
    expect(score().runs[0]).toMatchObject({discoveryCalls: 1, firstOperationalCommand: 'query -- -h', helpCalls: 1})
  })

  it('will not reuse an old final even when its trace is missing', () => {
    writeFileSync(join(dir, 'old.final'), 'stale')
    expect(() => execFileSync('bash', [join(scripts, 'new-run.sh'), '.', 'old', process.execPath, dir], {stdio: 'pipe'})).toThrow()
  })

  it('keeps empty, missing, abandoned and damaged trials without exposing arguments or proposed answers', () => {
    execFileSync('bash', [join(scripts, 'new-run.sh'), 'arm', 'empty', process.execPath, dir])
    const arm = join(dir, 'arm')
    writeFileSync(join(arm, 'empty.final'), 'nex skills SENTINEL')
    writeFileSync(join(arm, 'missing.prompt'), 'SENTINEL')
    writeFileSync(join(arm, 'stopped.status'), 'abandoned\n')
    writeFileSync(join(arm, 'trace-stopped.jsonl'), [call(['skills', 'bad'], 2, 'usage-error'), call(['query', '--token=SENTINEL'], 1), '{SENTINEL'].join('\n'))
    const {runs, summary} = score(arm)
    expect(summary.runs).toBe(3)
    expect(runs[0]).toMatchObject({traceState: 'empty', status: 'answered', guideOpened: false, firstOperationalCommand: null})
    expect(runs[1]).toMatchObject({traceState: 'missing', status: 'no-final', invocations: 0})
    expect(runs[2]).toMatchObject({traceState: 'invalid', invalidRows: 1, status: 'abandoned', guideName: null, usageErrors: 1})
    expect(JSON.stringify(runs)).not.toContain('SENTINEL')
  })

  it.each(['missing-record', 'field-policy', 'payload-typo'])('renders only the assigned prompt and opaque path for %s', task => {
    const prompt = execFileSync(process.execPath, [join(scripts, 'prompt.mjs'), task, 'cold', '/tools/nex'], {encoding: 'utf8'})
    expect(prompt).toContain('/tools/nex')
    expect(prompt).toContain('ask for clarification')
    expect(prompt).not.toMatch(/schema field|behavior|skills|diagnose-field|preflight-payload|accept|reject =|0123456789abcdef|Printer offline/)
  })
})
