import {Errors} from '@oclif/core'
import * as core from '@sonisoft/now-sdk-ext-core'
import {z} from 'zod'

import {EXIT} from './exit-codes.js'

// A closed v1 wire shape: reject rather than silently strip unexpected material.
// Keep the command loadable with an older Core, including during help discovery.
const count = z.number().int().safe().nonnegative()
// Match the MCP transport's additional credential-name exclusions.
const sensitive = /^(private[_-]?key|passphrase|pwd|x[_-]api[_-]key|api[_-]key|client[_-]?key|signing[_-]?key|bearer)$/i
const safeName = (name: string) => !sensitive.test(name) && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(name) && !/[a-f0-9]{32}/i.test(name)
  && !Object.hasOwn(Object.prototype, name) && name !== 'prototype' && !core.isSecretKey(name)
const name = z.string().refine(safeName)
const flag = z.union([z.boolean(), z.literal('unknown')])
const dependsOn = z.tuple([z.literal('h'), z.literal('d')])
const scope = {table: name, visibility: z.literal('caller')}
const hierarchy = z.object({coverage: z.enum(['complete', 'not-requested']), id: z.literal('h'), relation: z.literal('sys_db_object'), seen: count}).strict()
const scan = z.object({
  coverage: z.enum(['complete', 'partial']),
  gaps: z.array(z.enum(['count-unknown', 'count-changed', 'count-invalid', 'unreturned', 'limit', 'identity-missing', 'duplicate', 'out-of-order', 'window-invalid', 'field-unavailable'])),
  pages: count.positive(), seen: count, stop: z.enum(['count', 'short-page', 'limit', 'inconsistent']), total: count.optional(),
  unavailableFields: z.array(z.enum(['sys_id', 'name', 'element', 'active', 'internal_type', 'reference', 'mandatory', 'read_only', 'default_value', 'use_dynamic_default', 'dynamic_default_value', 'mandatory_override', 'override_mandatory', 'read_only_override', 'override_read_only', 'default_value_override', 'override_default_value'])),
}).strict()
const dictionary = {id: z.literal('d'), relation: z.literal('sys_dictionary')}
const overrides = {id: z.literal('o'), relation: z.literal('sys_dictionary_override')}
const envelope = {
  delivery: z.union([
    z.object({state: z.literal('full')}).strict(),
    z.object({omitted: z.array(z.object({count: count.positive(), reason: z.enum(['budget', 'redaction']), section: z.enum(['decisions', 'context', 'reference', 'suggestions'])}).strict()).nonempty(), state: z.literal('reduced')}).strict(),
  ]), version: z.literal(1),
}
const unknownFact = z.object({basis: z.literal('unknown'), reason: z.enum(['partial-inventory', 'invalid-scope', 'activity-unknown', 'ambiguous', 'no-active-definition', 'override-unavailable', 'flag-unknown', 'missing', 'null', 'invalid', 'empty', 'redacted'])}).strict()
const winner = (rule: string) => z.union([unknownFact, z.object({basis: z.literal('derived'), dependsOn, from: z.string(), rule: z.literal(rule)}).strict()])
const setting = <T extends z.ZodTypeAny>(value: T) => z.union([unknownFact, z.object({basis: z.literal('observed'), from: z.string(), value}).strict()])
const column = z.object({
  evidence: z.object({...envelope,
    definitions: z.array(z.object({active: flag, row: z.string(), table: name}).strict()),
    hierarchy: z.object({edges: z.array(z.object({child: name, parent: name, parentRef: z.string(), rowRef: z.string()}).strict()), names: z.array(name).nonempty(), root: name}).strict(),
    kind: z.literal('field'),
    overrides: z.array(z.object({default: flag, mandatory: flag, readOnly: flag, row: z.string(), table: name}).strict()),
    scope: z.object({...scope, field: name, includeInactive: z.literal(false)}).strict(),
    sources: z.tuple([hierarchy, scan.extend(dictionary), z.union([scan.extend(overrides), z.object({...overrides, coverage: z.literal('unavailable')}).strict()])]),
  }).strict(),
  result: z.object({origin: winner('furthest-active'), selected: winner('nearest-active'), settings: z.object({
    default: setting(z.enum(['configured', 'cleared', 'empty'])), mandatory: setting(z.boolean()), readOnly: setting(z.boolean()), reference: setting(name.nullable()),
  }).strict()}).strict(),
}).strict()
const keys = z.object({
  evidence: z.object({...envelope,
    decisions: z.array(z.object({dependsOn, field: name, observations: z.array(z.object({active: flag, owner: name, row: z.string()}).strict()),
      suggestions: z.object({bestCount: count, matched: count, names: z.array(name).max(3), uniqueness: z.enum(['unique', 'tied', 'none', 'unknown'])}).strict().optional(),
    }).strict()).max(32),
    eligibleNames: count, gaps: z.array(z.enum(['invalid-definition', 'unknown-activity', 'conflict', 'missing-sentinel'])), kind: z.literal('keys'),
    scope: z.object({...scope, tables: z.array(name)}).strict(),
    sources: z.tuple([hierarchy, z.union([scan.extend(dictionary), z.object({...dictionary, coverage: z.literal('not-requested')}).strict()])]),
  }).strict(),
  result: z.object({decisions: z.array(z.discriminatedUnion('membership', [
    z.object({basis: z.literal('observed'), field: name, from: z.string(), membership: z.literal('present')}).strict(),
    z.object({basis: z.literal('derived'), field: name, membership: z.literal('absent-in-scope'), rule: z.literal('no-eligible-name')}).strict(),
    z.object({basis: z.literal('unknown'), field: name, membership: z.literal('unknown'), reason: z.literal('unverified-inventory')}).strict(),
  ])), omitted: z.object({budget: count, unsafe: count}).strict()}).strict(),
}).strict()

