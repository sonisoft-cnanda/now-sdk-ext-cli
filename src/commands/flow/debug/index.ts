import {Flags} from '@oclif/core'
import {FlowDebugger} from '@sonisoft/now-sdk-ext-core'
import * as readline from 'node:readline'

import {type CommandGuide} from '../../../common/command-guide.js'
import {usageError} from '../../../common/exit-codes.js'
import {FlowDebugCommand, interruptGuard, mergeBreakpoints, parseSteps, readInputs, startFlags, timeoutFlag} from '../../../common/flow-debug-command.js'
import {FlowDebugRepl, replPrompt, runRepl} from '../../../common/flow-debug-repl.js'
import {FLOW_DEBUG_WARNING, FlowDebugDisplayService} from '../../../services/flow-debug-display.service.js'

export default class FlowDebug extends FlowDebugCommand<typeof FlowDebug> {
  static description = `Starts a debug run, as Test > Debug in Workflow Studio does, and reads commands at a prompt until you quit.

Start a run with --flow and --inputs, or continue an open one with --context. At the prompt: n steps over, s steps into a subflow, o steps out, c resumes to the next breakpoint, skip runs to the end, b 2,3 adds breakpoints (b -2 removes one, b lists them), p [N] prints step inputs and outputs (pp in full), w shows where the run is, l lists the steps it can stop at, and q cancels the run and quits. Type help at the prompt for the list.

The run is real: the flow's current draft executes, and records it creates or changes are kept. Debug a copy (nex flow copy) in a scratch app. Quitting, Ctrl+C and Ctrl+D cancel the run; detach leaves it open, to continue with --context or to end with nex flow debug cancel.

It needs a terminal and has no --json output: from scripts and agents use nex flow debug run, or the start, step, resume, inspect and cancel subcommands. Run without a terminal, with neither --flow nor --context, or with a --break, --inputs or --input that does not parse, it is refused as a usage error (exit 2) and no run is started. --timeout is how long each command waits for the run to pause again or end: 60 seconds by default, 3600 at most. Starting a run needs write and execute, so --read-only, --deny-write and --deny-execute each refuse it.`
  static enableJsonFlag = false
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow x_myapp.create_task_copy --inputs \'{"table":"incident"}\' --break 3',
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef',
  ]
  static flags = {
    ...startFlags(false),
    context: Flags.string({char: 'c', description: 'Continue an open run instead of starting one: its root context id (32 hexadecimal characters). --break adds breakpoints to it.',
      exclusive: ['flow', 'inputs', 'input']}),
    timeout: timeoutFlag,
  }
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['debug flow', 'breakpoint', 'step through', 'interactive', 'workflow studio debug', 'flow designer debugger'],
    seeAlso: ['flow debug run', 'flow debug list', 'flow debug cancel', 'flow copy'],
    useFor: [
      'stepping through a flow or subflow by hand to see what each step receives and returns',
      'trying breakpoints on a draft flow before publishing it',
      'picking up a debug run that was left open: --context',
    ],
    useInstead: [
      {command: 'flow debug run', for: 'scripts and agents: one call that runs to a breakpoint, reports the step data and ends the run; this needs a terminal'},
      {command: 'flow debug start', for: 'driving a run one command at a time, without a prompt'},
      {command: 'flow test', for: 'running a draft flow to the end with no breakpoint'},
      {command: 'flow details', for: 'the step data of a run that has already happened'},
    ],
  }
  static summary = 'Debug a flow or subflow at an interactive prompt: step, break, inspect, cancel.'
/** What makes the command line unusable is said before a credential is looked for: no terminal, no run named, steps that do not parse. */
  /** Read once, by checkInput(): an @file that is a pipe has nothing left for a second read. */
  private inputs?: Record<string, unknown>

  protected checkInput(): void {
    const {flags} = this
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      throw usageError('nex flow debug needs a terminal.', [
        'From a script or agent: nex flow debug run --flow <flow> --inputs <json> --break <steps> --json',
        'Or step a run with nex flow debug start, step, resume, inspect and cancel.'])
    }

    if (!flags.flow && !flags.context) {
      throw usageError('Pass --flow to start a run, or --context to continue one.', [
        'nex flow debug --flow <sys_id or scope.internal_name> --inputs \'{"table":"incident"}\' --break 3',
        'nex flow debug --context <root context id>'])
    }

    // Both raise a usage error themselves.
    if (!flags.context) this.inputs = readInputs(flags.inputs, flags.input)
    if (flags.break !== undefined) parseSteps(flags.break)
  }

  public async run(): Promise<void> {
    const {flags} = this
    const dbg = new FlowDebugger(this.instance)
    const display = new FlowDebugDisplayService()
    const timeoutMs = flags.timeout * 1000
    const steps = flags.break === undefined ? undefined : parseSteps(flags.break)
    const inputs = this.inputs ?? {}
    // From here a run may be open: an interruption or a failure before the prompt cancels it.
    const guard = interruptGuard(line => this.log(line))
    let contextId: string | undefined
    let repl: FlowDebugRepl
    try {
      let banner: string[]
      if (flags.context) {
        const snapshot = await dbg.inspect(flags.context)
        contextId = snapshot.rootContextId
        if (steps) await dbg.setBreakpoints(contextId, mergeBreakpoints(await dbg.getBreakpoints(contextId), steps, []))
        banner = [`Continuing debug run ${contextId}.`, FLOW_DEBUG_WARNING, ...display.snapshot(snapshot)]
      } else {
        const session = await dbg.start({breakpoints: steps, flow: flags.flow as string, inputs, timeoutMs})
        contextId = session.contextId
        banner = display.session(session)
      }

      repl = new FlowDebugRepl(dbg, contextId, timeoutMs)
      repl.snapshot = await dbg.inspect(contextId)
      if (guard.interrupted) {
        await this.cancelQuietly(dbg, contextId)
        return
      }

      for (const line of banner.filter(line => !/^(Next|End it|Check it): /.test(line))) this.log(line)
      this.log('Type help for commands; q cancels the run and exits.')
    } catch (error) {
      if (contextId && !flags.context) await this.cancelQuietly(dbg, contextId)
      throw error
    } finally {
      guard.release()
    }

    const rl = readline.createInterface({input: process.stdin, output: process.stdout, prompt: replPrompt(repl.snapshot), terminal: true})
    const loop = runRepl(rl, repl, line => this.log(line))
    // At the prompt, readline turns Ctrl+C into its own event; a SIGTERM (or a SIGINT from outside
    // the terminal) still arrives as a process signal.
    const signals = interruptGuard(line => this.log(line), signal => {
      loop.stop(['', `Cancelling the run (${signal}).`])
    })
    try {
      await loop.done
    } finally {
      signals.release()
    }
  }

  private async cancelQuietly(dbg: FlowDebugger, contextId: string): Promise<void> {
    try {
      for (const line of new FlowDebugDisplayService().cancel(await dbg.cancel(contextId))) this.log(line)
    } catch (error) {
      this.log(`Could not cancel run ${contextId}: ${(error as Error).message}. End it with nex flow debug cancel --context ${contextId}.`)
    }
  }
}
