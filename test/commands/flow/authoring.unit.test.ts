import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {captureOutput} from '@oclif/test'
import {
  ActionDesignError, ActionDesigner, exportDefinitionToManifest, FlowAuthoringManager, FlowCaptureVerifier, FlowCopier, FlowExecutionReporter,
  FlowExecutionSettings, FlowHealth, FlowManifestExporter, FlowManifestUpdater, FlowPublisher, FlowRecordTester, FlowRemover,
  FlowSafeEdit, FlowUpdateError, FlowUpdater, FlowWhy, planFlowUpdate, refusalFor, ServiceNowInstance,
} from '@sonisoft/now-sdk-ext-core'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

import FlowActionTypeCreate from '../../../src/commands/flow/action-type/create.js'
import FlowActionTypeDelete from '../../../src/commands/flow/action-type/delete.js'
import FlowActionTypeListStepTypes from '../../../src/commands/flow/action-type/list-step-types.js'
import FlowActionTypeShow from '../../../src/commands/flow/action-type/show.js'
import FlowActionTypeTest from '../../../src/commands/flow/action-type/test.js'
import FlowActionTypeUpdate from '../../../src/commands/flow/action-type/update.js'
import FlowCopyVerified from '../../../src/commands/flow/copy-verified.js'
import FlowCreate from '../../../src/commands/flow/create.js'
import FlowDelete from '../../../src/commands/flow/delete.js'
import FlowExport from '../../../src/commands/flow/export.js'
import FlowHealthCommand from '../../../src/commands/flow/health.js'
import FlowPublish from '../../../src/commands/flow/publish.js'
import FlowReport from '../../../src/commands/flow/report.js'
import FlowRuns from '../../../src/commands/flow/runs.js'
import FlowSettings from '../../../src/commands/flow/settings.js'
import FlowTestRecord from '../../../src/commands/flow/test-record.js'
import FlowUnlock from '../../../src/commands/flow/unlock.js'
import FlowUpdate from '../../../src/commands/flow/update.js'
import FlowWhyCommand from '../../../src/commands/flow/why.js'
import {AuthenticatedCommand} from '../../../src/common/authenticated-command.js'
import {assertNoPlaceholders, isExportResult, parseRecordRef, readJsonObject, slim} from '../../../src/common/flow-authoring-command.js'
import {FlowAuthoringDisplayService, projectFlowAuthoringError} from '../../../src/services/flow-authoring-display.service.js'

const FLOW = 'f'.repeat(32)
const OTHER = 'e'.repeat(32)
const SET = 'a'.repeat(32)
const CTX = 'c'.repeat(32)
const ACTION = 'b'.repeat(32)

type Cmd = {run(): Promise<unknown>}
/**
 * A command with its flags INJECTED, bypassing oclif: no argv parsing and no --json serialization. Tests built
 * on it exercise checkInput(), run() and its returned result only; parsing and the printed document go through cli() below.
 */
function injected<T extends Cmd>(Class: new (...args: never[]) => T, flags: object, json = true): T & {errors: string[]; lines: string[]} {
  const lines: string[] = []
  const errors: string[] = []
  const command = Object.create(Class.prototype) as T & {checkInput(): void}
  return Object.assign(command, {errors, flags, instance: new ServiceNowInstance({alias: 'unit-test'}),
    jsonEnabled: () => json, lines, log: (line: string) => lines.push(line), logToStderr: (line: string) => errors.push(line),
    async run() {
      command.checkInput()
      return Class.prototype.run.call(command)
    }})
}

const ROOT = process.cwd()

/**
 * Run a command through oclif's own Command.run: real flag parsing (this.parse with the command's flags and base
 * flags, exactly as AuthenticatedCommand.init does) and real --json serialization of the returned result. Only
 * the rest of init() is replaced, so no logging is configured, no policy is installed and no credential is read.
 */
async function cli(Class: {run(argv: string[], opts: string): Promise<unknown>}, argv: string[]) {
  jest.spyOn(AuthenticatedCommand.prototype as never, 'init' as never).mockImplementation((async function (this: {
    args: unknown; checkInput(): void; ctor: typeof AuthenticatedCommand; flags: unknown; instance: ServiceNowInstance
    parse(options: object): Promise<{args: unknown; flags: unknown}>
  }) {
    const {args, flags} = await this.parse({args: this.ctor.args, baseFlags: AuthenticatedCommand.baseFlags,
      enableJsonFlag: this.ctor.enableJsonFlag, flags: this.ctor.flags, strict: this.ctor.strict})
    this.flags = flags
    this.args = args
    this.checkInput()
    this.instance = new ServiceNowInstance({alias: 'unit-test'})
  }) as never)
  // this.log goes out through console.log, which jest decorates; write it to the stream captureOutput reads.
  jest.spyOn(console, 'log').mockImplementation((...parts: unknown[]) => {
    process.stdout.write(parts.map(String).join(' ') + '\n')
  })
  jest.spyOn(console, 'error').mockImplementation((...parts: unknown[]) => {
    process.stderr.write(parts.map(String).join(' ') + '\n')
  })
  return captureOutput(async () => Class.run(argv, ROOT), {stripAnsi: true})
}

const target = {active: false, draft: true, latestSnapshot: '', masterSnapshot: '', name: 'P1 note', scope: 'global',
  status: 'draft', sysId: FLOW, type: 'flow' as const, updatedOn: '', versionRecord: ''}
const captured = {attempts: 2, expectedVersionSysId: OTHER, flowSysId: FLOW, records: [], status: 'captured' as const, updateSetSysId: SET}
const context = {aligned: true as const, effective: {name: 'STORY-1', sysId: SET}, intended: {application: 'global', name: 'STORY-1', state: 'in progress', sysId: SET}}
const version = {createdOn: '', flow: FLOW, sysId: OTHER, type: 'Autosave', updatedOn: ''}

function updateResult(overrides: object = {}) {
  return {capture: captured, captureContext: context, changes: [{after: 'priority=2', before: 'priority=1', component: 'trigger' as const, input: 'condition'}],
    definition: {big: true}, flow: {active: false, name: 'P1 note', status: 'draft', sysId: FLOW}, keptSteps: [{kind: 'action' as const, name: 'Log', order: 1}],
    keptValues: [], lock: 'released' as const, patchDocument: 'mutation {}', plan: {} as never, preview: false, unchanged: false, version, warnings: [], ...overrides}
}

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'nex-flow-authoring-'))
  process.exitCode = undefined
})
afterEach(async () => {
  jest.restoreAllMocks()
  process.exitCode = undefined
  await rm(dir, {force: true, recursive: true})
})

async function file(name: string, content: unknown): Promise<string> {
  const path = join(dir, name)
  await writeFile(path, typeof content === 'string' ? content : JSON.stringify(content))
  return path
}

describe('shared helpers', () => {
  it('reads a JSON object, strips a byte-order mark, and refuses anything else', async () => {
    expect(await readJsonObject(await file('a.json', '\uFEFF{"name":"x"}'))).toEqual({name: 'x'})
    await expect(readJsonObject(await file('b.json', '[1]'))).rejects.toThrow(/must be a JSON object/)
    await expect(readJsonObject(await file('c.json', 'name: x'))).rejects.toThrow(/not valid JSON/)
    await expect(readJsonObject(join(dir, 'missing.json'))).rejects.toThrow(/Cannot read/)
  })

  it('refuses a placeholder that is a whole value or a field of an encoded field map, not other text', () => {
    for (const value of ['[redacted]', 'user_password=[redacted]^name=Bob^EQ', 'nameLIKEa^api_token=[redacted]']) {
      expect(() => assertNoPlaceholders({actions: [{inputs: {values: value}}]})).toThrow('actions.0.inputs.values')
    }

    for (const value of ['gs.info("[redacted]")', 'name=[redacted] text', '', null]) {
      expect(() => assertNoPlaceholders({actions: [{inputs: {values: value}}]})).not.toThrow()
    }
  })

  it('an export whose encoded field map cannot be decoded is still masked, and refused on resubmission', () => {
    const {manifest} = exportDefinitionToManifest({actionInstances: [{actionTypeSysId: ACTION, inputs: [{name: 'values', parameter: {type: 'template_value'},
      value: {value: 'name=Bob^user_password=sentinel-t1^name=Al'}}], order: 1}], name: 'P1', triggerInstances: [], type: 'flow'}, {}, {maskSensitive: true})
    expect(manifest.actions?.[0].inputs).toEqual({values: 'name=Bob^user_password=[redacted]^name=Al'})
    expect(() => assertNoPlaceholders(manifest)).toThrow(/placeholder/)
  })

  it('parses <table>:<record>, keeping colons in the record', () => {
    expect(parseRecordRef('incident:INC0010001')).toEqual({record: 'INC0010001', table: 'incident'})
    expect(parseRecordRef('u_x:a:b')).toEqual({record: 'a:b', table: 'u_x'})
    for (const bad of ['incident', ':x', 'incident:', 'Bad Table:x']) expect(() => parseRecordRef(bad)).toThrow(/--record/)
  })

  it('recognises an export result, and slims large payloads unless --full', () => {
    expect(isExportResult({manifest: {}, success: true, unsupported: []})).toBe(true)
    expect(isExportResult({name: 'x', trigger: {}})).toBe(false)
    const result = {definition: {}, plan: {contentPatch: {}, steps: [1], trigger: {condition: 'a', definition: {}, insert: {}}}, rawResponse: 1, x: 1}
    expect(slim(result, false)).toEqual({plan: {steps: [1], trigger: {condition: 'a'}}, x: 1})
    expect(slim(result, true)).toBe(result)
  })
})

