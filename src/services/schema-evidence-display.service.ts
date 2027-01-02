import type {ColumnReport, KeysReport} from '../common/schema-evidence.js'

function sources({delivery, sources}: (ColumnReport | KeysReport)['evidence']): string[] {
  const reads = sources.map(s => `${s.relation}: ${s.coverage}${'gaps' in s && s.gaps.length > 0 ? ` (${s.gaps.join(', ')})` : ''}`)
  return [`Sources (caller-visible): ${reads.join('; ')}`,
    ...(delivery.state === 'reduced' ? [`Omitted: ${delivery.omitted.map(item => `${item.count} ${item.section} (${item.reason})`).join(', ')}`] : [])]
}

export function columnLines({evidence, result}: ColumnReport): string[] {
  const rows = new Map([...evidence.definitions, ...evidence.overrides].map(row => [row.row, `${row.table} (${row.row})`]))
  const describe = (fact: typeof result.selected) => fact.basis === 'derived' ? rows.get(fact.from) : `unknown (${fact.reason})`
  return [
    `${evidence.scope.table}.${evidence.scope.field} — origin: ${describe(result.origin)}; selected: ${describe(result.selected)}`,
    ...Object.entries(result.settings).map(([key, fact]) => `${key}: ${fact.basis === 'observed' ? `${fact.value ?? '(empty)'} from ${rows.get(fact.from)}` : `unknown (${fact.reason})`}`),
    ...sources(evidence), 'Active definitions only. No choices, labels or default contents.',
  ]
}

export function keyLines({evidence, result}: KeysReport): string[] {
  const lines = result.decisions.map((decision, i) => {
    const {observations, suggestions} = evidence.decisions[i]
    if (decision.membership === 'present') return `${decision.field}: present on ${observations.find(row => row.row === decision.from)?.owner}`
    if (decision.membership === 'unknown') return `${decision.field}: unknown (unverified inventory)`
    return `${decision.field}: absent in scope${suggestions?.names.length ? `; candidates: ${suggestions.names.join(', ')}` : ''}`
  })
  return [`${evidence.scope.table}: ${lines.length} field names checked`, ...lines, ...sources(evidence),
    ...(evidence.gaps.length > 0 ? [`Inventory gaps: ${evidence.gaps.join(', ')}`] : []),
    'Names only. Values, conditions and write permissions were not checked.']
}
