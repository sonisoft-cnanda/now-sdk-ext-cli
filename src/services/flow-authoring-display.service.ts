import type {
  ActionCaptureReport, ActionDefinition, ActionDeleteResult, ActionSaveResult, ActionTestResult, ActivateArtifactsResult,
  CreateFlowFromManifestResult, DeleteFlowResult, FlowCaptureContext, FlowCaptureReport, FlowChange, FlowCheck,
  FlowCopyVerifiedResult, FlowExecutionListItem, FlowExecutionReportResult, FlowExecutionSetting, FlowExportResult,
  FlowManifestUpdateResult, FlowOwnedCounts, FlowPublishReadiness, FlowSafeEditReleaseResult, FlowSafeEditStatus,
  FlowSettingsResult, FlowStatusResult, FlowTestOutcome, FlowWhyResult, PublishFlowResult,
} from '@sonisoft/now-sdk-ext-core'

import {ActionDesignError, FlowUpdateError, maskSensitiveChanges, maskSensitiveOutputs} from '@sonisoft/now-sdk-ext-core'

/**
 * Only return update metadata and masked diffs. Even an unchanged definition or an insert-only
 * patch can contain credentials that have no corresponding sensitive change. Never spread the
 * result or its plan, including for --full.
 */
export function flowUpdateReport(result: FlowManifestUpdateResult) {
  const {capture, captureContext, changes, flow, inserted, keptSteps, keptValues, lock, plan, preview, runtime, unchanged, version, warnings} = result
  const sensitive = changes.some(change => change.sensitive) || plan.changes?.some(change => change.sensitive)
  // Free-form diagnostics can echo input values independently of the change list.
  const safeWarnings = (items: string[]) => sensitive && items?.length ? ['Update warning details withheld for sensitive changes.'] : items
  return {
    capture: sensitive && capture ? {...capture, diagnosis: undefined, reason: undefined} : capture,
    captureContext, changes: maskSensitiveChanges(changes), flow, inserted, keptSteps, keptValues, lock,
    plan: {changes: maskSensitiveChanges(plan.changes), keptSteps: plan.keptSteps, keptValues: plan.keptValues,
      unchanged: plan.unchanged, warnings: safeWarnings(plan.warnings)},
    preview, runtime, unchanged, version, warnings: safeWarnings(warnings),
  }
}

/** The core error classes this service projects, by `name` (a second copy of core breaks `instanceof`). */
export const FLOW_AUTHORING_ERRORS: ReadonlySet<string> = new Set([
  'ActionDesignError', 'AmbiguousPillError', 'FlowCaptureError', 'FlowCopyError', 'FlowDeleteError', 'FlowHealthError',
  'FlowPatchError', 'FlowPublishError', 'FlowSafeEditError', 'FlowSettingsError', 'FlowUpdateError', 'FlowVersionError',
  'FlowWhyError', 'UnresolvedPillError',
])

/** A core flow error as nex reports it, in text and under --json (`error.flowAuthoring`). */
export interface FlowAuthoringFailure {
  code: string
  detail?: Record<string, unknown>
  message: string
  remediation: string[]
  type: string
}

export function isFlowAuthoringError(error: unknown): error is Error {
  return error instanceof Error && FLOW_AUTHORING_ERRORS.has(error.name)
}

const UPDATE_SET = 'Select an In progress update set that is not a Default set with nex update-set use <sys_id>. nex never switches it for you.'