export type ColumnReport = z.infer<typeof column>
export type KeysReport = z.infer<typeof keys>
type Evidence = ColumnReport['evidence'] | KeysReport['evidence']

function requireValid(valid: boolean): asserts valid {
  if (!valid) throw new Error('Invalid evidence')
}

function checkScope(e: Evidence, table: string, names: string[]) {
  const [h] = e.sources
  requireValid(e.scope.table === table && (names.length === 0 || names[0] === table) && new Set(names).size === names.length)
  requireValid(h.seen === names.length && h.coverage === (names.length > 0 ? 'complete' : 'not-requested'))
  requireValid(Buffer.byteLength(JSON.stringify(e)) <= 16_384)
  for (const s of e.sources) {
    if (!('stop' in s)) continue
    requireValid(s.total === undefined || s.total >= s.seen)
    if (s.coverage === 'complete') requireValid(s.total === s.seen && s.gaps.length === 0 && s.unavailableFields.length === 0 && s.stop === 'count')
  }
}

function checkColumn({evidence: e, result}: ColumnReport, table: string, field: string) {
  const {edges, names, root} = e.hierarchy
  checkScope(e, table, names)
  requireValid(e.scope.field === field && names.at(-1) === root && edges.length === names.length - 1)
  for (const [i, edge] of edges.entries()) {
    requireValid(edge.child === names[i] && edge.parent === names[i + 1] && edge.parentRef === `t${i + 2}` && edge.rowRef === edge.parentRef)
  }

  checkColumnRows(e, result)
}

function checkColumnRows(e: ColumnReport['evidence'], result: ColumnReport['result']) {
  const {names} = e.hierarchy
  const [, d, o] = e.sources
  const defs = new Map(e.definitions.map(row => [row.row, row]))
  const switches = new Map(e.overrides.map(row => [row.row, row]))
  requireValid(defs.size === e.definitions.length && switches.size === e.overrides.length)
  for (const row of defs.values()) requireValid(names.includes(row.table) && /^dr[1-9]\d*$/.test(row.row) && Number(row.row.slice(2)) <= d.seen)
  for (const row of switches.values()) requireValid(names.includes(row.table) && /^or[1-9]\d*$/.test(row.row) && 'seen' in o && Number(row.row.slice(2)) <= o.seen)
  const depth = (table: string) => names.indexOf(table)
  const endpoint = (fact: typeof result.selected, nearest: boolean) => {
    if (fact.basis === 'unknown') return
    const winner = defs.get(fact.from)
    requireValid(winner?.active === true && d.stop === 'count' && d.total === d.seen && d.gaps.every(gap => gap === 'field-unavailable'))
    const index = depth(winner.table)
    // Only delivered rows can contradict the claim, including unknown activity at a competing depth.
    for (const row of defs.values()) {
      if (row !== winner && row.active !== false) requireValid(nearest ? depth(row.table) > index : depth(row.table) < index)
    }

    return index
  }

  const selected = endpoint(result.selected, true)
  const origin = endpoint(result.origin, false)
  checkSettings(e, result, selected, origin)
}

function checkSettings(e: ColumnReport['evidence'], result: ColumnReport['result'], selected: number | undefined, origin: number | undefined) {
  const depth = (table: string) => e.hierarchy.names.indexOf(table)
  const o = e.sources[2]
  for (const key of ['mandatory', 'readOnly', 'default', 'reference'] as const) {
    const fact = result.settings[key]
    if (fact.basis !== 'observed') continue
    const source = e.overrides.find(row => row.row === fact.from)
    requireValid(result.selected.basis === 'derived' && (fact.from === result.selected.from || (key !== 'reference' && source?.[key] === true)))
    if (key === 'reference') continue
    requireValid(selected !== undefined && origin !== undefined)
    if (origin > 0) requireValid('seen' in o && o.stop === 'count' && o.total === o.seen && o.gaps.every(gap => gap === 'field-unavailable'))
    const limit = source ? depth(source.table) : selected
    if (source) requireValid(limit < origin && limit <= selected)
    for (const row of e.overrides) {
      if (row !== source && depth(row.table) < origin && depth(row.table) <= limit) requireValid(row[key] === false)
    }
  }
}