describe('nex flow create', () => {
  const created = {capture: captured, captureContext: context, definition: {big: true}, editLock: {status: 'released' as const}, flowSysId: FLOW,
    name: 'P1 note', stage: 'complete' as const, success: true, type: 'flow' as const, version, warnings: []}

  it('reads --file once: a pipe has nothing left for a second read', async () => {
    const path = await file('once.json', {name: 'P1 note', type: 'flow'})
    const command = Object.assign(Object.create(FlowCreate.prototype), {flags: {file: path}}) as {checkInput(): void; readDocument(): Promise<Record<string, unknown>>}
    command.checkInput()
    // What a second reader of a pipe would find.
    await writeFile(path, '')
    expect(await command.readDocument()).toEqual({name: 'P1 note', type: 'flow'})
  })

  it('parses flags and calls core with the manifest, the scope and dry-run', async () => {
    const create = jest.spyOn(FlowAuthoringManager.prototype, 'createFlowFromManifest').mockResolvedValue(created as never)
    const path = await file('flow.json', {name: 'P1 note', trigger: {type: 'record_create'}})
    const {error} = await cli(FlowCreate, ['--dry-run', '-f', path, '--scope', 'global'])
    expect(error).toBeUndefined()
    expect(create).toHaveBeenCalledWith({name: 'P1 note', scope: 'global', trigger: {type: 'record_create'}}, {dryRun: true})
  })

  it('--json prints one document without the definition and no progress text', async () => {
    jest.spyOn(FlowAuthoringManager.prototype, 'createFlowFromManifest').mockResolvedValue(created as never)
    const {stdout} = await cli(FlowCreate, ['--file', await file('f.json', {name: 'P1 note'}), '--json'])
    const document = JSON.parse(stdout) as Record<string, unknown>
    expect(document.definition).toBeUndefined()
    expect(document.flowSysId).toBe(FLOW)
    expect(stdout).not.toContain('Creating')
  })

  it('turns a plain export with a Top Level Try / Catch into errorHandling', async () => {
    const create = jest.spyOn(FlowAuthoringManager.prototype, 'createFlowFromManifest').mockResolvedValue(created as never)
    // As nex flow export writes it (without --json): the try block has no order, the catch holds the handler's actions.
    const plain = {actions: [{inputs: {log_message: 'a'}, order: 1, type: 'Log'}, {inputs: {log_message: '{{error.message}}'}, order: 3, parentOrder: 2, type: 'Log'}],
      logic: [{type: 'top level try'}, {inputs: {enabled: '1'}, order: 2, type: 'top level catch'}],
      name: 'X', scope: 'global', trigger: {table: 'incident', type: 'record_create'}, type: 'flow'}
    await injected(FlowCreate, {'dry-run': true, file: await file('plain.json', plain), full: false}).run()
    const sent = create.mock.calls[0][0] as Record<string, unknown>
    expect(sent.errorHandling).toEqual({actions: [{inputs: {log_message: '{{error.message}}'}, type: 'Log'}]})
    expect(sent.logic).toBeUndefined()
    expect(sent.actions).toEqual([{inputs: {log_message: 'a'}, order: 1, type: 'Log'}])
  })

  it('prints the created line and the capture line', async () => {
    jest.spyOn(FlowAuthoringManager.prototype, 'createFlowFromManifest').mockResolvedValue(created as never)
    const target = injected(FlowCreate, {'dry-run': false, file: await file('f.json', {name: 'P1 note'}), full: false}, false)
    await target.run()
    expect(target.lines).toContain(`Created draft flow "P1 note" (${FLOW})`)
    expect(target.lines).toContain(`Update set: captured in STORY-1 (${SET}) as sys_hub_flow_${FLOW}, version ${OTHER}, after 2 poll(s)`)
  })

  it('turns an export result into a create manifest, and refuses a conflicting --scope', async () => {
    const create = jest.spyOn(FlowAuthoringManager.prototype, 'createFlowFromManifest').mockResolvedValue(created as never)
    const exported = {flow: {}, manifest: {actions: [], name: 'X', scope: 'global', trigger: {type: 'record_create'}}, success: true, unsupported: [], warnings: []}
    await injected(FlowCreate, {'dry-run': true, file: await file('e.json', exported), full: false, name: 'Copy'}).run()
    expect(create.mock.calls[0][0]).toMatchObject({name: 'Copy', scope: 'global'})
    await expect(injected(FlowCreate, {file: await file('s.json', {name: 'X', scope: 'global'}), scope: OTHER}).run()).rejects.toThrow(/differs/)
  })

  it('exits 1 when the flow was not created', async () => {
    jest.spyOn(FlowAuthoringManager.prototype, 'createFlowFromManifest').mockResolvedValue({draftDisposition: 'not_created', errorMessage: 'bad type',
      name: 'X', stage: 'validated', success: false, type: 'flow', warnings: []} as never)
    const target = injected(FlowCreate, {'dry-run': false, file: await file('f.json', {name: 'X'}), full: false}, false)
    await target.run()
    expect(process.exitCode).toBe(1)
    expect(target.lines[1]).toBe('Flow "X" was not created: stopped at validated: bad type')
  })
})

describe('nex flow update', () => {
  it('parses flags and calls core with preview and allowPublished; --preview sends no write', async () => {
    const update = jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest').mockResolvedValue(updateResult({preview: true, version: null}) as never)
    const resolve = jest.spyOn(FlowCaptureVerifier.prototype, 'resolveContext')
    const {error, stdout} = await cli(FlowUpdate, ['--allow-published', '-f', await file('c.json', {trigger: {condition: 'priority=2'}}),
      '--flow', 'P1 note', '--preview', '--update-set', SET])
    expect(error).toBeUndefined()
    expect(update).toHaveBeenCalledWith('P1 note', {trigger: {condition: 'priority=2'}}, {allowPublished: true, preview: true})
    expect(resolve).not.toHaveBeenCalled()
    expect(stdout.trim().split('\n').at(-1)).toBe('Preview only; nothing written.')
  })

  it('masks a changed field map with a credential field, planned by the real planner, in text and --json', async () => {
    const saved = {actionInstances: [{actionType: {name: 'Create Record'}, actionTypeSysId: ACTION, id: OTHER, inputs: [{name: 'values', parameter: {type: 'template_value'},
      value: 'name=Bob^user_password=sentinel-p1'}], order: '1', uiUniqueIdentifier: 'ui-1'}], id: FLOW, name: 'P1', scope: 'global', triggerInstances: [], type: 'flow'}
    const plan = await planFlowUpdate(saved, {actions: [{inputs: {values: {name: 'Al', user_password: 'sentinel-p2'}}, order: 1}]})
    jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest').mockResolvedValue(updateResult({changes: plan.changes, plan, preview: true}) as never)
    const path = await file('values.json', {actions: []})
    for (const extra of [[], ['--json'], ['--json', '--full']]) {
      const {stderr, stdout} = await cli(FlowUpdate, ['--flow', FLOW, '--file', path, '--preview', ...extra])
      expect(stdout + stderr).not.toContain('sentinel-p')
      expect(stdout).toContain('[redacted]')
    }
  })

  it('prints one line per change, the kept steps, version, lock and capture', async () => {
    jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest').mockResolvedValue(updateResult() as never)
    const target = injected(FlowUpdate, {file: await file('c.json', {}), flow: FLOW, full: false}, false)
    await target.run()
    expect(target.lines).toEqual(expect.arrayContaining([
      'trigger.condition: "priority=1" -> "priority=2"',
      'Kept 1 step(s) the manifest leaves out (orders 1)',
      `Version: Autosave ${OTHER}`,
      'Edit lock: released',
    ]))
  })

  it('accepts an export --json document and sends its manifest', async () => {
    const update = jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest').mockResolvedValue(updateResult({unchanged: true}) as never)
    await injected(FlowUpdate, {file: await file('e.json', {manifest: {name: 'P1'}, success: true, unsupported: []}), flow: FLOW, full: false}).run()
    expect(update.mock.calls[0][1]).toEqual({name: 'P1'})
  })

  it('the result returned for --json leaves out the definition, patch document and plan internals', async () => {
    jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest').mockResolvedValue(updateResult() as never)
    const target = injected(FlowUpdate, {file: await file('c.json', {}), flow: FLOW, full: false})
    const result = await target.run() as Record<string, unknown>
    expect(result.definition).toBeUndefined()
    expect(result.patchDocument).toBeUndefined()
    expect(result.changes).toHaveLength(1)
    expect(target.lines).toEqual([])
  })

  it.each([
    {full: false, json: false, preview: true}, {full: true, json: false, preview: false},
    {full: false, json: true, preview: false}, {full: true, json: true, preview: false},
    {full: false, json: true, preview: true}, {full: true, json: true, preview: true},
  ])('masks both sides with core in text and serialized JSON (%j)', async ({full, json, preview}) => {
    const sensitive = {after: {value: 'SECRET-new'}, before: 'SECRET-old', component: 'action', input: 'opaque', order: 2, sensitive: true}
    const ordinary = updateResult().changes[0]
    const raw = {changeSet: 'SECRET-set', definition: 'SECRET-definition', patch: 'SECRET-patch', patchDocument: 'SECRET-document',
      rawResponse: {body: 'SECRET-body'}, reduced: 'SECRET-manifest', warnings: ['SECRET-warning']}
    const result = updateResult({...raw, changes: [sensitive, ordinary], preview,
      plan: {...raw, changes: [{...sensitive, before: 'SECRET-plan'}, ordinary]}})
    const update = jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest').mockResolvedValue(result as never)
    const manifest = {actions: [{inputs: {opaque: 'SECRET-new'}, order: 2}]}
    const {error, stdout, stderr} = await cli(FlowUpdate, ['--flow', FLOW, '-f', await file('c.json', manifest),
      ...(full ? ['--full'] : []), ...(json ? ['--json'] : []), ...(preview ? ['--preview'] : [])])
    expect(error).toBeUndefined()
    expect(update.mock.calls[0][1]).toEqual(manifest)
    expect(stdout + stderr).not.toContain('SECRET-')
    if (json) {
      const report = JSON.parse(stdout)
      const expected = [{...sensitive, after: '[redacted]', before: '[redacted]'}, ordinary]
      expect(report.changes).toEqual(expected)
      expect(report.plan.changes).toEqual(expected)
    } else {
      expect(stdout).toContain('action 2.opaque: "[redacted]" -> "[redacted]"')
      expect(stdout).toContain('trigger.condition: "priority=1" -> "priority=2"')
    }

    expect(sensitive.before).toBe('SECRET-old')
    expect(sensitive.after).toEqual({value: 'SECRET-new'})
  })

  it.each([true, false])('withholds provider errors before logging or rendering (json=%s)', async json => {
    const failure = new FlowUpdateError('update_incomplete', {cause: new Error('SECRET-body'), flowSysId: FLOW, lock: 'released',
      path: 'SECRET-path', problems: [{message: 'SECRET-problem', path: 'x'}], stage: 'patch_acknowledged'})
    Object.assign(failure, {detail: {plan: {changes: ['SECRET-plan']}}})
    jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest').mockRejectedValue(failure as never)
    const parent = jest.spyOn(AuthenticatedCommand.prototype as never, 'catch').mockResolvedValue(undefined as never)
    const command = injected(FlowUpdate, {file: await file('c.json', {}), flow: FLOW, full: true}, json)
    await command.run().catch(error => (command as unknown as {catch(error: Error): Promise<void>}).catch(error))
    const rendered = (parent as jest.Mock).mock.calls[0][0] as Error & {flowAuthoring: object}
    expect(rendered.message + JSON.stringify(rendered)).not.toContain('SECRET-')
    expect(rendered.flowAuthoring).toMatchObject({code: 'update_incomplete', detail: {flowSysId: FLOW, stage: 'patch_acknowledged'}})
  })

  it('does not pass through unexpected updater exceptions containing raw responses', async () => {
    jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest').mockRejectedValue(new Error('SECRET-response') as never)
    await expect(injected(FlowUpdate, {file: await file('c.json', {}), flow: FLOW}).run()).rejects.toThrow(/^Flow update failed\./)
  })

  it('capture status stale prints a warning and exits 0', async () => {
    jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest').mockResolvedValue(updateResult({
      capture: {...captured, diagnosis: 'the row names an older version', status: 'stale'}}) as never)
    const target = injected(FlowUpdate, {file: await file('c.json', {}), flow: FLOW, full: false}, false)
    await target.run()
    expect(target.lines).toContain('WARNING: update-set capture stale: the row names an older version')
    expect(process.exitCode).toBeUndefined()
  })

  it('--update-set mismatch is refused before any write', async () => {
    jest.spyOn(FlowCaptureVerifier.prototype, 'resolveContext').mockResolvedValue(context)
    const update = jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest')
    await expect(injected(FlowUpdate, {file: await file('c.json', {}), flow: FLOW, 'update-set': OTHER}).run())
      .rejects.toMatchObject({code: 'update_set_mismatch', message: expect.stringContaining('STORY-1')})
    expect(update).not.toHaveBeenCalled()
  })

  it('a published flow without --allow-published is refused, naming the flag', async () => {
    const parent = jest.spyOn(AuthenticatedCommand.prototype as never, 'catch').mockResolvedValue(undefined as never)
    const target = injected(FlowUpdate, {flow: FLOW}, false) as unknown as {catch(error: Error): Promise<void>}
    await target.catch(new FlowUpdateError('flow_published', {flowSysId: FLOW}))
    const rendered = (parent as jest.Mock).mock.calls[0][0] as Error & {code: string; flowAuthoring: {code: string}; oclif: {exit: number}}
    expect(rendered.code).toBe('flow_published')
    expect(rendered.oclif.exit).toBe(1)
    expect(rendered.message).toContain('--allow-published')
  })
})