const REMEDIATION: Record<string, string> = {
  acquire_denied: 'Flow Designer did not grant the edit lease. Close any Flow Designer tab on this flow and retry.',
  acquire_uncertain: 'Whether the edit lease was taken is unknown. Check with nex flow unlock --flow <flow> (it only reads without --confirm).',
  action_create_partial: 'The action parent row may exist without a proven definition. Inspect it with nex flow action-type show, or delete it with nex flow action-type delete --sys-id <sys_id> --confirm <sys_id>.',
  action_not_found: 'No custom action has that sys_id on this instance.',
  action_test_timeout: 'The run was not cancelled. Raise --timeout, or read it later with nex flow report --context-id <context>.',
  action_update_unverified: 'The save may have landed. Read the action with nex flow action-type show before retrying.',
  action_verification_failed: 'The read-back differs from what was saved (detail.mismatches). Read the action with nex flow action-type show.',
  ambiguous: 'More than one row matches. Pass the sys_id instead of a name or number.',
  ambiguous_pill: 'A data pill names more than one step. Use {{step_<order>.<output>}}.',
  capture_context_not_aligned: UPDATE_SET,
  capture_context_refused: UPDATE_SET,
  copy_incomplete: 'The copy did not finish; detail.newFlowSysId names it when known. Inspect it with nex flow health, and remove it with nex flow delete if unwanted.',
  default_update_set: UPDATE_SET,
  definition_invalid: 'Fix the definition at detail.path. Start from nex flow action-type show --json, or a step type from list-step-types.',
  definition_stale: 'The flow changed while it was read. Re-run the command.',
  duplicate_setting: 'The flow has more than one sys_flow_execution_setting row. Remove the extra row on the instance first.',
  endpoint_missing: 'This instance has no activation endpoint. Check with nex flow health --instance; --allow-script-fallback publishes through a background script (needs execute).',
  engine_version_unsupported: 'Only engine version 2 flows can be published this way.',
  flow_active: 'The flow is active. Pass --allow-active to delete it anyway.',
  flow_ambiguous: 'Two flows have that name. Pass the sys_id.',
  flow_not_found: 'No flow matches. Pass its sys_id, or its exact name.',
  flow_published: 'The flow is published. Re-run with --allow-published to edit its working copy; it runs the published version until you run nex flow publish.',
  lease_still_present: 'The edit was saved, but an edit session is still open. Release your own with nex flow unlock --flow <sys_id> --confirm <sys_id>.',
  lock_refused: 'An edit session exists on this flow (yours or another user\'s). Close the Flow Designer tab, or release your own stale lease with nex flow unlock.',
  name_in_use: 'A flow with that name exists in the target scope. Choose another --name.',
  not_found: 'Nothing matches on this instance. Check the sys_id, name or record.',
  not_full_document: 'Update with a full document: read it with nex flow action-type show --sys-id <id> --json and edit that.',
  not_writable: 'This user cannot write the flow\'s definition.',
  patch_rejected: 'The instance refused the change; nothing was saved. Re-run with --log-level debug for the detail.',
  publish_outcome_unknown: 'The flow may have been published. Check with nex flow health before retrying.',
  publish_rejected: 'The instance refused to publish. detail.providerMessage says why.',
  release_failed: 'The edit lease was not released. Check with nex flow unlock --flow <flow>.',
  runtime_changed: 'The edit was saved, but the published runtime changed meanwhile. Check the flow with nex flow health and nex flow export.',
  scope_refused: 'The flow belongs to another application (detail.scope). Delete it from a session in that application scope.',
  session_exists: 'Another edit session is open on this flow. Close the Flow Designer tab, or release your own stale lease with nex flow unlock.',
  target_owned_changed: 'Do not change state, snapshots, the status metadata ids or reserved (__) outputs in an update.',
  unconfirmed: 'Whether the delete happened is unknown. Check the flow with nex flow health --flow <sys_id>.',
  unresolved_pill: 'A data pill does not resolve. detail.available lists the pills that do.',
  unsupported_source: 'Only a flow can be copied this way, not a subflow.',
  update_incomplete: 'The change may already be saved. Inspect the flow with nex flow export before retrying; nothing is rolled back.',
  update_set_closed: UPDATE_SET,
}

const FALLBACK = 'Re-run with --log-level debug for the request detail.'
const DETAIL_KEYS = ['flowSysId', 'sourceSysId', 'stage', 'path', 'problems', 'lock', 'status', 'httpStatus', 'available', 'pill']
const DROP = new Set(['cause', 'operationError', 'releaseError'])

function plain(value: unknown): unknown {
  try {
    // A JSON round trip, not structuredClone: it drops what a --json document cannot carry instead of throwing.
    // eslint-disable-next-line unicorn/prefer-structured-clone
    return JSON.parse(JSON.stringify(value)) as unknown
  } catch {
    return undefined
  }
}

/**
 * Rebuild from status metadata only: core can inline the cause in the message, and read-back
 * paths, problems and provider details may contain manifest values.
 */
export function safeUpdateError(error: FlowUpdateError): FlowUpdateError {
  const {code, flowSysId, lock, stage} = error
  return new FlowUpdateError(code, {flowSysId, lock, stage})
}

export function projectFlowAuthoringError(original: Error): FlowAuthoringFailure {
  const error = original.name === 'FlowUpdateError' ? safeUpdateError(original as FlowUpdateError) : original
  const source = error as unknown as Record<string, unknown>
  const pillCode = error.name === 'UnresolvedPillError' ? 'unresolved_pill' : error.name === 'AmbiguousPillError' ? 'ambiguous_pill' : 'error'
  const code = typeof source.code === 'string' ? source.code : pillCode
  const detail: Record<string, unknown> = {}
  if (source.detail && typeof source.detail === 'object') {
    for (const [key, value] of Object.entries(source.detail)) if (!DROP.has(key)) detail[key] = plain(value)
  }

  for (const key of DETAIL_KEYS) {
    if (source[key] !== undefined && detail[key] === undefined) detail[key] = plain(source[key])
  }

  let remediation = REMEDIATION[code] ?? FALLBACK
  if (code === 'action_create_partial' && typeof detail.sysId === 'string') {
    remediation = `The action parent row ${detail.sysId} was created but its definition was not proven. Delete it with: `
      + `nex flow action-type delete --sys-id ${detail.sysId} --confirm ${detail.sysId}`
  }

  return {code, ...(Object.keys(detail).length > 0 ? {detail} : {}), message: `${error.name} ${code}: ${error.message}`,
    remediation: [remediation], type: error.name}
}

const clean = (text: unknown): string => String(text ?? '').replaceAll(/\p{Cc}/gu, ' ')
const VALUE_MAX = 120
const show = (value: unknown): string => {
  const text = clean(typeof value === 'string' ? JSON.stringify(value) : JSON.stringify(value) ?? 'undefined')
  return text.length > VALUE_MAX ? `${text.slice(0, VALUE_MAX)}… (${text.length} chars)` : text
}

