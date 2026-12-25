import {Flags} from '@oclif/core'
import {FlowManifestUpdater, type FlowUpdateError, isPolicyRefusal} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {assertNoPlaceholders, fileFlag, FlowAuthoringCommand, isExportResult, longFlowFlag, updateSetFlag} from '../../common/flow-authoring-command.js'
import {flowDraftHints, writeHints} from '../../common/hints.js'
import {FlowAuthoringDisplayService, flowUpdateReport, safeUpdateError} from '../../services/flow-authoring-display.service.js'

export default class FlowUpdate extends FlowAuthoringCommand<typeof FlowUpdate> {
  static description = 'The file is a manifest as nex flow create takes, reduced to what changes; a step is named by its order. ' +
    'It is compared with the saved flow, and each difference is printed as component order.input: before -> ' +
    'after. When nothing differs, nothing is written. A file with name or type counts as the whole flow: ' +
    'steps it leaves out are kept and listed. Steps are removed only with deleteSteps. The name, description, ' +
    'type and runAs of a flow cannot be changed this way.\n\n' +
    '--preview prints the changes and writes nothing. Otherwise the change is saved under the edit lock of ' +
    'Flow Designer, read back and versioned. A flow that someone has open in Flow Designer is refused; nex ' +
    'flow unlock releases a stale lock of your own.\n\n' +
    'The save is captured in your current update set, which must be In progress and not a Default set. nex ' +
    'never switches it: select one with nex update-set use, and pass --update-set to have the write refused ' +
    'unless that is the one. A capture that could not be confirmed is a warning and does not change the exit ' +
    'code.\n\n' +
    'A published flow is refused unless --allow-published: then only its working copy changes, and the ' +
    'published version keeps running until nex flow publish. nex has no undo for an update, so keep an export ' +
    'first. Values that may be credentials appear as [redacted] in text and --json.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --file changes.json --preview',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --file edited-export.json',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --file changes.json --allow-published --json',
  ]
  static flags = {
    'allow-published': Flags.boolean({description: 'Edit a published flow\'s working copy. It runs the published version until nex flow publish.'}),
    file: fileFlag('Partial manifest, or an edited export (plain or --json).'),
    flow: longFlowFlag,
    full: Flags.boolean({description: 'Accepted for compatibility. Sensitive values stay masked; raw update payloads are never returned.'}),
    preview: Flags.boolean({description: 'Print the changes and write nothing.'}),
    'update-set': updateSetFlag,
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['edit flow', 'modify flow', 'change trigger condition', 'add step', 'remove step', 'flow designer', 'patch'],
    output: '{flow{sysId, name, status, active}, changes[{component, order, input, before, after}], keptSteps[], keptValues[], preview, unchanged, version, lock, captureContext, capture{status, ...}, runtime, inserted, plan, warnings[]}',
    seeAlso: ['flow export', 'flow publish', 'flow unlock', 'flow test-record'],
    useFor: [
      'changing an input, a condition or a step of an existing flow',
      'adding or deleting steps',
      'seeing how an edited export differs from the saved flow (--preview)',
    ],
    useInstead: [
      {command: 'flow create', for: 'a flow that does not exist yet'},
      {command: 'flow copy-verified', for: 'leaving the original alone and changing a copy'},
      {command: 'flow publish', for: 'making the saved changes live; this never publishes'},
      {command: 'flow settings', for: 'the reporting and logging levels of a flow'},
      {command: 'flow action-type update', for: 'the steps inside a custom action'},
      {command: 'workflow activity update', for: 'an activity of a legacy workflow'},
    ],
  }
  static summary = 'Change a saved flow from a JSON file that holds only the changes, or an edited export.'

  protected checkDocument(document: Record<string, unknown>): void {
    assertNoPlaceholders(isExportResult(document) ? document.manifest : document)
  }

  public async run(): Promise<ReturnType<typeof flowUpdateReport>> {
    const {flags} = this
    const input = await this.readDocument()
    const manifest = isExportResult(input) ? input.manifest : input
    if (!flags.preview) await this.expectUpdateSet(flags['update-set'])
    this.print([`${flags.preview ? 'Previewing' : 'Updating'} flow ${flags.flow}`])
    let result
    try {
      result = await new FlowManifestUpdater(this.instance).updateFlowFromManifest(flags.flow, manifest, {
        allowPublished: flags['allow-published'], preview: flags.preview,
      })
    } catch (error) {
      if (isPolicyRefusal(error)) throw error
      if (error instanceof Error && error.name === 'FlowUpdateError') throw safeUpdateError(error as FlowUpdateError)
      throw new Error('Flow update failed. Check the flow before retrying; error details may contain sensitive values.')
    }

    const report = flowUpdateReport(result)
    this.print(new FlowAuthoringDisplayService().update(report))
    if (!report.preview && !report.unchanged) {
      writeHints(flowDraftHints(report.flow.sysId, {connection: this.connection(), published: report.runtime !== undefined}))
    }

    return report
  }
}
