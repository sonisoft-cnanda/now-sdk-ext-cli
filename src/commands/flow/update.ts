import {Flags} from '@oclif/core'
import {FlowManifestUpdater, type FlowUpdateError, isPolicyRefusal} from '@sonisoft/now-sdk-ext-core'

import {assertNoPlaceholders, fileFlag, FlowAuthoringCommand, isExportResult, longFlowFlag, readJsonObject, updateSetFlag} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService, flowUpdateReport, safeUpdateError} from '../../services/flow-authoring-display.service.js'

export default class FlowUpdate extends FlowAuthoringCommand<typeof FlowUpdate> {
  static description = `Change a flow from a partial manifest, or from an export you edited.

The manifest is reduced against the saved flow to the smallest change set, printed one line per change as
component order.input: before -> after. An unchanged manifest writes nothing. A manifest with name or type is
a whole-flow manifest: steps it leaves out are kept (and listed); delete steps with deleteSteps.

Sensitive before and after values appear as [redacted] in text and JSON, including --preview and --full.
--preview prints the changes and writes nothing. Otherwise the change is saved under Flow Designer's edit
lease, read back, versioned (Autosave) and its update-set capture is reported. A published flow is refused
unless --allow-published: then only its working copy changes, and the published version keeps running until
nex flow publish.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --file changes.json --preview --auth dev',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef -f edited-export.json --auth dev',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef -f changes.json --allow-published --json --auth dev',
  ]
  static flags = {
    'allow-published': Flags.boolean({description: 'Edit a published flow\'s working copy. It runs the published version until nex flow publish.'}),
    file: fileFlag('Partial manifest, or an edited export (plain or --json).'),
    flow: longFlowFlag,
    full: Flags.boolean({description: 'Accepted for compatibility. Sensitive values stay masked; raw update payloads are never returned.'}),
    preview: Flags.boolean({description: 'Print the changes and write nothing.'}),
    'update-set': updateSetFlag,
  }

  public async run(): Promise<ReturnType<typeof flowUpdateReport>> {
    const {flags} = this
    const input = await readJsonObject(flags.file)
    const manifest = isExportResult(input) ? input.manifest : input
    assertNoPlaceholders(manifest)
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
    return report
  }
}