/** What a supplied test input value is replaced with in a test outcome. */
export const HIDDEN_INPUT = '[hidden: --inputs value]'

/** A test outcome without the inputs it echoes, with supplied input values masked (see {@link hideTestInputs}). */
export type FlowTestReport = Omit<FlowTestOutcome, 'inputs' | 'sensitiveOutputs'>

/** A custom action test result with sensitive outputs and echoed inputs masked. */
export type ActionTestReport = Omit<ActionTestResult, 'outputs' | 'sensitiveOutputs'> & {outputs: null | Record<string, unknown>}

const isDeepEqual = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const left = Object.keys(a)
  const right = Object.keys(b)
  return left.length === right.length
    && left.every(key => Object.hasOwn(b, key) && isDeepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
}

/** Every non-empty string inside a value, at any depth. */
const stringsIn = (value: unknown, into: Set<string>): Set<string> => {
  if (typeof value === 'string') {
    if (value) into.add(value)
  } else if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) stringsIn(item, into)
  }

  return into
}

/** An empty string, object or array: never treated as matching an output, it would match unrelated ones. */
const isEmptyValue = (value: unknown): boolean => value === ''
  || (value !== null && typeof value === 'object' && Object.keys(value).length === 0)

/**
 * Shorter supplied strings are masked only where a whole text equals one: masking them inside text would hide
 * unrelated characters (a one-letter value would mark every occurrence of that letter).
 */
export const HIDDEN_INPUT_MIN_SUBSTRING = 4

/**
 * The one projection of a test outcome that nex prints and returns. It drops `inputs`, and because core sends the
 * inputs as `outputMap` and accepts an `outputMap` the instance echoes back as outputs, and forwards the instance's
 * error text verbatim, it also masks the supplied values:
 *
 * - an output value (at any depth, but not the outputs map itself) deep-equal to a supplied top-level input value is
 *   replaced by {@link HIDDEN_INPUT}; empty strings, objects and arrays are never treated as a match;
 * - a text equal to a string supplied anywhere in the inputs is replaced by {@link HIDDEN_INPUT}, and every such string
 *   of at least {@link HIDDEN_INPUT_MIN_SUBSTRING} characters is replaced wherever it appears verbatim (also in its
 *   JSON-escaped form) inside output strings, `errorMessage`, `execution.errorMessage`, `contextReadError` and
 *   `outputsReadError`. Matching is one pass over the original text, longest string first, so an inserted marker is
 *   never matched again;
 * - an output key (at any depth) equal to or containing such a string is replaced by {@link HIDDEN_INPUT}, numbered
 *   (`[hidden: --inputs value] 2`, ...) where that would repeat a key of the same object.
 *
 * Unrelated outputs are kept. A value the instance transforms (re-encodes, truncates, splits) is not recognised.
 */
export function hideTestInputs(outcome: FlowTestOutcome, inputs: Record<string, unknown>): FlowTestReport {
  const {maskEntries, maskText} = inputMasker(inputs)
  const report: FlowTestReport & Pick<Partial<FlowTestOutcome>, 'inputs' | 'sensitiveOutputs'> = {...outcome}
  delete report.inputs
  delete report.sensitiveOutputs
  // First by declared type, as core classified them from the definition it ran; then whatever echoes an input.
  if (outcome.outputs) report.outputs = maskEntries(maskSensitiveOutputs(outcome.outputs, outcome.sensitiveOutputs)!)
  for (const key of ['errorMessage', 'contextReadError', 'outputsReadError'] as const) {
    const text = outcome[key]
    if (typeof text === 'string') report[key] = maskText(text)
  }

  if (outcome.execution && typeof outcome.execution.errorMessage === 'string') {
    report.execution = {...outcome.execution, errorMessage: maskText(outcome.execution.errorMessage)}
  }

  return report
}

/** A custom action test result as nex prints and returns it: the same two maskings as {@link hideTestInputs}. */
export function actionTestReport(result: ActionTestResult, inputs: Record<string, unknown>): ActionTestReport {
  const {contextId, outputs, sensitiveOutputs, state, status} = result
  return {contextId, outputs: outputs ? inputMasker(inputs).maskEntries(maskSensitiveOutputs(outputs, sensitiveOutputs)!) : null, state, status}
}

/** An action test error whose instance-supplied texts do not repeat the supplied inputs. */
export function actionTestError(error: ActionDesignError, inputs: Record<string, unknown>): ActionDesignError {
  const {maskText} = inputMasker(inputs)
  const {missing, providerMessage, ...detail} = error.detail ?? {}
  return new ActionDesignError(error.code, {
    ...detail, ...(missing ? {missing: missing.map(name => maskText(name))} : {}), ...(providerMessage ? {providerMessage: maskText(providerMessage)} : {}),
  })
}

