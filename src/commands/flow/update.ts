import {Flags} from '@oclif/core'
import {FlowManifestUpdater, type FlowManifestUpdateResult} from '@sonisoft/now-sdk-ext-core'

import {fileFlag, FlowAuthoringCommand, fullFlag, isExportResult, longFlowFlag, readJsonObject, slim, updateSetFlag} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowUpdate extends FlowAuthoringCommand<typeof FlowUpdate> {
  static description = `Change a flow from a partial manifest, or from an export you edited.

The manifest is reduced against the saved flow to the smallest change set, printed one line per change as
component order.input: before -> after. An unchanged manifest writes nothing. A manifest with name or type is
a whole-flow manifest: steps it leaves out are kept (and listed); delete steps with deleteSteps.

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
    full: fullFlag,
    preview: Flags.boolean({description: 'Print the changes and write nothing.'}),
    'update-set': updateSetFlag,
  }

  public async run(): Promise<FlowManifestUpdateResult> {
    const {flags} = this
    const input = await readJsonObject(flags.file)
    const manifest = isExportResult(input) ? input.manifest : input
    if (!flags.preview) await this.expectUpdateSet(flags['update-set'])
    this.print([`${flags.preview ? 'Previewing' : 'Updating'} flow ${flags.flow}`])
    const result = await new FlowManifestUpdater(this.instance).updateFlowFromManifest(flags.flow, manifest, {
      allowPublished: flags['allow-published'], preview: flags.preview,
    })
    this.print(new FlowAuthoringDisplayService().update(result))
    return slim(result, flags.full)
  }
}