function checkKeys({evidence: e, result: {decisions, omitted}}: KeysReport, table: string, requested: string[]) {
  const {tables} = e.scope
  checkScope(e, table, tables)
  const names = requested.filter(key => safeName(key))
  const [, d] = e.sources
  requireValid(names.length > 0 ? tables.length > 0 && 'seen' in d && e.eligibleNames <= d.seen : tables.length === 0 && d.coverage === 'not-requested' && !e.eligibleNames)
  requireValid(decisions.length === e.decisions.length && decisions.length + omitted.budget === names.length && omitted.unsafe === requested.length - names.length)
  const dropped = e.delivery.state === 'full' ? [] : e.delivery.omitted.filter(item => item.section === 'decisions')
  for (const [reason, n] of [['redaction', omitted.unsafe], ['budget', omitted.budget]] as const) {
    requireValid(dropped.filter(item => item.reason === reason).reduce((sum, item) => sum + item.count, 0) === n)
  }

  checkDecisions(e, decisions, names)
}

function checkDecisions(e: KeysReport['evidence'], decisions: KeysReport['result']['decisions'], names: string[]) {
  const {tables} = e.scope
  const [, d] = e.sources
  const refs = new Set<string>()
  for (const [i, decision] of decisions.entries()) {
    const {field, observations, suggestions} = e.decisions[i]
    requireValid(field === decision.field && field === names[i])
    for (const {owner, row} of observations) {
      requireValid(tables.includes(owner) && /^r[1-9]\d*$/.test(row) && 'seen' in d && Number(row.slice(1)) <= d.seen && !refs.has(row))
      refs.add(row)
    }

    if (decision.membership === 'present') requireValid(observations.some(row => row.row === decision.from && row.active === true))
    if (decision.membership === 'absent-in-scope') requireValid(d.coverage === 'complete' && e.gaps.length === 0 && observations.every(row => row.active === false))
    if (suggestions) requireValid(suggestions.bestCount <= suggestions.matched && suggestions.names.length <= suggestions.matched && (decision.membership === 'absent-in-scope' || suggestions.uniqueness === 'unknown'))
  }
}

interface Reader {
  explainColumn(table: string, field: string): Promise<unknown>
  inspectKeys(table: string, fields: string[]): Promise<unknown>
}

export function requireDiagnostics(method: keyof Reader) {
  const {SchemaDiagnostics} = core as {SchemaDiagnostics?: new (instance: core.ServiceNowInstance) => Reader}
  if (typeof SchemaDiagnostics !== 'function' || typeof SchemaDiagnostics.prototype?.[method] !== 'function') {
    throw new Errors.CLIError('--evidence requires a compatible @sonisoft/now-sdk-ext-core with SchemaDiagnostics v1. Upgrade Core or omit --evidence.', {exit: EXIT.FAILED})
  }

  return SchemaDiagnostics
}

export function readEvidence(instance: core.ServiceNowInstance, table: string, target: string): Promise<ColumnReport>
export function readEvidence(instance: core.ServiceNowInstance, table: string, target: string[]): Promise<KeysReport>
export async function readEvidence(instance: core.ServiceNowInstance, table: string, target: string | string[]) {
  const Diagnostics = requireDiagnostics(typeof target === 'string' ? 'explainColumn' : 'inspectKeys')
  // Even explicit debug/file logging must not expose the underlying HTTP exchange.
  const previous = core.getLogConfig()
  core.configureLogging({console: false, file: false})
  try {
    const reader = new Diagnostics(instance)
    const raw = typeof target === 'string' ? await reader.explainColumn(table, target) : await reader.inspectKeys(table, target.map(key => sensitive.test(key) ? '' : key))
    const wire = JSON.stringify(raw)
    requireValid(JSON.stringify(core.redactValue(raw)) === wire)
    // Validate only own, serialized properties. Never include parser issues or source errors in output.
    const dto = JSON.parse(wire)
    if (typeof target === 'string') {
      checkColumn(column.parse(dto), table, target)
      return dto as ColumnReport
    }

    checkKeys(keys.parse(dto), table, target)
    return dto as KeysReport
  } catch (error) {
    if (core.isPolicyRefusal(error)) throw new Errors.CLIError('Schema evidence read refused by policy.', {code: 'policy_refused', exit: EXIT.REFUSED})
    throw new Errors.CLIError('Could not read or verify schema evidence v1. Check schema names, read access and Core compatibility.', {exit: EXIT.FAILED})
  } finally {
    core.configureLogging(previous)
  }
}