/** Masks supplied input values in texts and in name -> value maps; see {@link hideTestInputs}. */
function inputMasker(inputs: Record<string, unknown>) {
  const values = Object.values(inputs).filter(input => !isEmptyValue(input))
  const strings = stringsIn(inputs, new Set())
  const needles = [...new Set([...strings].flatMap(text => [text, JSON.stringify(text).slice(1, -1)]))]
    .filter(needle => needle.length >= HIDDEN_INPUT_MIN_SUBSTRING)
    .sort((a, b) => b.length - a.length)
  const maskText = (text: string): string => {
    if (strings.has(text)) return HIDDEN_INPUT
    let result = ''
    let kept = 0
    let at = 0
    while (at < text.length) {
      const needle = needles.find(candidate => text.startsWith(candidate, at))
      if (needle === undefined) {
        at++
      } else {
        result += text.slice(kept, at) + HIDDEN_INPUT
        at += needle.length
        kept = at
      }
    }

    return kept === 0 ? text : result + text.slice(kept)
  }

  const maskEntries = (map: object): Record<string, unknown> => {
    const entries = Object.entries(map)
    const used = new Set<string>()
    const keys = entries.map(([key]) => {
      const hidden = maskText(key) !== key
      if (!hidden) used.add(key)
      return hidden
    })
    const masked: Record<string, unknown> = {}
    for (const [index, [key, item]] of entries.entries()) {
      let name = key
      if (keys[index]) {
        name = HIDDEN_INPUT
        for (let n = 2; used.has(name); n++) name = `${HIDDEN_INPUT} ${n}`
        used.add(name)
      }

      // defineProperty, not assignment: a JSON key named __proto__ must stay an ordinary own key
      // instead of invoking the inherited setter (which would drop it and change the prototype).
      Object.defineProperty(masked, name, {configurable: true, enumerable: true, value: maskValue(item), writable: true})
    }

    return masked
  }

  const maskValue = (value: unknown): unknown => {
    if (values.some(input => isDeepEqual(value, input))) return HIDDEN_INPUT
    if (typeof value === 'string') return maskText(value)
    if (Array.isArray(value)) return value.map(item => maskValue(item))
    if (value !== null && typeof value === 'object') return maskEntries(value)
    return value
  }

  return {maskEntries, maskText}
}

/** The Passed: line of a test outcome. With --wait a pass the run context did not confirm is not claimed. */
function testPassed(outcome: FlowTestReport, waited: boolean): string {
  if (waited && outcome.passed === true && (outcome.timedOut || outcome.contextReadError)) {
    return 'Passed: not confirmed (the dispatch reported a pass, but the run context could not be read).'
  }

  if (outcome.passed !== undefined) return `Passed: ${outcome.passed}`
  return waited ? 'Passed: not known (the run was not seen to finish, or its context could not be read).'
    : 'Passed: not known yet (pass --wait to wait for the run).'
}

const COUNT_LABELS: Record<keyof FlowOwnedCounts, string> = {
  actionInstances: 'action instances', logicInstances: 'logic instances', snapshots: 'snapshots', stages: 'stages',
  triggerInstances: 'trigger instances', variables: 'variables', versions: 'versions',
}

export class FlowAuthoringDisplayService {
  actionCapture(capture: ActionCaptureReport | undefined, context?: FlowCaptureContext): string {
    if (!capture) return 'Update set: capture not checked (--no-verify-capture).'
    if (capture.status === 'captured') {
      return `Update set: captured in ${clean(context?.intended.name ?? capture.updateSetSysId)} (${capture.updateSetSysId}) as ${capture.updateName}, after ${capture.attempts} poll(s)`
    }

    return `WARNING: update-set capture ${capture.status}: ${clean(capture.diagnosis ?? capture.reason ?? 'no detail')}`
  }

  actionDefinition(definition: ActionDefinition): string[] {
    const steps = definition.steps ?? []
    return [
      `Action "${clean(definition.name)}" (${clean(definition.id)}) in ${clean(definition.scope)}`,
      `Inputs: ${(definition.inputs ?? []).map(i => `${clean(i.name)} (${clean(i.type)})`).join(', ') || 'none'}`,
      `Outputs: ${(definition.outputs ?? []).filter(o => !String(o.name).startsWith('__')).map(o => `${clean(o.name)} (${clean(o.type)})`).join(', ') || 'none'}`,
      `Steps (${steps.length}):`,
      ...steps.map((step, index) => `  ${index + 1}. ${clean(step.cid)} ${clean(typeof step.step_type === 'object' ? JSON.stringify(step.step_type) : step.step_type)}`),
      'Step inputs and scripts are not printed; use --json for the full definition.',
    ]
  }

  actionDelete(result: ActionDeleteResult): string[] {
    return [
      `Deleted action ${result.sysId} (scope ${clean(result.scope)}); a read-back found no row.`,
      result.stepInstancesRemaining.length > 0 ? `WARNING: step instances remaining: ${result.stepInstancesRemaining.join(', ')}`
        : result.stepInstancesChecked === true ? 'Step instances remaining: none'
          : 'WARNING: step instances could not be checked; some may remain.',
      'Update set: the delete is recorded in your current update set (not verified).',
      ...this.warnings(result.warnings),
    ]
  }

