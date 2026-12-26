import {Flags} from '@oclif/core'
import {FlowCopier, type FlowCopyVerifiedResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {FlowAuthoringCommand, updateSetFlag} from '../../common/flow-authoring-command.js'
import {flowDraftHints, writeHints} from '../../common/hints.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowCopyVerified extends FlowAuthoringCommand<typeof FlowCopyVerified> {
  static description = 'Makes an unpublished copy, then saves and versions it, releases its edit lock, and checks that it is ' +
    'captured in your current update set, that the source did not change, and that the triggers, action types ' +
    'and input values of the copy equal those of the source. The result lists what was verified and what was ' +
    'not. Without --target-scope the copy lands in the scope of the source.\n\n' +
    'Your current update set must be In progress and not a Default set. Unlike the other flow commands, a ' +
    'copy that is not captured is a failure here (exit code 1).\n\n' +
    'The source must be a flow, not a subflow, and no flow of that name may exist in the target scope; ' +
    'otherwise nothing is created. When a later step fails, the error names the stage and the sys_id of the ' +
    'copy, which is left in place: nothing is retried or deleted. nex flow delete removes it.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --source "P1 incident note" --name "P1 incident note (copy)"',
    '<%= config.bin %> <%= command.id %> --source 0123456789abcdef0123456789abcdef --name "My copy" --target-scope global --update-set fedcba9876543210fedcba9876543210 --json',
  ]
  static flags = {
    name: Flags.string({char: 'n', description: 'Name of the copy (unused in the target scope, at most 100 characters).', required: true}),
    source: Flags.string({char: 's', description: 'Source flow: its sys_id, or its exact name.', required: true}),
    'target-scope': Flags.string({char: 't', description: 'Scope of the copy: global or a sys_scope sys_id. Default: the source\'s scope.'}),
    'update-set': updateSetFlag,
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['duplicate flow', 'clone flow', 'safe copy', 'update set', 'capture', 'draft'],
    output: '{newFlowSysId, version, lease, capture{status, ...}, sourceUnchanged, sourceDigest, verified[], notVerified[]}',
    seeAlso: ['flow update', 'flow test-record', 'flow publish', 'flow delete'],
    useFor: [
      'a copy that will be moved to another instance in an update set',
      'a copy to change instead of the original, known to be complete',
    ],
    useInstead: [
      {command: 'flow copy', for: 'one quick call that also takes a scoped name; it does not check that the copy was saved, unlocked or captured'},
      {command: 'flow create', for: 'a copy on another instance, or one that differs, from a nex flow export file'},
      {command: 'flow update', for: 'changing the flow itself instead of a copy'},
      {command: 'flow publish', for: 'making the copy live; the copy is a draft'},
    ],
  }
  static summary = 'Copy a flow and prove that the copy is complete and captured in your update set.'

  public async run(): Promise<FlowCopyVerifiedResult> {
    const {flags} = this
    const sourceFlowId = await this.resolveFlowSysId(flags.source)
    await this.expectUpdateSet(flags['update-set'])
    this.print([`Copying ${sourceFlowId} to "${flags.name}"`])
    const result = await new FlowCopier(this.instance).copyVerified({name: flags.name, sourceFlowId, targetScope: flags['target-scope']})
    this.print(new FlowAuthoringDisplayService().copy(result, flags.name))
    writeHints(flowDraftHints(result.newFlowSysId, {connection: this.connection(), type: 'flow'}))
    return result
  }
}
