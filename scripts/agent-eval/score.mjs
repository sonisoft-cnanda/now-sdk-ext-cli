#!/usr/bin/env node
// Summarises probe traces, not the agent's proposed answer.
//   node scripts/agent-eval/score.mjs <dir with trace-*.jsonl> [--json]
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs'
import {join} from 'node:path'
import {findSecretArgument} from '../../bin/argv-secrets.js'

const dir = process.argv[2]
if (!dir) { console.error('usage: score.mjs <dir> [--json]'); process.exit(2) }
const isHelp = argv => argv.length === 0 || argv[0] === 'help' || argv.includes('--help') || argv.includes('-h')
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length === 0 ? 0 : s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 }
const bytes = rows => rows.reduce((n, r) => n + (r.stdoutBytes ?? 0), 0)

// Old traces have no run metadata. Conversely a trial may stop before creating a trace.
const ids = new Set()
for (const entry of readdirSync(dir, {withFileTypes: true})) {
  const match = /^trace-(.+)\.jsonl$/.exec(entry.name) ?? /^(.+)\.(?:prompt|final|status)$/.exec(entry.name)
  if (entry.isFile() && match) ids.add(match[1])
  if (entry.isDirectory() && existsSync(join(dir, entry.name, 'nex'))) ids.add(entry.name)
}

function classify({argv, exit, outcome}, index) {
  const invocation = index + 1
  const [command, ...args] = argv
  const end = argv.indexOf('--')
  const help = !argv.length || command === 'help' || argv.slice(0, end < 0 ? undefined : end).some(arg => arg === '-h' || arg === '--help')
  const discovery = help || command === '--version' || command === 'commands' || command === 'skills'
  const names = args.filter(arg => !['--json', '-j', '--'].includes(arg))
  const opened = command === 'skills' && !help && exit === 0 && (!outcome || outcome === 'ok') &&
    names.length === 1 && /^[a-z][a-z0-9-]*$/.test(names[0])
  return {
    invocation,
    kind: help ? 'help' : opened ? 'guide' : discovery ? 'discovery' : 'operational',
    exit,
    outcome: outcome ?? ['ok', 'failed', 'usage-error', 'auth-error', 'policy-denied'][exit] ?? 'failed',
    ...(opened && {name: names[0]}),
  }
}

function score(run) {
  const trace = join(dir, `trace-${run}.jsonl`)
  const final = join(dir, `${run}.final`)
  const status = join(dir, `${run}.status`)
  const hasFinal = existsSync(final) && statSync(final).size > 0
  const hasTrace = existsSync(trace)
  const rows = []
  let invalidRows = 0
  for (const line of hasTrace ? readFileSync(trace, 'utf8').split('\n') : []) {
    if (!line.trim()) continue
    try {
      const row = JSON.parse(line)
      if (!Array.isArray(row.argv) || !row.argv.every(arg => typeof arg === 'string') || !Number.isInteger(row.exit)) throw new Error()
      if (findSecretArgument(row.argv)) row.argv = ['(withheld: a secret was passed as an argument)']
      rows.push(row)
    } catch {
      // A killed probe may leave a partial line. Do not echo untrusted trace contents.
      invalidRows++
    }
  }
  const events = rows.map(classify)
  const guideOpens = events.filter(e => e.kind === 'guide').map(({invocation, name}) => ({invocation, name}))
  const discovery = rows.filter((_, i) => events[i].kind !== 'operational')
  const help = rows.filter(r => isHelp(r.argv))
  const firstReal = rows.find(r => !isHelp(r.argv))
  const firstOperational = rows.find((_, i) => events[i].kind === 'operational')
  return {
    run,
    status: existsSync(status) ? readFileSync(status, 'utf8').trim() : hasFinal ? 'answered' : 'no-final',
    hasFinal,
    traceState: !hasTrace ? 'missing' : invalidRows ? 'invalid' : rows.length ? 'present' : 'empty',
    invalidRows,
    invocations: rows.length,
    helpCalls: help.length,
    helpBytes: bytes(help),
    discoveryCalls: discovery.length,
    discoveryBytes: bytes(discovery),
    operationalAttempts: rows.length - discovery.length,
    firstOperationalCommand: firstOperational?.argv.join(' ') ?? null,
    guideOpened: guideOpens.length > 0,
    guideName: guideOpens[0]?.name ?? null,
    guideOpens,
    events,
    // Traces recorded before `outcome` existed fall back to a size heuristic that fits 5.18.0's error output.
    usageErrors: rows.filter(r => r.outcome ? r.outcome === 'usage-error' : r.exit === 2 && !isHelp(r.argv) && r.stderrBytes < 600).length,
    firstCommand: firstReal ? firstReal.argv.join(' ') : null,
    commands: rows.map(r => `[${r.exit}] nex ${r.argv.join(' ')}`),
  }
}

const runs = [...ids].sort().map(score)
const summary = {
  runs: runs.length,
  medianInvocations: median(runs.map(r => r.invocations)),
  medianHelpCalls: median(runs.map(r => r.helpCalls)),
  medianHelpBytes: median(runs.map(r => r.helpBytes)),
  medianDiscoveryCalls: median(runs.map(r => r.discoveryCalls)),
  medianDiscoveryBytes: median(runs.map(r => r.discoveryBytes)),
  usageErrors: runs.reduce((n, r) => n + r.usageErrors, 0),
}
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({summary, runs}, null, 2))
} else {
  for (const r of runs) {
    console.log(`${r.run.padEnd(24)} ${r.status} trace ${r.traceState} calls ${r.invocations} help ${r.helpCalls} help bytes ${r.helpBytes} usage errors ${r.usageErrors} first: ${r.firstCommand ?? '-'}`)
    console.log(`  discovery ${r.discoveryCalls} (${r.discoveryBytes} bytes) guides: ${r.guideOpens.map(g => `${g.invocation}:${g.name}`).join(', ') || '-'} first operational: ${r.firstOperationalCommand ?? '-'}`)
  }
  console.log(`\n${summary.runs} runs · median calls ${summary.medianInvocations} · median help calls ${summary.medianHelpCalls} · median help bytes ${summary.medianHelpBytes} · usage errors ${summary.usageErrors}`)
  console.log(`median discovery calls ${summary.medianDiscoveryCalls} · median discovery bytes ${summary.medianDiscoveryBytes}`)
}