  actionSave(result: ActionSaveResult, verb: 'Created' | 'Updated'): string[] {
    return [
      `${verb} action "${clean(result.definition?.name)}" (${result.sysId}) in ${clean(result.scope)}: ${result.status}`,
      ...(result.httpWriteConfirmed ? [] : ['WARNING: the save had no HTTP answer; a read-back matched what was sent.']),
      this.actionCapture(result.capture, result.captureContext),
      ...this.warnings(result.warnings),
    ]
  }

  actionTest(result: ActionTestReport): string[] {
    const outputs = Object.entries(result.outputs ?? {}).map(([name, output]) => {
      const value = output !== null && typeof output === 'object' && 'value' in output ? output.value : output
      return `  ${clean(name)}: ${show(value)}`
    })
    return [
      `Action test run ${result.contextId}: ${result.state}`,
      ...(result.outputs === null ? ['Outputs: not read (pass --wait to wait for the run and read them).'] : ['Outputs:', ...(outputs.length > 0 ? outputs : ['  none'])]),
    ]
  }

  activation(result: ActivateArtifactsResult): string[] {
    return [
      `Activation via ${result.via}${result.httpStatus === undefined ? '' : ` (HTTP ${result.httpStatus})`}: ${result.summary.succeeded} of ${result.summary.total} succeeded, ${result.summary.failed} failed`,
      ...result.results.map(entry => `  ${entry.success ? 'ok  ' : 'FAIL'} ${entry.sysId}${entry.name ? ` ${clean(entry.name)}` : ''}${entry.success ? '' : `: ${clean(entry.errorMessage ?? entry.message ?? '')}`}`),
    ]
  }

  /** One line: where the save was captured, or a warning naming the status. */
  capture(capture: FlowCaptureReport | undefined, context?: FlowCaptureContext): string {
    if (!capture) return 'Update set: capture not checked.'
    if (capture.status === 'captured') {
      const name = context?.intended.name ?? capture.records[0]?.updateSetName ?? capture.updateSetSysId
      return `Update set: captured in ${clean(name)} (${capture.updateSetSysId}) as sys_hub_flow_${capture.flowSysId}, version ${capture.expectedVersionSysId}, after ${capture.attempts} poll(s)`
    }

    return `WARNING: update-set capture ${capture.status}: ${clean(capture.diagnosis ?? capture.reason ?? 'no detail')}`
  }

  change(raw: FlowChange): string {
    const [change] = maskSensitiveChanges([raw])
    const where = change.order === undefined ? change.component : `${change.component} ${change.order}`
    return `${where}.${clean(change.input)}: ${show(change.before)} -> ${show(change.after)}`
  }

  checks(checks: FlowCheck[]): string[] {
    return checks.map(check => `${check.informational ? 'info' : check.ok ? 'ok  ' : 'FAIL'}  ${clean(check.name)}: ${clean(check.detail)}`)
  }

  copy(result: FlowCopyVerifiedResult, name: string): string[] {
    return [
      `Copied to "${clean(name)}" (${result.newFlowSysId}): saved, version ${result.version.type} ${result.version.sysId}, lease ${result.lease}`,
      this.capture(result.capture),
      `Source unchanged: digest ${result.sourceDigest}`,
      `Verified: ${result.verified.join(', ') || 'none'}`,
      `Not verified: ${result.notVerified.join(', ') || 'none'}`,
    ]
  }

  counts(counts: FlowOwnedCounts): string {
    return (Object.keys(COUNT_LABELS) as Array<keyof FlowOwnedCounts>)
      .map(key => `${COUNT_LABELS[key]} ${counts[key] ?? '?'}`).join(', ')
  }

  create(result: CreateFlowFromManifestResult, dryRun: boolean): string[] {
    if (!result.success) return this.createFailure(result)
    if (dryRun) return this.createPlan(result)
    return [
      `Created draft ${result.type} "${clean(result.name)}" (${result.flowSysId})`,
      ...(result.version ? [`Version: ${result.version.type} ${result.version.sysId}`] : []),
      ...(result.editLock ? [this.lease(result.editLock)] : []),
      this.capture(result.capture, result.captureContext),
      ...this.warnings(result.warnings),
    ]
  }

  createFailure(result: CreateFlowFromManifestResult): string[] {
      return [
        `Flow "${clean(result.name)}" was not created: stopped at ${result.stage}: ${clean(result.errorMessage)}`,
        ...(result.flowSysId ? [`Draft ${result.flowSysId}: ${result.draftDisposition ?? 'unknown'} (content ${result.contentOutcome ?? 'unknown'})`] : []),
        ...(result.draftDisposition === 'ambiguous' && result.sameNameFlows?.length
          ? [`Flows with the same name: ${result.sameNameFlows.map(f => JSON.stringify(f)).join(', ')}`] : []),
        ...(result.verificationProblems ?? []).map(problem => `  problem: ${clean(problem)}`),
        ...this.warnings(result.warnings),
      ]
  }

