import {Errors, Flags} from '@oclif/core'
import {type FlowExportResult, FlowManifestExporter, toCreateManifest} from '@sonisoft/now-sdk-ext-core'
import {writeFile} from 'node:fs/promises'

import {type CommandGuide} from '../../common/command-guide.js'
import {FlowAuthoringCommand, flowFlag} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

const SUGGESTIONS: Record<string, string> = {
  not_found: 'No flow has that sys_id on this instance.',
  permission_denied: 'This user cannot read the flow\'s design-time records (needs flow_designer or admin).',
  unreadable: 'The definition could not be read. Re-run with --log-level debug.',
}

export default class FlowExport extends FlowAuthoringCommand<typeof FlowExport> {
  static description = 'The manifest is the only thing on stdout, so it can be redirected; warnings, and steps that cannot be ' +
    'replayed, go to stderr. --out writes it to a file instead and overwrites one that exists. With --json ' +
    'the whole result is printed, and the manifest is inside it.\n\n' +
    'It is the flow as saved now, which for a published flow can be newer than what runs. --for-create turns ' +
    'a closing Top Level Try/Catch into errorHandling; nex flow create does the same by itself. ' +
    '--action-type-by name writes action types by display name, for an instance where their sys_ids differ; a ' +
    'name that several action types share is refused on create.\n\n' +
    'A value of a password type, with a credential-like name or of unknown type is written as [redacted] and ' +
    'listed on stderr; nex flow create and nex flow update refuse a file that still has one. Text inside ' +
    'other values (scripts, URLs, comments) is not searched, so treat an export as sensitive.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef > flow.json',
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --out flow.json',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --action-type-by name --json',
  ]
  static flags = {
    'action-type-by': Flags.option({default: 'sysId' as const, description: 'Write action types by sys_id (replays safely) or by display name.',
      options: ['sysId', 'name'] as const})(),
    flow: flowFlag,
    'for-create': Flags.boolean({description: 'Shape the manifest for nex flow create (errorHandling instead of Top Level Try/Catch).'}),
    out: Flags.string({char: 'o', description: 'Write the manifest to this file instead of stdout.'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['download flow', 'save flow', 'source control', 'back up flow', 'manifest', 'flow as json'],
    output: '{success, flow{sysId, name, type, scope, active, status}, manifest, unsupported[], warnings[], masked[], source}',
    seeAlso: ['flow create', 'flow update', 'flow copy-verified'],
    useFor: [
      'a file to edit and pass to nex flow update',
      'recreating a flow under another name or on another instance',
      'a backup before changing or deleting a flow',
    ],
    useInstead: [
      {command: 'flow definition', for: 'the raw definition as the instance stores it, or an action; create and update do not accept that one'},
      {command: 'flow details', for: 'what one run of the flow did'},
      {command: 'update-set export', for: 'moving the flow as an update set XML file'},
      {command: 'flow action-type show', for: 'a custom action as a document to edit'},
      {command: 'workflow export', for: 'a legacy Workflow Editor workflow'},
    ],
  }
  static summary = 'Export a saved flow or subflow as a JSON manifest that flow create and update accept.'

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
