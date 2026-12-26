import {Flags} from '@oclif/core'
import {FlowHealth, type FlowPublishReadiness, type FlowStatusResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {FlowAuthoringCommand, optionalFlowFlag} from '../../common/flow-authoring-command.js'
import {writeHints} from '../../common/hints.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowHealthCommand extends FlowAuthoringCommand<typeof FlowHealthCommand> {
  static description = 'With --flow: is it published, on engine version 2 and active, does it have a trigger (with a table, for ' +
    'a record trigger), and is the trigger condition not empty (an empty one never fires). It looks at the ' +
    'flow, not at a record or a run. Trigger registrations are shown as information only, since they cannot ' +
    'be tied to one flow.\n\n' +
    'With --instance: does the activation endpoint exist that the Now SDK needs to publish flows, and are the ' +
    'ServiceNow IDE plugins active where that can be read. The SDK does not report a missing one, so a deploy ' +
    'can look successful while every flow stays off.\n\n' +
    'One line for each check: ok, FAIL or info. The exit code is 1 when the result is not ok, so a draft flow ' +
    'exits 1.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note"',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --json',
    '<%= config.bin %> <%= command.id %> --instance',
  ]
  static flags = {
    flow: optionalFlowFlag,
    instance: Flags.boolean({description: 'Check whether this instance can publish flows, instead of one flow.', exclusive: ['flow']}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['is the flow active', 'is it published', 'flow not firing', 'flow inert', 'wfa_fluent', 'activation'],
    output: '--flow: {flow{sysId, name, type, triggerType, table}, ok, checks[{name, ok, informational, detail}]}; --instance: {ok, checks[]}',
    seeAlso: ['flow why', 'flow publish', 'flow runs'],
    useFor: [
      'whether a flow is published, active and has a usable trigger',
      'why a deployed flow never runs',
      'whether this instance can publish flows (--instance)',
    ],
    useInstead: [
      {command: 'flow why', for: 'one record for which the flow did not run: this does not test the condition against a record'},
      {command: 'flow status', for: 'the state of one run'},
      {command: 'flow settings', for: 'the reporting and logging levels of a flow'},
      {command: 'flow unlock', for: 'an edit lock that makes nex flow update refuse the flow'},
      {command: 'health check', for: 'the health of the instance itself'},
    ],
  }
  static summary = 'Check whether a flow can run, or whether this instance can publish flows.'

  protected checkInput(): void {
    super.checkInput()
    if (!this.flags.instance && !this.flags.flow) {
      throw usageError('Pass --flow, or --instance for the publish readiness of this instance.', ['nex flow health --flow <sys_id or exact name>'])
    }
  }

  public async run(): Promise<FlowPublishReadiness | FlowStatusResult> {
    const {flags} = this
    const display = new FlowAuthoringDisplayService()
    const health = new FlowHealth(this.instance)
    let result: FlowPublishReadiness | FlowStatusResult
    if (flags.instance) {
      result = await health.checkPublishReadiness()
      this.print(display.readiness(result))
    } else {
      const status = await health.getStatus(await this.resolveFlowSysId(flags.flow!))
      this.print(display.health(status))
      const unpublished = status.flow && status.checks.some(check => check.name === 'Published' && !check.ok)
      if (unpublished) writeHints([`publish it: nex flow publish --flow ${status.flow!.sysId}`])
      result = status
    }

    if (!result.ok) process.exitCode = 1
    return result
  }
}