  createPlan(result: CreateFlowFromManifestResult): string[] {
      const steps = result.plan?.steps ?? []
      return [
        `Dry run: ${result.type} "${clean(result.name)}" would be created with ${steps.length} step(s).`,
        ...(result.plan?.trigger ? [`Trigger: ${clean(result.plan.trigger.definition?.name ?? result.plan.trigger.definition?.type ?? 'trigger')}${result.plan.trigger.condition ? ` when ${clean(result.plan.trigger.condition)}` : ''}`] : []),
        ...steps.map(step => `  ${step.order} ${step.kind} ${clean(step.name)}`),
        ...this.warnings([...(result.plan?.warnings ?? []), ...result.warnings]),
        'Dry run only; nothing written.',
      ]
  }

  delete(result: DeleteFlowResult): string[] {
    const snapshots = result.snapshots.attempted
      ? `Snapshots left by the platform: ${result.snapshots.found.length} found, ${result.snapshots.deleted.length} deleted, ${result.snapshots.failed.length} failed`
      : 'Snapshots: not removed (--keep-snapshots)'
    return [
      `Deleted flow "${clean(result.flow.name)}" (${result.flow.sysId}); a read-back found no row.`,
      `Owned before: ${this.counts(result.owned)}`,
      `Remaining:    ${this.counts(result.remaining)}${result.orphaned ? '  (WARNING: orphaned rows remain)' : ''}`,
      snapshots,
      ...(result.releasedOwnEditSession ? ['Released your own edit session before the delete.'] : []),
      result.updateSetSysId ? `Update set: the delete is recorded in ${result.updateSetSysId} as a DELETE row (not verified).`
        : 'WARNING: the current update set could not be read; the delete is recorded wherever the platform put it.',
      ...this.warnings(result.warnings),
    ]
  }

  deletePreview(flow: {name: string; sysId: string}, owned: FlowOwnedCounts): string[] {
    return [
      `Would delete flow "${clean(flow.name)}" (${flow.sysId}).`,
      `Owned rows: ${this.counts(owned)}`,
      `Preview only; nothing deleted. To delete, re-run with --confirm ${flow.sysId}.`,
    ]
  }

  executions(items: FlowExecutionListItem[], hasMore: boolean): string[] {
    if (items.length === 0) return ['No flow runs match.']
    return [
      ...items.map(run => `${run.sysId}  ${clean(run.state).padEnd(12)} ${clean(run.createdUtc)} UTC  ${clean(run.name)}`
        + `${run.runTimeMs === null ? '' : `  ${run.runTimeMs} ms`}${run.errorMessage ? `  error: ${clean(run.errorMessage)}` : ''}`),
      ...(hasMore ? ['More runs exist; raise --limit to see them.'] : []),
    ]
  }

  exportSummary(result: FlowExportResult, out: string): string[] {
    return [`Wrote the manifest of ${clean(result.flow?.name)} (${result.flow?.sysId}) to ${out}`]
  }

  exportWarnings(result: FlowExportResult): string[] {
    return [
      ...(result.source === 'version_payload' ? ['WARNING: exported from the newest version payload, not the live definition.'] : []),
      ...(result.masked?.length ? [`WARNING: ${result.masked.length} value(s) that may be credentials were written as [redacted]; replace or remove them before nex flow create or update: ${result.masked.map(item => clean(item)).join('; ')}`] : []),
      ...result.unsupported.map(item => `WARNING: not replayable: ${item.kind} ${item.order ?? ''} ${clean(item.name)}: ${clean(item.reason)}`),
      ...this.warnings(result.warnings),
    ]
  }

  failure(failure: FlowAuthoringFailure): string[] {
    return [failure.message, ...(failure.detail === undefined ? [] : [`Detail: ${JSON.stringify(failure.detail)}`]), ...failure.remediation]
  }

  health(result: FlowStatusResult): string[] {
    const published = result.checks.find(check => check.name === 'Published')
    return [
      `Flow "${clean(result.flow.name)}" (${result.flow.sysId}, ${clean(result.flow.type)})${result.flow.triggerType ? `: ${clean(result.flow.triggerType)}` : ''}${result.flow.table ? ` on ${clean(result.flow.table)}` : ''}`,
      ...this.checks(result.checks),
      result.ok ? 'Result: ok' : 'Result: NOT OK',
      ...(published && !published.ok ? [`Hint: publish it with nex flow publish --flow ${result.flow.sysId}`] : []),
    ]
  }

  lease(outcome: {currentEditor?: string; reason?: string; status: string; warning?: string}): string {
    return `Edit lease: ${outcome.status}${outcome.warning ? ` (WARNING: ${clean(outcome.warning)})` : ''}`
  }

  lockStatus(status: FlowSafeEditStatus): string {
    if (status.currentEditor) return `Edit session: held by ${clean(status.currentEditor)} (canUserEdit ${status.canUserEdit})`
    return status.canUserEdit ? 'Edit session: held by you (canUserEdit true, currentEditor none)' : 'Edit session: none (canUserEdit false, currentEditor none)'
  }

