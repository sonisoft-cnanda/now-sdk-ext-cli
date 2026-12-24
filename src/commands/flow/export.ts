import {Errors, Flags} from '@oclif/core'
import {type FlowExportResult, FlowManifestExporter, toCreateManifest} from '@sonisoft/now-sdk-ext-core'
import {writeFile} from 'node:fs/promises'

import {FlowAuthoringCommand, flowFlag} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

const SUGGESTIONS: Record<string, string> = {
  not_found: 'No flow has that sys_id on this instance.',
  permission_denied: 'This user cannot read the flow\'s design-time records (needs flow_designer or admin).',
  unreadable: 'The definition could not be read. Re-run with --log-level debug.',
}

export default class FlowExport extends FlowAuthoringCommand<typeof FlowExport> {
  static description = `Export a saved flow or subflow as a replayable JSON manifest. Read-only.

Without --out the manifest is the only thing on stdout, so it can be piped; warnings and what cannot be
replayed go to stderr. --out writes it to a file instead. --for-create turns a trailing Top Level Try/Catch
back into errorHandling, ready for nex flow create. The export can be edited and fed to nex flow update.
With --json the whole result (flow, manifest, unsupported, warnings, masked, source) is printed.

A value of a password type, with a credential-like name or of unknown type is written as [redacted] and listed
on stderr; nex flow create and update refuse a manifest that still has one. Text inside other values (scripts,
URLs, comments) is not searched, so treat an export as sensitive.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --auth dev > flow.json',
    '<%= config.bin %> <%= command.id %> -f "P1 incident note" --out flow.json --for-create --auth dev',
    '<%= config.bin %> <%= command.id %> -f 0123456789abcdef0123456789abcdef --action-type-by name --json --auth dev',
  ]
  static flags = {
    'action-type-by': Flags.option({default: 'sysId' as const, description: 'Write action types by sys_id (replays safely) or by display name.',
      options: ['sysId', 'name'] as const})(),
    flow: flowFlag,
    'for-create': Flags.boolean({description: 'Shape the manifest for nex flow create (errorHandling instead of Top Level Try/Catch).'}),
    out: Flags.string({char: 'o', description: 'Write the manifest to this file instead of stdout.'}),
  }

  public async run(): Promise<FlowExportResult> {
    const {flags} = this
    const sysId = await this.resolveFlowSysId(flags.flow)
    const result = await new FlowManifestExporter(this.instance).export(sysId, {actionTypeBy: flags['action-type-by'], maskSensitive: true})
    if (!result.success || !result.manifest) {
      const reason = result.failureReason ?? 'unreadable'
      throw new Errors.CLIError(`Could not export flow ${sysId} [${reason}]: ${result.errorMessage ?? 'no manifest'}`, {
        code: reason, exit: 1, suggestions: [SUGGESTIONS[reason] ?? SUGGESTIONS.unreadable],
      })
    }

    const output: FlowExportResult = flags['for-create'] ? {...result, manifest: toCreateManifest(result)} : result
    const text = `${JSON.stringify(output.manifest, null, 2)}\n`
    const display = new FlowAuthoringDisplayService()
    if (flags.out) {
      await writeFile(flags.out, text, 'utf8')
      this.print(display.exportSummary(output, flags.out))
    } else if (!this.jsonEnabled()) {
      process.stdout.write(text)
    }

    if (!this.jsonEnabled()) for (const line of display.exportWarnings(output)) this.logToStderr(line)
    return output
  }
}
