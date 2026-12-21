import type { WorkflowExport, WorkflowManager } from '@sonisoft/now-sdk-ext-core'

import { readFileSync } from 'node:fs'

import { usageError } from './exit-codes.js'

const SYS_ID = /^[0-9a-f]{32}$/i

/** How a command takes the workflow and the version: its own flag or argument, as the user types it. */
export interface DraftNames {
  version: string
  workflow: string
}

const DRAFT_NAMES: DraftNames = { version: '--version <draft version sys_id>', workflow: '--workflow <name or sys_id>' }

/** A JSON object from a flag value or a file, or a usage error that names the flag. */
function jsonObject(text: string, flag: string, notObject: string): Record<string, unknown> {
  const example = `${flag} takes a JSON object, for example {"name":"value"}.`
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw usageError(`${flag} is not valid JSON: ${(error as Error).message}`, [example])
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw usageError(notObject, [example])
  return parsed as Record<string, unknown>
}

/**
 * Merge `--vars-file` (a JSON object) and repeated `--var key=value` flags into one
 * variables object. Flags win over the file. Returns undefined when neither is given.
 */
export function parseVariables(vars: string[] | undefined, varsFile: string | undefined): Record<string, unknown> | undefined {
  let result: Record<string, unknown> | undefined
  if (varsFile) {
    let text: string
    try {
      text = readFileSync(varsFile, 'utf8')
    } catch (error) {
      throw usageError(`Cannot read the --vars-file ${varsFile}: ${(error as NodeJS.ErrnoException).code ?? (error as Error).message}`, ['--vars-file takes the path of a JSON file with variable values keyed by element.'])
    }

    result = { ...jsonObject(text, '--vars-file', `--vars-file must contain a JSON object of variable values: ${varsFile}`) }
  }

  for (const entry of vars ?? []) {
    const at = entry.indexOf('=')
    if (at <= 0) throw usageError(`--var must be key=value, got '${entry}'`, ['For example: --var duration=172800'])
    result = { ...result, [entry.slice(0, at).trim()]: entry.slice(at + 1) }
  }

  return result
}

/**
 * A command that edits a draft needs the workflow or the draft version. Checked before a credential is looked
 * for (checkInput), with the names the command itself uses: `nex workflow publish` has --version-id, and
 * `nex workflow discard` takes the workflow as its argument.
 */
export function requireDraftRef(workflow: string | undefined, version: string | undefined, names: DraftNames = DRAFT_NAMES): void {
  if (workflow || version) return
  throw usageError(`Name the draft to work on: pass ${names.workflow}, or ${names.version}.`, [
    'The draft is the version nex workflow checkout returns; nex workflow list shows which workflows are checked out, and by whom.',
  ])
}

/** A command that reads a version needs the workflow or the version. */
export function requireReadableRef(workflow: string | undefined, version: string | undefined): void {
  if (workflow || version) return
  throw usageError('Name the workflow: pass its name or sys_id as the argument, or --version <version sys_id>.', ['nex workflow list shows the workflows and their sys_ids.'])
}

/** A command that works on an export needs a workflow or a file, and not both. */
export function requireExportSource(workflow: string | undefined, file: string | undefined): void {
  if (workflow && file) {
    throw usageError('Give either a workflow or --file, not both.', ['The workflow argument reads the instance; --file reads a `nex workflow export` document and needs no instance.'])
  }

  if (!workflow && !file) {
    throw usageError('Name the workflow: pass its name or sys_id as the argument, or --file <export.json> with a `nex workflow export` document.', [
      'nex workflow list shows the workflows and their sys_ids.',
    ])
  }
}

/**
 * The draft version to edit: the version as given, otherwise the current user's
 * checked-out draft of the workflow.
 */
export async function resolveDraftVersion(wm: WorkflowManager, workflow?: string, version?: string, names: DraftNames = DRAFT_NAMES): Promise<string> {
  if (!workflow) {
    requireDraftRef(workflow, version, names)
    return version as string
  }

  const draft = await wm.getDraftVersion(workflow)
  if (version && version !== draft) {
    throw new Error(`Version ${version} is not your draft of '${workflow}' (that is ${draft}). Give one or the other.`)
  }

  return draft
}

