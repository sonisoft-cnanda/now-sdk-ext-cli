import {Flags} from '@oclif/core'
import {type CreateFlowFromManifestResult, FlowAuthoringManager, type FlowManifest, toCreateManifest} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {assertNoPlaceholders, fileFlag, FlowAuthoringCommand, fullFlag, isExportResult, slim, updateSetFlag} from '../../common/flow-authoring-command.js'
import {flowDraftHints, writeHints} from '../../common/hints.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowCreate extends FlowAuthoringCommand<typeof FlowCreate> {
  static description = 'The manifest is one JSON object: name, scope, type (flow or subflow), trigger {type, table, condition}, ' +
    'actions [{order, type, inputs}], logic, subflows, flowVariables, stages and errorHandling; a subflow has ' +
    'inputs and outputs and no trigger. An input can refer to earlier data, for example ' +
    '{{Created_1.current.number}} or {{step_1.record}}. The easiest start is the export of a similar flow: ' +
    'nex flow export output is accepted as it is, plain or --json.\n\n' +
    'Everything is resolved before the first write, so an unknown action type, input or data pill writes ' +
    'nothing and the message names it. --dry-run stops there and shows the plan. Otherwise the flow is saved, ' +
    'read back and versioned.\n\n' +
    'The save is captured in your current update set, which must be In progress and not a Default set. nex ' +
    'never switches it: select one with nex update-set use, and pass --update-set to have the write refused ' +
    'unless that is the one. A capture that could not be confirmed is a warning and does not change the exit ' +
    'code.\n\n' +
    'The new flow is a draft: no trigger runs it until nex flow publish. The exit code is 1 when the flow was ' +
    'not created; the result then says where it stopped and whether a draft was left behind. nex flow delete ' +
    'removes a flow.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --file flow.json --dry-run',
    '<%= config.bin %> <%= command.id %> --file flow.json --scope global',
    '<%= config.bin %> <%= command.id %> --file flow.json --name "P1 incident note (copy)" --update-set 0123456789abcdef0123456789abcdef --json',
  ]
  static flags = {
    'dry-run': Flags.boolean({description: 'Plan the flow and resolve everything, but write nothing.'}),
    file: fileFlag('Flow manifest (or a nex flow export).'),
    full: fullFlag,
    name: Flags.string({description: 'Name of the new flow, replacing the manifest\'s (useful for a copy of an export).'}),
    scope: Flags.string({description: 'Application scope: global or a sys_scope sys_id. Sets the manifest scope; refused if the manifest names another.'}),
    'update-set': updateSetFlag,
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['new flow', 'author flow', 'build flow', 'flow designer', 'workflow studio', 'import flow', 'manifest', 'sys_hub_flow'],
    output: '{success, stage, name, type, flowSysId, trigger, steps[], version, editLock, captureContext, capture{status, ...}, warnings[], errorMessage, draftDisposition}; with --dry-run: {success, stage, name, type, plan{trigger, steps[], ...}, warnings[]}',
    seeAlso: ['flow export', 'flow test-record', 'flow publish', 'update-set use'],
    useFor: [
      'building a new flow or subflow from a description of it',
      'recreating an exported flow under another name or on another instance',
      'checking a manifest without writing anything (--dry-run)',
    ],
    useInstead: [
      {command: 'flow update', for: 'changing a flow that exists; this always makes a new one'},
      {command: 'flow copy-verified', for: 'a copy of a flow on the same instance, with no manifest to handle'},
      {command: 'flow copy', for: 'a quick unverified copy into another application'},
      {command: 'flow publish', for: 'making a draft live; this never publishes'},
      {command: 'flow action-type create', for: 'a custom action, which is a building block of flows'},
      {command: 'workflow new', for: 'a legacy Workflow Editor workflow'},
    ],
  }
  static summary = 'Create a draft flow or subflow from a JSON manifest. It is saved, not published.'

  protected checkDocument(document: Record<string, unknown>): void {
    const manifest = (isExportResult(document) ? document.manifest : document) as Record<string, unknown>
    assertNoPlaceholders(manifest)
    const {scope} = this.flags
    if (scope !== undefined && manifest.scope !== undefined && manifest.scope !== scope) {
      throw usageError(`--scope ${scope} differs from the manifest scope ${String(manifest.scope)}.`, ['Leave --scope out, or change the scope in the file.'])
    }
  }

  public async run(): Promise<CreateFlowFromManifestResult> {
    const {flags} = this
    const input = await this.readDocument()
    // Plain exports too, not only --json ones: the exporter writes a flow's error handler as Top Level Try /
    // Catch blocks, which only toCreateManifest turns into the errorHandling a create takes. A manifest
    // without those blocks comes back unchanged.
    const document = (isExportResult(input) ? input.manifest : input) as FlowManifest
    const manifest = {...toCreateManifest(document)} as FlowManifest & Record<string, unknown>
    if (flags.scope !== undefined) manifest.scope = flags.scope
    if (flags.name !== undefined) manifest.name = flags.name
    if (!flags['dry-run']) await this.expectUpdateSet(flags['update-set'])
    this.print([`${flags['dry-run'] ? 'Planning' : 'Creating'} ${manifest.type ?? 'flow'} "${String(manifest.name)}"`])
    const result = await new FlowAuthoringManager(this.instance).createFlowFromManifest(manifest, {dryRun: flags['dry-run']})
    this.print(new FlowAuthoringDisplayService().create(result, flags['dry-run']))
    if (!result.success) process.exitCode = 1
    else if (!flags['dry-run']) writeHints(flowDraftHints(result.flowSysId, {connection: this.connection(), triggerType: result.trigger?.type ?? '', type: result.type}))
    return slim(result, flags.full)
  }
}
