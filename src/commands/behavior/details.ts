import { Flags } from '@oclif/core'
import { BehaviorReference, TableBehaviorDiscovery } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { behaviorFlags, behaviorOptions } from '../../common/behavior-flags.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { BehaviorDisplayService } from '../../services/behavior-display.service.js'

/** Retrieve known behavior references in a batch, without table discovery. */
export class BehaviorDetails extends AuthenticatedCommand<typeof BehaviorDetails> {
  static description = 'Retrieves known items without scanning a table. Repeat --reference kind:source_table:sys_id for up to 50 ' +
    'records. The references are returned by nex behavior (the reference of each item); flows also accept ' +
    'flows:sys_hub_flow:<sys_id>. A kind is one of the behavior categories, or subflow, action, script_include or ' +
    'decision_table.\n\n' +
    'Add --details scripts, --details definitions or --details dependencies to include bodies immediately; without ' +
    '--details only the configuration of each item is returned.\n\n' +
    'The response is held to --max-bytes (65536 by default). References that did not fit come back in ' +
    'remainingReferences: request them again in a smaller batch or with a larger --max-bytes. A reference that ' +
    'cannot be read is reported as a warning and the others are still returned.'
  static examples = ['<%= config.bin %> <%= command.id %> --reference business_rules:sys_script:0123456789abcdef0123456789abcdef --details scripts --json']
  static flags = {
    ...behaviorFlags,
    reference: Flags.string({ description: 'kind:source_table:sys_id; repeat for a batch of up to 50', multiple: true, required: true }),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['rule script', 'script body', 'flow definition', 'subflow', 'action', 'script include', 'decision table', 'dependencies'],
    output: '{items[], dependencies[], warnings[], remainingReferences[], requestedDetails[], visibility}',
    seeAlso: ['behavior', 'flow definition'],
    useFor: [
      'the script of a business rule, client script or UI action whose reference you already have',
      'the definition of a flow, subflow or action by sys_id',
      'following the dependencies that nex behavior reported',
    ],
    useInstead: [
      { command: 'behavior', for: 'finding what exists on a table; this command needs references and discovers nothing' },
      { command: 'search', for: 'finding scripts by the text they contain' },
    ],
  }
  static summary = 'Fetch scripts and definitions of known rules, policies and flows, by reference.'

  async run(): Promise<void> {
    const { flags } = await this.parse(BehaviorDetails)
    const references = flags.reference.map(value => {
      const parts = value.split(':')
      if (parts.length !== 3) this.error('Reference must be kind:source_table:sys_id')
      return { kind: parts[0] as BehaviorReference['kind'], sourceTable: parts[1], sysId: parts[2] }
    })
    const result = await new TableBehaviorDiscovery(this.instance).getBehaviorDetails(references, behaviorOptions(flags))
    for (const line of new BehaviorDisplayService().format(result, flags.json)) {
      if (flags.json) process.stdout.write(`${line}\n`)
      else this.log(line)
    }
  }
}