describe('error mapping', () => {
  it('maps a core flow error to its code, detail and remediation; anything else passes through', async () => {
    const parent = jest.spyOn(AuthenticatedCommand.prototype as never, 'catch').mockResolvedValue(undefined as never)
    const target = injected(FlowPublish, {flow: FLOW}, true) as unknown as {catch(error: Error): Promise<void>}
    await target.catch(new ActionDesignError('action_create_partial', {status: 'parent_created_definition_unverified', sysId: ACTION}))
    const rendered = (parent as jest.Mock).mock.calls[0][0] as Error & {flowAuthoring: {code: string; detail: object; remediation: string[]}}
    expect(rendered.flowAuthoring.code).toBe('action_create_partial')
    expect(rendered.flowAuthoring.detail).toMatchObject({sysId: ACTION})
    expect(rendered.flowAuthoring.remediation[0]).toContain(`nex flow action-type delete --sys-id ${ACTION} --confirm ${ACTION}`)
    const other = new Error('boom')
    await target.catch(other)
    expect((parent as jest.Mock).mock.calls[1][0]).toBe(other)
  })

  it('a policy refusal renders through the base class with its remediation', async () => {
    const target = injected(FlowPublish, {flow: FLOW}, false) as unknown as {catch(error: Error): Promise<void>}
    await expect(target.catch(refusalFor('execute', 'command-line flag'))).rejects.toMatchObject({
      oclif: {exit: 4}, suggestions: expect.arrayContaining([expect.stringContaining('nex policy status')]),
    })
  })

  it('never puts causes into the projected detail', () => {
    const error = new FlowUpdateError('update_incomplete', {cause: new Error('secret body'), flowSysId: FLOW, lock: 'released', stage: 'patch_acknowledged'})
    const failure = projectFlowAuthoringError(error)
    expect(JSON.stringify(failure.detail)).not.toContain('secret body')
    expect(failure.detail).toMatchObject({flowSysId: FLOW, lock: 'released', stage: 'patch_acknowledged'})
  })
})