  publish(result: PublishFlowResult): string[] {
    return [
      `Published ${result.type} ${result.flowSysId}: active, snapshot ${result.masterSnapshot}, version ${result.version.sysId} (status ${clean(result.status)}, via ${result.via})`,
      this.lease(result.lease),
      this.capture(result.capture, result.captureContext),
      ...this.warnings(result.warnings),
    ]
  }

  readiness(result: FlowPublishReadiness): string[] {
    return ['Publish readiness of this instance:', ...this.checks(result.checks), result.ok ? 'Result: ok' : 'Result: NOT OK']
  }

  report(result: FlowExecutionReportResult): string[] {
    const run = result.execution
    if (!run) return [`No report: ${clean(result.errorMessage)}`]
    const lines = [
      `Run ${run.sysId} "${clean(run.name)}" (${run.kind}${run.isTestRun ? ', test run' : ''}): ${clean(run.state)}`,
      `Started ${clean(run.startedUtc)} UTC${run.ageSeconds === null ? '' : `, ${run.ageSeconds} s ago (${run.clock} clock)`}${run.runTimeMs === null ? '' : `, ran ${run.runTimeMs} ms`}`,
      ...(run.sourceRecord ? [`Source record: ${clean(run.sourceTable)} ${run.sourceRecord}`] : []),
      ...(run.errorMessage ? [`Error: ${clean(run.errorMessage)}`] : []),
    ]
    lines.push(...this.reportEvidence(result))
    const failed = result.failedSteps ?? []
    lines.push(failed.length === 0 ? 'Failed steps: none logged' : 'Failed steps:')
    for (const step of failed) {
      const action = step.action ? `action ${step.action.order} ${clean(step.action.name)}` : 'action ?'
      lines.push(`  ${action}${step.step ? `, step ${step.step.order} ${clean(step.step.name)}` : ''}: ${clean(step.message)}${step.truncated ? ' (truncated)' : ''}`)
    }

    for (const other of result.log?.otherErrors ?? []) lines.push(`  engine: ${clean(other.message)}`)
    if (result.log && !result.log.readable) lines.push('WARNING: the flow log could not be read; an empty list proves nothing.')
    if (result.log?.note) lines.push(clean(result.log.note))
    return lines
  }

  /** Which snapshot the run used, and what step data it kept. */
  reportEvidence(result: FlowExecutionReportResult): string[] {
    const lines: string[] = []
    if (result.version) {
      lines.push(`Definition: ${result.version.definitionTable} ${result.version.definitionSysId ?? '?'}, snapshot ${result.version.snapshot ?? '?'}`
        + ` (${result.version.isLatest === null ? 'latest unknown' : result.version.isLatest ? 'latest' : `NOT the latest; latest is ${result.version.latestSnapshot}`})`)
    }

    if (result.stepData) {
      lines.push(`Step data: reporting ${result.stepData.reporting ?? 'unknown'}; states ${result.stepData.recorded ? 'kept' : 'not kept'}; values ${result.stepData.valuesRecorded === null ? 'unknown' : result.stepData.valuesRecorded ? 'kept' : 'not kept'}`)
    }

    return lines
  }

  settingRow(row: FlowExecutionSetting | null): string {
    if (!row) return 'no setting row (instance defaults apply)'
    return `reporting ${row.reporting || '(instance default)'}, logging ${row.logging || '(instance default)'}`
  }

  settings(result: FlowSettingsResult): string[] {
    const changes = Object.entries(result.changes).map(([key, value]) => `${key} ${value}`).join(', ')
    let outcome: string
    if (!result.written) outcome = changes ? `Preview only; would set ${changes}. Re-run with --write to write it.` : 'No change; nothing written.'
    else if (result.verified) outcome = `Wrote ${changes}; verified by read-back.`
    else outcome = `WARNING: wrote ${changes} but the read-back did not verify it${result.verificationError ? `: ${clean(result.verificationError)}` : ''}.`
    return [
      `Settings of ${result.target.kind} ${result.target.sysId}: ${this.settingRow(result.before)}`,
      outcome,
      ...(result.written ? [`Now: ${this.settingRow(result.after)}`, 'Update set: capture of execution settings is not claimed.'] : []),
      ...result.notes.map(note => `Note: ${clean(note)}`),
    ]
  }

  stepTypes(types: Array<Record<string, unknown>>): string[] {
    return [
      ...types.map(type => `${clean(type.id ?? type.step_type_id ?? type.sys_id ?? '')}  ${clean(type.step_type ?? type.type ?? '')}  ${clean(type.label ?? type.name ?? '')}`),
      `${types.length} step type(s). Use --json for the full schemas to build steps from.`,
    ]
  }

