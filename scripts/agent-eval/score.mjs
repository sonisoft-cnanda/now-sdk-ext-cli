#!/usr/bin/env node
// Summarises probe traces.
//   node scripts/agent-eval/score.mjs <dir with trace-*.jsonl> [--json]
import {readdirSync, readFileSync} from 'node:fs'
import {join} from 'node:path'

const dir = process.argv[2]
if (!dir) { console.error('usage: score.mjs <dir> [--json]'); process.exit(2) }
const isHelp = argv => argv.length === 0 || argv[0] === 'help' || argv.includes('--help') || argv.includes('-h')
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length === 0 ? 0 : s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 }

const runs = readdirSync(dir).filter(f => /^trace-.*\.jsonl$/.test(f)).sort().map(file => {
  const rows = readFileSync(join(dir, file), 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
  const help = rows.filter(r => isHelp(r.argv))
  const firstReal = rows.find(r => !isHelp(r.argv))
  return {
    run: file.replace(/^trace-|\.jsonl$/g, ''),
    invocations: rows.length,
    helpCalls: help.length,
    helpBytes: help.reduce((n, r) => n + r.stdoutBytes, 0),
    // Traces recorded before `outcome` existed fall back to a size heuristic that fits 5.18.0's error output.
    usageErrors: rows.filter(r => r.outcome ? r.outcome === 'usage-error' : r.exit === 2 && !isHelp(r.argv) && r.stderrBytes < 600).length,
    firstCommand: firstReal ? firstReal.argv.join(' ') : null,
    commands: rows.map(r => `[${r.exit}] nex ${r.argv.join(' ')}`),
  }
})

const summary = {
  runs: runs.length,
  medianInvocations: median(runs.map(r => r.invocations)),
  medianHelpCalls: median(runs.map(r => r.helpCalls)),
  medianHelpBytes: median(runs.map(r => r.helpBytes)),
  usageErrors: runs.reduce((n, r) => n + r.usageErrors, 0),
}
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({summary, runs}, null, 2))
} else {
  for (const r of runs) console.log(`${r.run.padEnd(24)} calls ${String(r.invocations).padStart(2)}  help ${String(r.helpCalls).padStart(2)}  help bytes ${String(r.helpBytes).padStart(6)}  usage errors ${r.usageErrors}  first: ${r.firstCommand ?? '-'}`)
  console.log(`\n${summary.runs} runs · median calls ${summary.medianInvocations} · median help calls ${summary.medianHelpCalls} · median help bytes ${summary.medianHelpBytes} · usage errors ${summary.usageErrors}`)
}