describe('nex flow export', () => {
  const exported = {flow: {active: false, name: 'P1', scope: 'global', status: 'draft', sysId: FLOW, type: 'flow' as const},
    manifest: {actions: [], name: 'P1', trigger: {type: 'record_create'}}, source: 'processflow' as const, success: true, unsupported: [], warnings: ['w1']}

  it('resolves a name, prints only the manifest on stdout and warnings on stderr', async () => {
    jest.spyOn(FlowUpdater.prototype, 'resolveTarget').mockResolvedValue(target)
    const exportCall = jest.spyOn(FlowManifestExporter.prototype, 'export').mockResolvedValue(exported as never)
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const cmd = injected(FlowExport, {'action-type-by': 'name', flow: 'P1 note'}, false)
    await cmd.run()
    expect(exportCall).toHaveBeenCalledWith(FLOW, {actionTypeBy: 'name', maskSensitive: true})
    expect(JSON.parse(String(write.mock.calls[0][0]))).toEqual(exported.manifest)
    expect(cmd.errors).toEqual(['WARNING: w1'])
    expect(cmd.lines).toEqual([])
  })

  it('--out writes the manifest file; with --json on, run() returns the whole result', async () => {
    jest.spyOn(FlowManifestExporter.prototype, 'export').mockResolvedValue(exported as never)
    const out = join(dir, 'out.json')
    const result = await injected(FlowExport, {'action-type-by': 'sysId', flow: FLOW, out}).run()
    expect(JSON.parse(await readFile(out, 'utf8'))).toEqual(exported.manifest)
    expect(result).toMatchObject({success: true, warnings: ['w1']})
  })

  it('masks a neutral-named password input through the real exporter, in both modes, and create/update refuse the file', async () => {
    const definition = {actionInstances: [{actionTypeSysId: ACTION, inputs: [{name: 'pin', parameter: {type: 'password2'}, value: {value: 'sentinel-export-1'}},
      {name: 'note', parameter: {type: 'string'}, value: {value: 'plain'}}], order: 1}], name: 'P1', triggerInstances: [], type: 'flow'}
    jest.spyOn(FlowManifestExporter.prototype, 'export').mockImplementation(async (_id, options) =>
      ({source: 'processflow', success: true, ...exportDefinitionToManifest(definition, {}, {maskSensitive: options?.maskSensitive})}))
    const create = jest.spyOn(FlowAuthoringManager.prototype, 'createFlowFromManifest')
    const update = jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest')
    for (const extra of [[], ['--for-create'], ['--json']]) {
      const {stderr, stdout} = await cli(FlowExport, ['--flow', FLOW, ...extra])
      expect(stdout + stderr).not.toContain('sentinel-export-1')
      const document = JSON.parse(stdout)
      expect((document.manifest ?? document).actions[0].inputs).toEqual({note: 'plain', pin: '[redacted]'})
      if (extra[0] === '--json') expect(document.masked).toEqual(['action 1 input "pin"'])
      else expect(stderr).toContain('action 1 input "pin"')
      const path = await file('masked.json', stdout)
      await expect(injected(FlowCreate, {file: path}).run()).rejects.toMatchObject({code: 'redacted_placeholder'})
      await expect(injected(FlowUpdate, {file: path, flow: FLOW, preview: true}).run()).rejects.toThrow('actions.0.inputs.pin')
    }

    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('maps a failed export to its reason with exit 1', async () => {
    jest.spyOn(FlowManifestExporter.prototype, 'export').mockResolvedValue({failureReason: 'not_found', success: false, unsupported: [], warnings: []} as never)
    await expect(injected(FlowExport, {flow: FLOW}).run()).rejects.toMatchObject({code: 'not_found', oclif: {exit: 1}})
  })
})

describe('nex flow publish', () => {
  const published = {active: true, capture: captured, captureContext: context, flowSysId: FLOW, lease: {status: 'absent'}, masterSnapshot: 'snap',
    rawResponse: {big: true}, scope: 'global', status: 'published', type: 'flow', version: {...version, type: 'Activate/Publish'},
    versionRecord: OTHER, via: 'processflow/snapshot', warnings: []}

  it('publishes a flow with verifyCapture and prints the published line', async () => {
    const publish = jest.spyOn(FlowPublisher.prototype, 'publish').mockResolvedValue(published as never)
    const cmd = injected(FlowPublish, {flow: FLOW, full: false, 'verify-capture': false}, false)
    await cmd.run()
    expect(publish).toHaveBeenCalledWith({flowSysId: FLOW, verifyCapture: false})
    expect(cmd.lines[1]).toBe(`Published flow ${FLOW}: active, snapshot snap, version ${OTHER} (status published, via processflow/snapshot)`)
  })

  it('the result returned for --json omits rawResponse', async () => {
    jest.spyOn(FlowPublisher.prototype, 'publish').mockResolvedValue(published as never)
    expect(await injected(FlowPublish, {flow: FLOW, full: false, 'verify-capture': true}).run()).not.toHaveProperty('rawResponse')
  })

  it('activates actions; a failed bulk result exits 1', async () => {
    const activate = jest.spyOn(FlowPublisher.prototype, 'activateArtifacts').mockResolvedValue({results: [
      {raw: {}, success: true, sysId: ACTION}, {errorMessage: 'nope', raw: {}, success: false, sysId: OTHER}],
    summary: {failed: 1, succeeded: 1, total: 2}, via: 'wfa_fluent'})
    const cmd = injected(FlowPublish, {action: [ACTION, OTHER], 'allow-script-fallback': true}, false)
    await cmd.run()
    expect(activate).toHaveBeenCalledWith({actionSysIds: [ACTION, OTHER], allowScriptFallback: true})
    expect(process.exitCode).toBe(1)
    expect(cmd.lines).toContain(`  FAIL ${OTHER}: nope`)
  })

  it('refuses a non-sys_id action before any call', async () => {
    const activate = jest.spyOn(FlowPublisher.prototype, 'activateArtifacts')
    await expect(injected(FlowPublish, {action: ['my action']}).run()).rejects.toThrow(/sys_ids/)
    expect(activate).not.toHaveBeenCalled()
  })
})

describe('nex flow health', () => {
  it('prints one line per check and exits 1 when not ok', async () => {
    const status = jest.spyOn(FlowHealth.prototype, 'getStatus').mockResolvedValue({
      checks: [{detail: 'no master snapshot', name: 'Published', ok: false}, {detail: '2', name: 'Engine version', ok: true},
        {detail: 'n/a', informational: true, name: 'Table registrations', ok: true}],
      flow: {name: 'P1', sysId: FLOW, type: 'flow'}, ok: false})
    const cmd = injected(FlowHealthCommand, {flow: FLOW}, false)
    await cmd.run()
    expect(status).toHaveBeenCalledWith(FLOW)
    expect(cmd.lines).toEqual(expect.arrayContaining(['FAIL  Published: no master snapshot', 'ok    Engine version: 2',
      'info  Table registrations: n/a']))
    // The hint goes to stderr, as every hint: stdout is the result.
    expect(cmd.lines.join('\n')).not.toContain('flow publish')
    expect(process.exitCode).toBe(1)
  })

  it('--instance checks publish readiness; with --json on, run() returns it and prints nothing', async () => {
    jest.spyOn(FlowHealth.prototype, 'checkPublishReadiness').mockResolvedValue({checks: [], ok: true})
    const cmd = injected(FlowHealthCommand, {instance: true})
    expect(await cmd.run()).toEqual({checks: [], ok: true})
    expect(cmd.lines).toEqual([])
    expect(process.exitCode).toBeUndefined()
  })
})

describe('nex flow why', () => {
  it('splits --record and passes the limit', async () => {
    const explain = jest.spyOn(FlowWhy.prototype, 'explain').mockResolvedValue({
      condition: {groups: [], matched: true, tested: true, value: 'priority=1'}, executions: {count: 0, hasMore: false, latest: [], sampled: 0},
      flow: {active: true, name: 'P1', sysId: FLOW, type: 'flow'}, interpretation: 'evidence only', reasons: ['matches now'],
      record: {label: 'INC0010001', sysId: OTHER, table: 'incident'}, referenceComparisons: [], state: {checks: [], ok: true},
      tableCoverage: {ancestors: [], covered: true, triggerTable: 'incident'}, trigger: null, verdict: 'eligible_now'} as never)
    const cmd = injected(FlowWhyCommand, {flow: 'P1', limit: 5, record: 'incident:INC0010001'}, false)
    await cmd.run()
    expect(explain).toHaveBeenCalledWith({contextLimit: 5, flow: 'P1', record: 'INC0010001', recordTable: 'incident'})
    expect(cmd.lines).toContain('Verdict: eligible_now')
  })
})

describe('nex flow report and runs', () => {
  it('report calls core with the context id and maps a failed report', async () => {
    const report = jest.spyOn(FlowExecutionReporter.prototype, 'getFlowExecutionReport').mockResolvedValue({
      execution: {ageSeconds: 5, clock: 'instance', errorMessage: null, isTestRun: false, kind: 'flow', name: 'P1', runTimeMs: 10,
        sourceRecord: null, sourceTable: null, startedUtc: '2026-01-01 00:00:00', state: 'COMPLETE', sysId: CTX}, failedSteps: [], success: true})
    const cmd = injected(FlowReport, {'context-id': CTX}, false)
    await cmd.run()
    expect(report).toHaveBeenCalledWith(CTX)
    expect(cmd.lines[0]).toBe(`Run ${CTX} "P1" (flow): COMPLETE`)
    report.mockResolvedValue({errorMessage: 'gone', success: false})
    await expect(injected(FlowReport, {'context-id': CTX}).run()).rejects.toMatchObject({code: 'report_failed', oclif: {exit: 1}})
    await expect(injected(FlowReport, {'context-id': 'nope'}).run()).rejects.toThrow(/sys_id/)
  })

  it('runs passes the filters and resolves a flow name', async () => {
    jest.spyOn(FlowUpdater.prototype, 'resolveTarget').mockResolvedValue(target)
    const list = jest.spyOn(FlowExecutionReporter.prototype, 'listFlowExecutions').mockResolvedValue({executions: [], hasMore: false, success: true})
    const cmd = injected(FlowRuns, {active: true, flow: 'P1 note', limit: 5, record: OTHER})
    await cmd.run()
    expect(list).toHaveBeenCalledWith({activeOnly: true, flowSysId: FLOW, limit: 5, sourceRecord: OTHER})
    expect(cmd.lines).toEqual([])
  })
})

describe('nex flow test-record', () => {
  it('tests a flow against a record, waits, and exits 1 when the run did not pass', async () => {
    const test = jest.spyOn(FlowRecordTester.prototype, 'testFlowWithRecord').mockResolvedValue({contextId: CTX,
      execution: {errorMessage: 'boom', runTimeMs: 1, state: 'ERROR', sysId: CTX}, passed: false, success: true})
    await injected(FlowTestRecord, {flow: FLOW, 'payload-shape': 'core', record: OTHER, timeout: 30, wait: true}).run()
    expect(test).toHaveBeenCalledWith({flowId: FLOW, payloadShape: 'core', recordSysId: OTHER, timeoutSeconds: 30, wait: true})
    expect(process.exitCode).toBe(1)
  })

  it('tests a subflow with --inputs', async () => {
    const test = jest.spyOn(FlowRecordTester.prototype, 'testSubflow').mockResolvedValue({passed: true, success: true})
    await injected(FlowTestRecord, {flow: FLOW, inputs: '{"n":"1"}', 'payload-shape': 'full', timeout: 60, wait: false}).run()
    expect(test).toHaveBeenCalledWith({flowId: FLOW, inputs: {n: '1'}, payloadShape: 'full', timeoutSeconds: 60, wait: false})
    expect(process.exitCode).toBeUndefined()
  })

  it('rejects --record together with --inputs when parsing, and needs one of them', async () => {
    const test = jest.spyOn(FlowRecordTester.prototype, 'testSubflow')
    const both = await cli(FlowTestRecord, ['-f', FLOW, '-r', OTHER, '-i', '{}'])
    expect(both.error?.message).toMatch(/--record and --inputs cannot be used together/)
    expect(test).not.toHaveBeenCalled()
    await expect(injected(FlowTestRecord, {flow: FLOW}).run()).rejects.toThrow(/--record/)
  })

  describe('a flag error never shows the --inputs value', () => {
    const SENTINEL = 'sentinel-argv-91c2'
    const INPUTS = `--inputs={"token":"${SENTINEL}"}`
    const cases: Array<[string, string[], RegExp]> = [
      ['a --record/--inputs conflict', ['-f', FLOW, '-r', OTHER, INPUTS], /--record and --inputs cannot be used together/],
      ['a conflict with -i first', ['-f', FLOW, '-i', `{"token":"${SENTINEL}"}`, '-r', OTHER], /--record and --inputs cannot be used together/],
      ['an unknown flag', ['-f', FLOW, INPUTS, '--bogus'], /could not be parsed/],
    ]

    for (const [name, argv, message] of cases) {
      it(`${name}, in text`, async () => {
        const test = jest.spyOn(FlowRecordTester.prototype, 'testSubflow')
        const {error, stderr, stdout} = await cli(FlowTestRecord, argv)
        expect(error?.message).toMatch(message)
        expect(`${error?.message}${stdout}${stderr}${JSON.stringify(error)}`).not.toContain(SENTINEL)
        expect(error).not.toHaveProperty('parse')
        expect(error?.cause).toBeUndefined()
        expect((error as {oclif?: {exit?: number}}).oclif?.exit).toBe(2)
        expect(test).not.toHaveBeenCalled()
      })

      it(`${name}, under --json`, async () => {
        const {stderr, stdout} = await cli(FlowTestRecord, [...argv, '--json'])
        expect(stdout + stderr).not.toContain(SENTINEL)
        const document = JSON.parse(stdout) as {error: Record<string, unknown>}
        expect(document.error.message).toMatch(message)
        expect(document.error).not.toHaveProperty('parse')
        expect(document.error).not.toHaveProperty('cause')
        expect(document.error.oclif).toEqual({exit: 2})
        // The same exit status oclif gives its own parse error under --json (it reads exitCode, not oclif.exit).
        const exitCode = process.exitCode
        process.exitCode = undefined
        const original = await cli(FlowTestRecord, ['-f', FLOW, '-r', OTHER, '--bogus', '--json'])
        expect((JSON.parse(original.stdout) as {error: {oclif: unknown}}).error.oclif).toEqual({exit: 2})
        expect(exitCode).toBe(process.exitCode)
      })
    }

    it('keeps oclif\'s own message when --inputs was not given', async () => {
      const {error} = await cli(FlowTestRecord, ['-f', FLOW, '-r', OTHER, '--bogus'])
      expect(error?.message).toMatch(/--bogus/)
    })
  })

  it('masks input values the instance echoes back, in outputs and error text, and keeps unrelated outputs', async () => {
    const SENTINEL = 'sentinel-echo-5d1e'
    const inputs = await file('inputs.json', {api_key: SENTINEL, nested: {pin: 4321, tag: 'x'}})
    jest.spyOn(FlowRecordTester.prototype, 'testSubflow').mockResolvedValue({contextId: CTX, contextReadError: `read of ${SENTINEL} failed`,
      dispatched: true, errorMessage: `Subflow test dispatch failed: bad key ${SENTINEL} (and "${SENTINEL}")`,
      execution: {errorMessage: `step said ${SENTINEL}`, runTimeMs: 3, state: 'ERROR', sysId: CTX},
      inputs: {api_key: SENTINEL, nested: {pin: 4321, tag: 'x'}},
      outputs: {api_key: SENTINEL, echoed: {pin: 4321, tag: 'x'}, embedded: `Bearer ${SENTINEL}`, json: JSON.stringify({api_key: SENTINEL}),
        ticket: 'INC0010001'},
      outputsReadError: `outputs had ${SENTINEL}`, passed: false, rawResponse: {data: {outputMap: {api_key: SENTINEL}}}, status: 'completed', sensitiveOutputs: [], success: true})
    const json = await cli(FlowTestRecord, ['-f', FLOW, '-i', `@${inputs}`, '--wait', '--json'])
    expect(json.stdout).not.toContain(SENTINEL)
    const document = JSON.parse(json.stdout) as Record<string, unknown>
    expect(document).not.toHaveProperty('inputs')
    expect(document).not.toHaveProperty('rawResponse')
    expect(document.outputs).toEqual({api_key: '[hidden: --inputs value]', echoed: '[hidden: --inputs value]',
      embedded: 'Bearer [hidden: --inputs value]', json: '{"api_key":"[hidden: --inputs value]"}', ticket: 'INC0010001'})
    expect(document.errorMessage).toBe('Subflow test dispatch failed: bad key [hidden: --inputs value] (and "[hidden: --inputs value]")')
    expect(json.result).toEqual(document)
    process.exitCode = undefined
    const text = await cli(FlowTestRecord, ['-f', FLOW, '-i', `@${inputs}`, '--wait'])
    expect(text.stdout + text.stderr).not.toContain(SENTINEL)
    expect(text.stdout).toContain('output ticket: "INC0010001"')
    expect(text.stdout).toContain('output api_key: "[hidden: --inputs value]"')
    expect(text.stdout).toContain('Error: Subflow test dispatch failed: bad key [hidden: --inputs value]')
    expect(process.exitCode).toBe(1)
  })

  it('masks a subflow output core marked sensitive by its declared type, in text and --json', async () => {
    jest.spyOn(FlowRecordTester.prototype, 'testSubflow').mockResolvedValue({dispatched: true, outputs: {note: {value: 'fine'}, pin: {displayValue: 'sentinel-o1', value: 'sentinel-o1'}},
      passed: true, sensitiveOutputs: ['pin'], status: 'completed', success: true})
    for (const extra of [[], ['--json']]) {
      const {stderr, stdout} = await cli(FlowTestRecord, ['--flow', FLOW, '--inputs', '{"a":1}', ...extra])
      expect(stdout + stderr).not.toContain('sentinel-o1')
      expect(stdout).toContain('[redacted]')
      expect(stdout).toContain('fine')
    }
  })

  it('hideTestInputs keeps an output key named __proto__ as an ordinary key', async () => {
    const {hideTestInputs} = await import('../../../src/services/flow-authoring-display.service.js')
    const outputs = JSON.parse('{"__proto__": {"polluted": true}, "plain": 1}') as Record<string, unknown>
    const report = hideTestInputs({outputs, sensitiveOutputs: [], success: true} as never, {token: 'sentinel-123'})
    const masked = (report as {outputs: Record<string, unknown>}).outputs
    expect(Object.getPrototypeOf(masked)).toBe(Object.prototype)
    expect(Object.keys(masked)).toEqual(['__proto__', 'plain'])
    expect(JSON.parse(JSON.stringify(masked))).toEqual(JSON.parse('{"__proto__": {"polluted": true}, "plain": 1}'))
  })

  it('masks a JSON-escaped input string and a short value only where it appears', async () => {
    const {hideTestInputs} = await import('../../../src/services/flow-authoring-display.service.js')
    const report = hideTestInputs({errorMessage: 'got "a\\"b"', outputs: {count: 7, other: 8, quote: 'a"b'}, sensitiveOutputs: [], success: false},
      {count: 7, quote: 'a"b'})
    expect(report.outputs).toEqual({count: '[hidden: --inputs value]', other: 8, quote: '[hidden: --inputs value]'})
    expect(report.errorMessage).toBe('got "[hidden: --inputs value]"')
  })

  it('masks output keys that are or contain an input value, at every depth, keeping keys unique', async () => {
    const SENTINEL = 'sentinel-123'
    const outputs = {[`${SENTINEL}-b`]: 2, [SENTINEL]: 1, data: {[SENTINEL]: true, keep: 'k', [`x ${SENTINEL}`]: false}, plain: 3}
    jest.spyOn(FlowRecordTester.prototype, 'testSubflow').mockResolvedValue({dispatched: true, outputs, passed: true, status: 'completed',
      sensitiveOutputs: [], success: true})
    const json = await cli(FlowTestRecord, ['-f', FLOW, '-i', JSON.stringify({token: SENTINEL}), '--json'])
    expect(json.stdout).not.toContain(SENTINEL)
    expect((JSON.parse(json.stdout) as {outputs: unknown}).outputs).toEqual({
      '[hidden: --inputs value]': 2, '[hidden: --inputs value] 2': 1, data: {'[hidden: --inputs value]': true,
        '[hidden: --inputs value] 2': false, keep: 'k'}, plain: 3})
    const text = await cli(FlowTestRecord, ['-f', FLOW, '-i', JSON.stringify({token: SENTINEL})])
    expect(text.stdout + text.stderr).not.toContain(SENTINEL)
    expect(text.stdout).toContain('output [hidden: --inputs value] 2: 1')
    expect(text.stdout).toContain('output plain: 3')
    const {hideTestInputs} = await import('../../../src/services/flow-authoring-display.service.js')
    // A key that is already the marker is kept, and a masked key is numbered past it.
    expect(hideTestInputs({outputs: {'[hidden: --inputs value]': 1, [SENTINEL]: 2}, sensitiveOutputs: [], success: true}, {token: SENTINEL}).outputs)
      .toEqual({'[hidden: --inputs value]': 1, '[hidden: --inputs value] 2': 2})
  })

  it('keeps the outputs map an object, and does not match empty values', async () => {
    const {hideTestInputs} = await import('../../../src/services/flow-authoring-display.service.js')
    expect(hideTestInputs({outputs: {}, sensitiveOutputs: [], success: true}, {options: {}}).outputs).toEqual({})
    expect(hideTestInputs({outputs: {a: {}, b: [], c: ''}, sensitiveOutputs: [], success: true}, {e: '', l: [], o: {}}).outputs).toEqual({a: {}, b: [], c: ''})
    expect(hideTestInputs({outputs: {a: 1}, sensitiveOutputs: [], success: true}, {a: 1}).outputs).toEqual({a: '[hidden: --inputs value]'})
    expect(hideTestInputs({outputs: {opts: {deep: [1, 'x']}, other: {deep: [1]}}, sensitiveOutputs: [], success: true}, {options: {deep: [1, 'x']}}).outputs)
      .toEqual({opts: '[hidden: --inputs value]', other: {deep: [1]}})
    jest.spyOn(FlowRecordTester.prototype, 'testSubflow').mockResolvedValue({dispatched: true, outputs: {}, passed: true, status: 'completed',
      sensitiveOutputs: [], success: true})
    const text = await cli(FlowTestRecord, ['-f', FLOW, '-i', '{"options":{}}'])
    expect(text.stdout).not.toContain('output ')
  })

  it('masks in one pass over the original text, and short values only where a whole text equals one', async () => {
    const {HIDDEN_INPUT, hideTestInputs} = await import('../../../src/services/flow-authoring-display.service.js')
    const long = 'a hidden value'.repeat(200)
    const report = hideTestInputs({errorMessage: long, outputs: {short: 'e', text: 'see here'}, sensitiveOutputs: [], success: false},
      {a: 'e', b: 'd', c: 'i', h: 'hidden', n: '[hid'})
    expect(report.errorMessage).toBe(`a ${HIDDEN_INPUT} value`.repeat(200))
    expect(report.outputs).toEqual({short: HIDDEN_INPUT, text: 'see here'})
    expect(hideTestInputs({errorMessage: 'xx-abcd-abcdef-yy', sensitiveOutputs: [], success: false}, {a: 'abcd', b: 'abcdef'}).errorMessage)
      .toBe(`xx-${HIDDEN_INPUT}-${HIDDEN_INPUT}-yy`)
  })

  it('with --wait, a pass the dispatch reported is not confirmed when the context could not be read', async () => {
    jest.spyOn(FlowRecordTester.prototype, 'testFlowWithRecord').mockResolvedValue({contextId: CTX,
      contextReadError: 'every context read failed', dispatched: true, passed: true, status: 'completed', success: true, timedOut: true})
    const {stdout} = await cli(FlowTestRecord, ['-f', FLOW, '-r', OTHER, '--wait'])
    expect(process.exitCode).toBe(1)
    expect(stdout).toContain('Passed: not confirmed')
    process.exitCode = undefined
    jest.spyOn(FlowRecordTester.prototype, 'testFlowWithRecord').mockResolvedValue({contextId: CTX,
      contextReadError: 'every context read failed', dispatched: true, passed: true, status: 'completed', success: true})
    await cli(FlowTestRecord, ['-f', FLOW, '-r', OTHER, '--wait'])
    expect(process.exitCode).toBe(1)
    process.exitCode = undefined
    jest.spyOn(FlowRecordTester.prototype, 'testFlowWithRecord').mockResolvedValue({contextId: CTX, dispatched: true, passed: true,
      status: 'completed', success: true, timedOut: true})
    await cli(FlowTestRecord, ['-f', FLOW, '-r', OTHER, '--wait'])
    expect(process.exitCode).toBe(1)
  })

  it('with --wait, a pass seen in the run context exits 0', async () => {
    jest.spyOn(FlowRecordTester.prototype, 'testFlowWithRecord').mockResolvedValue({contextId: CTX, dispatched: true,
      execution: {errorMessage: null, runTimeMs: 4, state: 'COMPLETE', sysId: CTX}, passed: true, status: 'completed', success: true})
    const {stdout} = await cli(FlowTestRecord, ['-f', FLOW, '-r', OTHER, '--wait'])
    expect(process.exitCode).toBeUndefined()
    expect(stdout).toContain('Passed: true')
  })

  it('never prints or returns the --inputs values, even when the dispatch failed', async () => {
    const SENTINEL = 'sentinel-secret-7f3a'
    const inputs = await file('inputs.json', {api_key: SENTINEL})
    jest.spyOn(FlowRecordTester.prototype, 'testSubflow').mockResolvedValue({dispatched: true, errorMessage: 'refused',
      inputs: {api_key: SENTINEL}, payloadShape: 'full', success: false})
    const json = await cli(FlowTestRecord, ['-f', FLOW, '-i', `@${inputs}`, '--json'])
    expect(json.stdout).not.toContain(SENTINEL)
    expect(JSON.parse(json.stdout)).not.toHaveProperty('inputs')
    expect(json.result).not.toHaveProperty('inputs')
    process.exitCode = undefined
    const text = await cli(FlowTestRecord, ['-f', FLOW, '-i', `@${inputs}`])
    expect(text.stdout).toContain('test not accepted')
    expect(text.stdout + text.stderr).not.toContain(SENTINEL)
    expect(process.exitCode).toBe(1)
  })

  it('with --wait, a timeout exits 1 and does not suggest --wait', async () => {
    jest.spyOn(FlowRecordTester.prototype, 'testFlowWithRecord').mockResolvedValue({contextId: CTX, dispatched: true,
      execution: {errorMessage: null, runTimeMs: null, state: 'IN_PROGRESS', sysId: CTX}, status: 'accepted', success: true, timedOut: true})
    const {stdout} = await cli(FlowTestRecord, ['-f', FLOW, '-r', OTHER, '--wait', '--timeout', '5'])
    expect(process.exitCode).toBe(1)
    expect(stdout).toContain('WARNING: stopped waiting at --timeout')
    expect(stdout).toContain('Passed: not known (the run was not seen to finish, or its context could not be read).')
    expect(stdout).not.toContain('pass --wait')
  })

  it('with --wait, an unreadable run context exits 1', async () => {
    jest.spyOn(FlowRecordTester.prototype, 'testFlowWithRecord').mockResolvedValue({contextId: CTX, contextReadError: 'context row not readable',
      dispatched: true, status: 'accepted', success: true})
    const {stdout} = await cli(FlowTestRecord, ['-f', FLOW, '-r', OTHER, '--wait'])
    expect(process.exitCode).toBe(1)
    expect(stdout).toContain('WARNING: context row not readable')
  })

  it('without --wait, an accepted dispatch whose outcome is not known yet exits 0 and suggests --wait', async () => {
    jest.spyOn(FlowRecordTester.prototype, 'testFlowWithRecord').mockResolvedValue({contextId: CTX, dispatched: true, status: 'accepted', success: true})
    const {stdout} = await cli(FlowTestRecord, ['-f', FLOW, '-r', OTHER])
    expect(process.exitCode).toBeUndefined()
    expect(stdout).toContain('Passed: not known yet (pass --wait to wait for the run).')
  })
})

describe('nex flow settings', () => {
  const settingsResult = {after: null, before: {logging: '', reporting: 'BASIC', sysId: OTHER}, changes: {reporting: 'FULL'}, notes: [],
    target: {kind: 'flow', sysId: FLOW}, verified: null, written: false}

  it('without --write is a preview, with the flow kind resolved', async () => {
    jest.spyOn(FlowUpdater.prototype, 'resolveTarget').mockResolvedValue({...target, type: 'subflow'})
    const set = jest.spyOn(FlowExecutionSettings.prototype, 'set').mockResolvedValue(settingsResult as never)
    const cmd = injected(FlowSettings, {flow: 'P1', reporting: 'FULL', write: false}, false)
    await cmd.run()
    expect(set).toHaveBeenCalledWith({kind: 'subflow', sysId: FLOW}, {logging: undefined, reporting: 'FULL', write: false})
    expect(cmd.lines).toContain('Preview only; would set reporting FULL. Re-run with --write to write it.')
  })

  it('exits 1 when written but not verified', async () => {
    jest.spyOn(FlowExecutionSettings.prototype, 'set').mockResolvedValue({...settingsResult, verified: false, written: true} as never)
    await injected(FlowSettings, {action: ACTION, logging: 'DEBUG', write: true}).run()
    expect(process.exitCode).toBe(1)
  })

  it('--json prints {target, setting: null} when the target has no settings row', async () => {
    const get = jest.spyOn(FlowExecutionSettings.prototype, 'get').mockResolvedValue(null)
    const {stdout} = await cli(FlowSettings, ['--action', ACTION, '--json'])
    expect(JSON.parse(stdout)).toEqual({setting: null, target: {kind: 'action', sysId: ACTION}})
    expect(get).toHaveBeenCalledWith({kind: 'action', sysId: ACTION})
  })

  it('--json prints the row under setting when there is one; text prints the levels', async () => {
    const row = {logging: '', reporting: 'FULL', sysId: OTHER}
    jest.spyOn(FlowExecutionSettings.prototype, 'get').mockResolvedValue(row as never)
    const json = await cli(FlowSettings, ['--action', ACTION, '--json'])
    expect(JSON.parse(json.stdout)).toEqual({setting: row, target: {kind: 'action', sysId: ACTION}})
    const text = await cli(FlowSettings, ['--action', ACTION])
    expect(text.stdout.trim()).toBe(`Settings of action ${ACTION}: reporting FULL, logging (instance default)`)
  })
})

describe('nex flow copy-verified', () => {
  it('resolves the source and calls copyVerified', async () => {
    jest.spyOn(FlowUpdater.prototype, 'resolveTarget').mockResolvedValue(target)
    const copy = jest.spyOn(FlowCopier.prototype, 'copyVerified').mockResolvedValue({capture: captured, lease: 'released', newFlowSysId: OTHER,
      notVerified: ['stages'], sourceDigest: 'abc', sourceUnchanged: true, verified: ['trigger_types'], version: {...version, type: 'Save'}})
    const cmd = injected(FlowCopyVerified, {name: 'Copy', source: 'P1 note', 'target-scope': 'global'}, false)
    await cmd.run()
    expect(copy).toHaveBeenCalledWith({name: 'Copy', sourceFlowId: FLOW, targetScope: 'global'})
    expect(cmd.lines[1]).toContain(`Copied to "Copy" (${OTHER})`)
  })
})

describe('nex flow delete', () => {
  const counts = {actionInstances: 2, logicInstances: 0, snapshots: 1, stages: 0, triggerInstances: 1, variables: 0, versions: 3}

  it('with a wrong --confirm is refused before any call', async () => {
    const resolve = jest.spyOn(FlowUpdater.prototype, 'resolveTarget')
    const remove = jest.spyOn(FlowRemover.prototype, 'delete')
    await expect(injected(FlowDelete, {confirm: OTHER, flow: FLOW}).run()).rejects.toMatchObject({code: 'confirmation_mismatch'})
    expect(resolve).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  })

  it('without --confirm previews the owned rows and deletes nothing', async () => {
    jest.spyOn(FlowUpdater.prototype, 'resolveTarget').mockResolvedValue(target)
    jest.spyOn(FlowRemover.prototype, 'countOwned').mockResolvedValue(counts)
    const remove = jest.spyOn(FlowRemover.prototype, 'delete')
    const cmd = injected(FlowDelete, {flow: 'P1 note'}, false)
    expect(await cmd.run()).toMatchObject({owned: counts, preview: true})
    expect(remove).not.toHaveBeenCalled()
    expect(cmd.lines.at(-1)).toBe(`Preview only; nothing deleted. To delete, re-run with --confirm ${FLOW}.`)
  })

  it('a name whose resolved sys_id differs from --confirm is refused before the delete', async () => {
    jest.spyOn(FlowUpdater.prototype, 'resolveTarget').mockResolvedValue(target)
    const remove = jest.spyOn(FlowRemover.prototype, 'delete')
    await expect(injected(FlowDelete, {confirm: OTHER, flow: 'P1 note'}).run()).rejects.toThrow(/--confirm must equal/)
    expect(remove).not.toHaveBeenCalled()
  })

  it('deletes with allowActive and removeSnapshots, and prints the counts', async () => {
    jest.spyOn(FlowUpdater.prototype, 'resolveTarget').mockResolvedValue(target)
    const remove = jest.spyOn(FlowRemover.prototype, 'delete').mockResolvedValue({flow: {active: true, name: 'P1', scope: 'global', scopeName: 'Global',
      status: 'published', sysId: FLOW}, orphaned: false, owned: counts, releasedOwnEditSession: false, remaining: {...counts, actionInstances: 0},
    snapshots: {attempted: true, deleted: ['s'], failed: [], found: ['s'], remaining: []}, success: true, updateSetSysId: SET, warnings: []})
    const cmd = injected(FlowDelete, {'allow-active': true, confirm: FLOW, flow: FLOW, 'keep-snapshots': false}, false)
    await cmd.run()
    expect(remove).toHaveBeenCalledWith({allowActive: true, flowSysId: FLOW, removeSnapshots: true})
    expect(cmd.lines).toContain(`Update set: the delete is recorded in ${SET} as a DELETE row (not verified).`)
  })
})

describe('nex flow unlock', () => {
  it('without --confirm only reads the status', async () => {
    jest.spyOn(FlowSafeEdit.prototype, 'readStatus').mockResolvedValue({canUserEdit: true, currentEditor: null})
    const release = jest.spyOn(FlowSafeEdit.prototype, 'releaseOwn')
    const cmd = injected(FlowUnlock, {flow: FLOW}, false)
    await cmd.run()
    expect(release).not.toHaveBeenCalled()
    expect(cmd.lines[1]).toContain(`--confirm ${FLOW}`)
  })

  it('with --confirm releases the caller\'s own lease and prints before and after', async () => {
    const release = jest.spyOn(FlowSafeEdit.prototype, 'releaseOwn').mockResolvedValue({after: {canUserEdit: false, currentEditor: null},
      before: {canUserEdit: true, currentEditor: null}, released: true})
    const cmd = injected(FlowUnlock, {confirm: FLOW, flow: FLOW}, false)
    await cmd.run()
    expect(release).toHaveBeenCalledWith(FLOW)
    expect(cmd.lines[0]).toBe('Before: Edit session: held by you (canUserEdit true, currentEditor none)')
    await expect(injected(FlowUnlock, {confirm: OTHER, flow: FLOW}).run()).rejects.toMatchObject({code: 'confirmation_mismatch'})
  })
})

describe('nex flow action-type', () => {
  const definition = {id: ACTION, inputs: [{name: 'message', type: 'string'}], name: 'Say', outputs: [], scope: 'global',
    steps: [{cid: 'c1', extended_inputs: [], extended_outputs: [], inputs: [{name: 'script', type: 'script', value: 'gs.info(1)'}], outputs: [], step_type: 'SCRIPT'}]}
  const saved = {capture: {attempts: 1, records: [], status: 'missing' as const, updateName: `sys_hub_action_type_definition_${ACTION}`, updateSetSysId: SET, diagnosis: 'no row'},
    definition, httpWriteConfirmed: true, scope: 'global', status: 'verified' as const, sysId: ACTION, warnings: []}

  it('list-step-types and show call core with the scope and sys_id; show prints no step inputs', async () => {
    const types = jest.spyOn(ActionDesigner.prototype, 'getStepTypes').mockResolvedValue([{id: 'x', label: 'Script', step_type: 'SCRIPT'}])
    expect(await injected(FlowActionTypeListStepTypes, {scope: 'global'}).run()).toHaveLength(1)
    expect(types).toHaveBeenCalledWith('global')
    jest.spyOn(ActionDesigner.prototype, 'getDefinition').mockResolvedValue(definition as never)
    const cmd = injected(FlowActionTypeShow, {'sys-id': ACTION}, false)
    await cmd.run()
    expect(cmd.lines.join('\n')).not.toContain('gs.info')
  })

  it('create reads the definition file; a missing capture is a warning, and the result returned for --json omits the definition', async () => {
    const create = jest.spyOn(ActionDesigner.prototype, 'createAction').mockResolvedValue(saved as never)
    const path = await file('action.json', definition)
    const text = injected(FlowActionTypeCreate, {file: path, full: false, scope: 'global'}, false)
    await text.run()
    expect(create).toHaveBeenCalledWith('global', definition)
    expect(text.lines).toContain('WARNING: update-set capture missing: no row')
    expect(await injected(FlowActionTypeCreate, {file: path, full: false, scope: 'global'}).run()).not.toHaveProperty('definition')
  })

  it('update passes the sys_id, document and scope', async () => {
    const update = jest.spyOn(ActionDesigner.prototype, 'updateAction').mockResolvedValue(saved as never)
    await injected(FlowActionTypeUpdate, {file: await file('a.json', definition), full: false, scope: 'global', 'sys-id': ACTION}).run()
    expect(update).toHaveBeenCalledWith(ACTION, definition, {scope: 'global'})
  })

  it('test passes inputs, wait and timeout', async () => {
    const test = jest.spyOn(ActionDesigner.prototype, 'testAction').mockResolvedValue({contextId: CTX, outputs: {result: {hasValue: true, value: 'seen hi'}}, sensitiveOutputs: [],
      state: 'COMPLETE', status: 'complete'})
    const cmd = injected(FlowActionTypeTest, {inputs: '{"message":"hi"}', 'sys-id': ACTION, timeout: 20, wait: true}, false)
    await cmd.run()
    expect(test).toHaveBeenCalledWith({actionSysId: ACTION, inputs: {message: 'hi'}, scope: undefined, timeoutSeconds: 20, wait: true})
    expect(cmd.lines).toContain('  result: "seen hi"')
  })

  it('test masks sensitive outputs by declared type and echoed inputs, in text and --json', async () => {
    const run = jest.spyOn(ActionDesigner.prototype, 'testAction').mockResolvedValue({contextId: CTX, outputs: {
      echo: {displayValue: 'got sentinel-in-1', hasValue: true, value: 'got sentinel-in-1'}, note: {hasValue: true, value: 'fine'},
      pin: {displayValue: 'sentinel-out-1', hasValue: true, value: 'sentinel-out-1'},
    }, sensitiveOutputs: ['pin'], state: 'COMPLETE', status: 'complete'})
    const args = ['--sys-id', ACTION, '--wait', '--inputs', '{"message":"sentinel-in-1"}']
    const text = await cli(FlowActionTypeTest, args)
    const json = await cli(FlowActionTypeTest, [...args, '--json'])
    for (const {stderr, stdout} of [text, json]) expect(stdout + stderr).not.toContain('sentinel')
    expect(text.stdout).toContain('pin: "[redacted]"')
    expect(text.stdout).toContain('note: "fine"')
    expect(JSON.parse(json.stdout).outputs).toMatchObject({echo: {value: 'got [hidden: --inputs value]'}, note: {value: 'fine'}, pin: '[redacted]'})
    // Without a classification nothing is shown.
    run.mockResolvedValue({contextId: CTX, outputs: {note: {hasValue: true, value: 'fine'}}, state: 'COMPLETE', status: 'complete'})
    expect(JSON.parse((await cli(FlowActionTypeTest, [...args, '--json'])).stdout).outputs).toEqual({note: '[redacted]'})
  })

  it('test never shows --inputs in an instance error or a flag error', async () => {
    jest.spyOn(ActionDesigner.prototype, 'testAction').mockRejectedValue(new ActionDesignError('action_test_failed',
      {contextId: CTX, providerMessage: 'Script error: sentinel-in-1 rejected'}))
    const args = ['--sys-id', ACTION, '--inputs', '{"message":"sentinel-in-1"}']
    for (const argv of [args, [...args, '--json'], [...args, '--nope'], [...args, 'sentinel-in-1', '--json']]) {
      const {error, stderr, stdout} = await cli(FlowActionTypeTest, argv)
      expect(stdout + stderr + String(error?.message) + JSON.stringify(error ?? {})).not.toContain('sentinel')
    }

    const {error, stdout} = await cli(FlowActionTypeTest, args)
    expect(String(error?.message) + stdout).toContain('Script error: [hidden: --inputs value] rejected')
  })

  it('create and update refuse a definition with a placeholder before any call', async () => {
    const save = jest.spyOn(ActionDesigner.prototype, 'updateAction')
    const path = await file('masked-action.json', {inputs: [{default_value: '[redacted]', name: 'pin'}], name: 'A'})
    await expect(injected(FlowActionTypeCreate, {file: path, scope: 'global'}).run()).rejects.toMatchObject({code: 'redacted_placeholder'})
    await expect(injected(FlowActionTypeUpdate, {file: path, 'sys-id': ACTION}).run()).rejects.toMatchObject({code: 'redacted_placeholder'})
    expect(save).not.toHaveBeenCalled()
  })

  it('delete does not claim that no step instances remain when they could not be checked', async () => {
    const display = new FlowAuthoringDisplayService()
    const base = {deleted: true as const, scope: 'global', stepInstancesRemaining: [], sysId: ACTION, warnings: []}
    expect(display.actionDelete({...base, stepInstancesChecked: true}).join()).toContain('remaining: none')
    expect(display.actionDelete({...base, stepInstancesChecked: false}).join()).toMatch(/could not be checked; some may remain/)
  })

  it('delete requires --confirm equal to the sys_id before any call', async () => {
    const remove = jest.spyOn(ActionDesigner.prototype, 'deleteAction').mockResolvedValue({deleted: true, scope: 'global', stepInstancesChecked: true, stepInstancesRemaining: [], sysId: ACTION, warnings: []})
    await expect(injected(FlowActionTypeDelete, {confirm: OTHER, 'sys-id': ACTION}).run()).rejects.toMatchObject({code: 'confirmation_mismatch'})
    expect(remove).not.toHaveBeenCalled()
    await injected(FlowActionTypeDelete, {confirm: ACTION, 'sys-id': ACTION}).run()
    expect(remove).toHaveBeenCalledWith(ACTION, {scope: undefined})
  })
})

describe('usage errors', () => {
  const exitOf = (error: unknown): number | undefined => (error as undefined | {oclif?: {exit?: number}})?.oclif?.exit
  const id = ['--sys-id', ACTION]

  it('are raised by checkInput, before a credential or a request, with exit 2 in text and --json', async () => {
    const list = await file('list.json', '[1]')
    const masked = await file('masked.json', {actions: [{inputs: {pin: '[redacted]'}}], name: 'X'})
    const scoped = await file('scoped.json', {name: 'X', scope: 'global'})
    const cases: Array<[{run(argv: string[], opts: string): Promise<unknown>}, string[], RegExp]> = [
      [FlowHealthCommand, [], /Pass --flow, or --instance/],
      [FlowPublish, [], /Pass --flow, or --action/],
      [FlowPublish, ['--action', 'my action'], /--action takes sys_ids/],
      [FlowPublish, ['--flow', FLOW, '--update-set', 'My set'], /--update-set must be a 32-character sys_id/],
      [FlowReport, ['--context-id', 'nope'], /--context-id must be/],
      [FlowRuns, ['--record', 'INC0010001'], /--record must be/],
      [FlowSettings, ['--write', '--flow', FLOW], /--write needs/],
      [FlowSettings, ['--reporting', 'FULL'], /Pass --flow, or --action/],
      [FlowTestRecord, ['--flow', FLOW], /Pass --record for a flow/],
      [FlowTestRecord, ['--flow', FLOW, '--record', 'INC0010001'], /--record must be/],
      [FlowWhyCommand, ['--flow', FLOW, '--record', 'INC0010001'], /expected <table>:<sys_id\|number>/],
      [FlowDelete, ['--flow', FLOW, '--confirm', OTHER], /--confirm must equal/],
      [FlowUnlock, ['--flow', FLOW, '--confirm', OTHER], /--confirm must equal/],
      [FlowCopyVerified, ['--source', FLOW, '--name', 'X', '--target-scope', 'x_my_app'], /--target-scope takes global or the sys_id/],
      [FlowCreate, ['--file', join(dir, 'missing.json')], /Cannot read the --file input/],
      [FlowCreate, ['--file', list], /must be a JSON object/],
      [FlowCreate, ['--file', masked], /still has the placeholder/],
      [FlowCreate, ['--file', scoped, '--scope', OTHER], /differs from the manifest scope/],
      [FlowUpdate, ['--flow', FLOW, '--file', masked], /still has the placeholder/],
      [FlowActionTypeListStepTypes, ['--scope', 'x_my_app'], /--scope takes global or the sys_id/],
      [FlowActionTypeShow, ['--sys-id', 'My action'], /--sys-id must be/],
      [FlowActionTypeDelete, [...id, '--confirm', OTHER], /--confirm must equal/],
    ]
    for (const [Class, argv, message] of cases) {
      const run = jest.spyOn((Class as never as {prototype: Cmd}).prototype, 'run')
      const text = await cli(Class, argv)
      expect(text.error?.message).toMatch(message)
      expect({argv, exit: exitOf(text.error)}).toEqual({argv, exit: 2})
      process.exitCode = undefined
      const json = await cli(Class, [...argv, '--json'])
      expect((JSON.parse(json.stdout) as {error: {oclif: {exit: number}}}).error.oclif.exit).toBe(2)
      expect(process.exitCode).toBe(2)
      expect(run).not.toHaveBeenCalled()
      process.exitCode = undefined
    }
  })

  it('never quote --inputs: a typing error in its name, a bare object, bad JSON, an unreadable file; and still show the usage', async () => {
    const SECRET = 'sentinel-usage-77'
    const value = `{"token":"${SECRET}"}`
    const commands: Array<[{run(argv: string[], opts: string): Promise<unknown>}, string[]]> = [[FlowTestRecord, ['--flow', FLOW]], [FlowActionTypeTest, id]]
    for (const [Class, base] of commands) {
      for (const extra of [['--input', value], [`--input=${value}`], [value], ['--inputs', value, '--inputs', value], ['--inputs', `${value},`], ['--inputs', `@/no/${SECRET}`], ['--inputs', `["${SECRET}"]`], ['--inputs', value, 'stray']]) {
        for (const json of [[], ['--json']]) {
          const {error, stderr, stdout} = await cli(Class, [...base, ...extra, ...json])
          expect(`${error?.message}${stdout}${stderr}${JSON.stringify(error ?? {})}`).not.toContain(SECRET)
          if (json.length === 0) expect({exit: exitOf(error), extra}).toEqual({exit: 2, extra})
          else expect((JSON.parse(stdout) as {error: {oclif: unknown}}).error.oclif).toEqual({exit: 2})
        }
      }

      const {error} = await cli(Class, [...base, '--inputs', value, '--bogus'])
      const suggestions = (error as unknown as {suggestions: string[]}).suggestions.join('\n')
      expect(suggestions).toMatch(/Usage: nex flow \S+/)
      expect(suggestions).toContain('Example: nex flow')
    }
  })
})

describe('hints', () => {
  const hinted = async (Class: {run(argv: string[], opts: string): Promise<unknown>}, argv: string[]) => {
    const {stderr, stdout} = await cli(Class, argv)
    expect(stdout).not.toContain('hint:')
    return stderr.split('\n').filter(line => line.startsWith('hint: ')).join('\n')
  }

  const result = {capture: captured, flowSysId: FLOW, name: 'X', stage: 'complete', success: true, trigger: {name: 'Created', sysId: OTHER, type: 'record_create'}, type: 'flow', warnings: []}

  it('after a create: how to test and publish the draft, on the same instance; none after a dry run or a failure', async () => {
    const create = jest.spyOn(FlowAuthoringManager.prototype, 'createFlowFromManifest').mockResolvedValue(result as never)
    const argv = ['--file', await file('h.json', {name: 'X'}), '--auth', 'dev']
    for (const json of [[], ['--json']]) {
      const hint = await hinted(FlowCreate, [...argv, ...json])
      expect(hint).toContain(`nex flow test-record --flow ${FLOW} --record <sys_id of a record> --wait --auth dev`)
      expect(hint).toContain(`nex flow publish --flow ${FLOW} --auth dev`)
    }

    expect(await hinted(FlowCreate, [...argv, '--dry-run'])).toBe('')
    create.mockResolvedValue({...result, trigger: {...result.trigger, type: 'daily'}} as never)
    expect(await hinted(FlowCreate, argv)).not.toContain('test-record')
    create.mockResolvedValue({...result, success: false} as never)
    expect(await hinted(FlowCreate, argv)).toBe('')
  })

  it('after an update: publish it, and what keeps running meanwhile; none after a preview or without a change', async () => {
    const update = jest.spyOn(FlowManifestUpdater.prototype, 'updateFlowFromManifest').mockResolvedValue(updateResult() as never)
    const argv = ['--flow', FLOW, '--file', await file('u.json', {})]
    expect(await hinted(FlowUpdate, argv)).toMatch(new RegExp(`this is a draft.*nex flow publish --flow ${FLOW}$`))
    update.mockResolvedValue(updateResult({runtime: {designTimeChanges: []}}) as never)
    expect(await hinted(FlowUpdate, argv)).toContain('the published version keeps running')
    for (const extra of [{preview: true}, {unchanged: true}]) {
      update.mockResolvedValue(updateResult(extra) as never)
      expect(await hinted(FlowUpdate, argv)).toBe('')
    }
  })

  it('after a failed test: the report that names the step', async () => {
    jest.spyOn(FlowRecordTester.prototype, 'testFlowWithRecord').mockResolvedValue({contextId: CTX, passed: false, success: true})
    expect(await hinted(FlowTestRecord, ['--flow', FLOW, '--record', OTHER, '--wait'])).toContain(`nex flow report --context-id ${CTX}`)
  })

  it('after a list of runs: the newest that failed', async () => {
    const run = {createdUtc: '', errorMessage: null, name: 'P1', runTimeMs: 1, sourceRecord: null, state: 'COMPLETE', sysId: OTHER}
    jest.spyOn(FlowExecutionReporter.prototype, 'listFlowExecutions').mockResolvedValue({executions: [run, {...run, state: 'ERROR', sysId: CTX}], hasMore: false, success: true})
    expect(await hinted(FlowRuns, [])).toContain(`nex flow report --context-id ${CTX}`)
  })
})

describe('help and flags', () => {
  const commands = [FlowCreate, FlowUpdate, FlowExport, FlowPublish, FlowHealthCommand, FlowWhyCommand, FlowReport, FlowRuns, FlowTestRecord,
    FlowSettings, FlowCopyVerified, FlowDelete, FlowUnlock, FlowActionTypeListStepTypes, FlowActionTypeShow, FlowActionTypeCreate,
    FlowActionTypeUpdate, FlowActionTypeTest, FlowActionTypeDelete]

  it('every command has a description, at least one example, and --json through the base class', () => {
    for (const Command of commands) {
      expect(Command.description.length).toBeGreaterThan(20)
      expect(Command.examples.length).toBeGreaterThan(0)
      expect(Command.enableJsonFlag).toBe(true)
      expect(Command.prototype).toBeInstanceOf(AuthenticatedCommand)
    }
  })

  it('the display service renders a change line with long values cut', () => {
    const line = new FlowAuthoringDisplayService().change({after: 'x'.repeat(300), before: null, component: 'action', input: 'log_message', order: 2})
    expect(line).toMatch(/^action 2\.log_message: null -> "x+… \(302 chars\)$/)
  })
})