/**
 * The version to read: `--version` as given, otherwise the current user's draft of the
 * workflow if they have one, else its published version.
 */
export async function resolveReadableVersion(wm: WorkflowManager, workflow?: string, version?: string): Promise<string> {
  if (version) return version
  requireReadableRef(workflow, version)
  const summary = await wm.resolveWorkflow(workflow as string)
  if (summary.checkedOutVersion?.byCurrentUser) return summary.checkedOutVersion.sysId
  if (summary.publishedVersionSysId) return summary.publishedVersionSysId
  if (summary.checkedOutVersion) return summary.checkedOutVersion.sysId
  throw new Error(`Workflow '${summary.name}' has no published or checked-out version.`)
}

/**
 * An activity on a version, by sys_id or by its (unique) name.
 */
export async function resolveActivity(wm: WorkflowManager, versionSysId: string, ref: string): Promise<string> {
  const definition = await wm.getWorkflowDefinition(versionSysId, { includeStatus: false, includeVariables: false })
  if (SYS_ID.test(ref)) {
    if (definition.activities.some(a => a.sysId === ref)) return ref
    throw new Error(`Activity ${ref} is not on workflow version ${versionSysId}.`)
  }

  const matches = definition.activities.filter(a => a.name.toLowerCase() === ref.toLowerCase())
  if (matches.length === 1) return matches[0].sysId
  if (matches.length === 0) {
    throw new Error(`No activity named '${ref}'. Activities: ${definition.activities.map(a => a.name).join(', ')}`)
  }

  throw new Error(`${matches.length} activities are named '${ref}'; use a sys_id: ${matches.map(a => a.sysId).join(', ')}`)
}

/**
 * Parse `--input` for Activity Designer activities: a JSON object.
 */
export function parseInput(input: string | undefined): Record<string, unknown> | undefined {
  if (input === undefined) return undefined
  return jsonObject(input, '--input', '--input must be a JSON object')
}

/**
 * An exit (wf_condition) of an activity, by sys_id or by name.
 */
export async function resolveExit(wm: WorkflowManager, versionSysId: string, activitySysId: string, ref: string): Promise<string> {
  const definition = await wm.getWorkflowDefinition(versionSysId, { includeStatus: false, includeVariables: false })
  const exits = definition.activities.find(a => a.sysId === activitySysId)?.conditions ?? []
  if (SYS_ID.test(ref)) {
    if (exits.some(c => c.sysId === ref)) return ref
    throw new Error(`Exit ${ref} does not belong to that activity.`)
  }

  const matches = exits.filter(c => c.name.toLowerCase() === ref.toLowerCase())
  if (matches.length === 1) return matches[0].sysId
  if (matches.length > 1) throw new Error(`${matches.length} exits are named '${ref}'; use a sys_id: ${matches.map(c => c.sysId).join(', ')}`)
  throw new Error(`The activity has no exit '${ref}'. Exits: ${exits.map(c => c.name).join(', ') || '(none)'}`)
}

/**
 * A workflow export to work on: read from `--file` (a `nex workflow export` document, no
 * instance needed) or exported from the instance.
 */
export async function loadWorkflowExport(
  wm: () => WorkflowManager, workflow: string | undefined, file: string | undefined, version: 'current' | 'draft' | 'published',
): Promise<WorkflowExport> {
  requireExportSource(workflow, file)
  if (file) {
    const hint = ['--file takes a document written by nex workflow export <workflow> --output <file>.']
    let parsed: Partial<WorkflowExport>
    try {
      parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<WorkflowExport>
    } catch (error) {
      throw usageError(`Cannot read ${file} as JSON: ${(error as NodeJS.ErrnoException).code ?? (error as Error).message}`, hint)
    }

    if (parsed?.format !== 'now-sdk-ext/legacy-workflow@1' || !Array.isArray(parsed.activities)) {
      throw usageError(`${file} is not a \`nex workflow export\` document.`, hint)
    }

    return parsed as WorkflowExport
  }

  return wm().exportWorkflow(workflow as string, { version })
}
