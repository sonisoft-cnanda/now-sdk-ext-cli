import {Errors, Flags} from '@oclif/core'
import {type CreateFlowFromManifestResult, FlowAuthoringManager, type FlowManifest, toCreateManifest} from '@sonisoft/now-sdk-ext-core'

import {assertNoPlaceholders, fileFlag, FlowAuthoringCommand, fullFlag, isExportResult, readJsonObject, slim, updateSetFlag} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowCreate extends FlowAuthoringCommand<typeof FlowCreate> {
  static description = `Create a draft flow or subflow from a JSON manifest, in one verified save.

The manifest describes the whole flow: trigger, actions, logic, subflow calls, variables and stages (see the
flow authoring guide in core). An export from nex flow export (plain or --json) is accepted too; it is turned
into a create manifest first. Everything is resolved before the first write, so a bad action type, input or
data pill writes nothing. --dry-run plans the flow and writes nothing.

The save is captured in your current update set, which must be In progress and not a Default set. nex never
switches it; --update-set refuses the write unless it is the one you expect. The capture is reported on one
line; a status other than captured is a warning and does not change the exit code.

Exit code 1 when the flow was not created (the result says where it stopped and what happened to the draft).`
  static examples = [
    '<%= config.bin %> <%= command.id %> --file flow.json --auth dev',
    '<%= config.bin %> <%= command.id %> -f flow.json --dry-run --json --auth dev',
    '<%= config.bin %> <%= command.id %> -f flow.json --scope global --update-set 0123456789abcdef0123456789abcdef --auth dev',
    'nex flow export --flow 0123456789abcdef0123456789abcdef --for-create --auth dev | <%= config.bin %> <%= command.id %> -f - --auth other',
  ]
  static flags = {
    'dry-run': Flags.boolean({description: 'Plan the flow and resolve everything, but write nothing.'}),
    file: fileFlag('Flow manifest (or a nex flow export).'),
    full: fullFlag,
    name: Flags.string({description: 'Name of the new flow, replacing the manifest\'s (useful for a copy of an export).'}),
    scope: Flags.string({description: 'Application scope: global or a sys_scope sys_id. Sets the manifest scope; refused if the manifest names another.'}),
    'update-set': updateSetFlag,
  }

  public async run(): Promise<CreateFlowFromManifestResult> {
    const {flags} = this
    const input = await readJsonObject(flags.file)
    // Plain exports too, not only --json ones: the exporter writes a flow's error handler as Top Level Try /
    // Catch blocks, which only toCreateManifest turns into the errorHandling a create takes. A manifest
    // without those blocks comes back unchanged.
    const document = (isExportResult(input) ? input.manifest : input) as FlowManifest
    assertNoPlaceholders(document)
    const manifest = {...toCreateManifest(document)} as FlowManifest & Record<string, unknown>
    if (flags.scope !== undefined) {
      if (manifest.scope !== undefined && manifest.scope !== flags.scope) {
        throw new Errors.CLIError(`--scope ${flags.scope} differs from the manifest scope ${String(manifest.scope)}.`)
      }

      manifest.scope = flags.scope
    }

    if (flags.name !== undefined) manifest.name = flags.name
    if (!flags['dry-run']) await this.expectUpdateSet(flags['update-set'])
    this.print([`${flags['dry-run'] ? 'Planning' : 'Creating'} ${manifest.type ?? 'flow'} "${String(manifest.name)}"`])
    const result = await new FlowAuthoringManager(this.instance).createFlowFromManifest(manifest, {dryRun: flags['dry-run']})
    this.print(new FlowAuthoringDisplayService().create(result, flags['dry-run']))
    if (!result.success) process.exitCode = 1
    return slim(result, flags.full)
  }
}