  /** Prints a {@link hideTestInputs} projection: never pass a raw outcome, its outputs may echo the inputs. */
  test(outcome: FlowTestReport, waited = false): string[] {
    const lines = [
      `${outcome.flow ? `${outcome.flow.type} "${clean(outcome.flow.name)}" (${outcome.flow.sysId})` : 'Flow'}: ${outcome.success ? 'test dispatched' : 'test not accepted'}`
        + `${outcome.contextId ? `, context ${outcome.contextId}` : ''}`,
      ...(outcome.errorMessage ? [`Error: ${clean(outcome.errorMessage)}`] : []),
      ...(outcome.recordSysId ? [`Record: ${clean(outcome.trigger?.table)} ${outcome.recordSysId}`] : []),
    ]
    if (outcome.execution) {
      lines.push(`Run: ${clean(outcome.execution.state)}${outcome.execution.runTimeMs === null ? '' : `, ${outcome.execution.runTimeMs} ms`}`
        + `${outcome.execution.errorMessage ? `, error: ${clean(outcome.execution.errorMessage)}` : ''}`)
    }

    if (outcome.timedOut) lines.push('WARNING: stopped waiting at --timeout; the run was not cancelled.')
    if (outcome.contextReadError) lines.push(`WARNING: ${clean(outcome.contextReadError)}`)
    if (outcome.outputs) for (const [name, value] of Object.entries(outcome.outputs)) lines.push(`  output ${clean(name)}: ${show(value)}`)
    lines.push(testPassed(outcome, waited))
    return lines
  }

  unlock(result: FlowSafeEditReleaseResult): string[] {
    return [
      `Before: ${this.lockStatus(result.before)}`,
      `After:  ${this.lockStatus(result.after)}`,
      result.released ? 'Released your edit session. If a Flow Designer tab still has this flow open, its next save will fail.'
        : 'Nothing to release; nothing was written.',
    ]
  }

  unlockPreview(sysId: string, status: FlowSafeEditStatus): string[] {
    return [
      this.lockStatus(status),
      ...(status.canUserEdit && !status.currentEditor
        ? [`Preview only; to release your own session re-run with --confirm ${sysId}. An open Flow Designer tab's next save will then fail.`]
        : ['Nothing of yours to release.']),
    ]
  }

  update(result: ReturnType<typeof flowUpdateReport>): string[] {
    const lines = [`Flow "${clean(result.flow.name)}" (${result.flow.sysId}), ${clean(result.flow.status)}${result.flow.active ? ', active' : ''}`]
    if (result.unchanged) return [...lines, 'No changes; nothing written.', ...this.warnings(result.warnings)]
    lines.push(...result.changes.map(change => this.change(change)))
    if (result.keptSteps.length > 0) {
      lines.push(`Kept ${result.keptSteps.length} step(s) the manifest leaves out (orders ${result.keptSteps.map(step => step.order).join(', ')})`)
    }

    if (result.keptValues.length > 0) lines.push(`Kept values: ${result.keptValues.map(value => clean(value)).join(', ')}`)
    if (result.preview) return [...lines, ...this.warnings(result.warnings), 'Preview only; nothing written.']
    lines.push(
      ...(result.version ? [`Version: ${result.version.type} ${result.version.sysId}`] : []),
      `Edit lock: ${result.lock}`,
      ...(result.runtime ? [`Published runtime unchanged (verified); design-time changes: ${result.runtime.designTimeChanges.map(c => `${c.field} ${c.before} -> ${c.after}`).join(', ') || 'none'}`] : []),
      this.capture(result.capture, result.captureContext),
      ...this.warnings(result.warnings),
    )
    return lines
  }

  warnings(warnings: string[]): string[] {
    return warnings.map(warning => `WARNING: ${clean(warning)}`)
  }

  why(result: FlowWhyResult): string[] {
    const lines = [
      `Flow "${clean(result.flow.name)}" (${result.flow.sysId}) for ${clean(result.record.table)} ${clean(result.record.label)} (${result.record.sysId})`,
      'Flow state:', ...this.checks(result.state.checks).map(line => `  ${line}`),
      'Trigger:',
      result.trigger ? `  ${clean(result.trigger.type)} on ${clean(result.trigger.table ?? '(no table)')} (${result.trigger.operations.join(', ') || 'no operations'})` : '  none stored',
      `  table coverage: ${result.tableCoverage.covered === null ? 'n/a' : result.tableCoverage.covered ? 'covered' : 'NOT covered'}${result.tableCoverage.detail ? ` (${clean(result.tableCoverage.detail)})` : ''}`,
      'Condition now:',
      `  ${show(result.condition.value)}: ${result.condition.matched === null ? 'undetermined' : result.condition.matched ? 'matches' : 'does not match'}${result.condition.tested ? '' : ' (not fully tested)'}`,
      ...result.condition.groups.filter(group => group.untested || group.error).map(group => `  group ${clean(group.query)}: ${clean(group.untested ?? group.error)}`),
    ]
    if (result.referenceComparisons.length > 0) {
      lines.push('Reference warnings:', ...result.referenceComparisons.map(ref => `  ${clean(ref.field)}: ${clean(ref.message)}`))
    }

    lines.push(
      `Executions: ${result.executions.count}${result.executions.hasMore ? ` (showing ${result.executions.sampled})` : ''}`,
      ...result.executions.latest.map(run => `  ${run.sysId} ${clean(run.state)} ${clean(run.createdOn)} UTC${run.error ? ` error: ${clean(run.error)}` : ''}`),
      `Verdict: ${result.verdict}`,
      ...result.reasons.map(reason => `  - ${clean(reason)}`),
      clean(result.interpretation),
    )
    return lines
  }
}
