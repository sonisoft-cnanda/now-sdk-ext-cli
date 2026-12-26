import {Flags} from '@oclif/core'
import {checkRequirement, currentLayers, DENY_ENV, type Verb} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {NexCommand} from '../../common/nex-command.js'
import {installCliPolicy, type PolicyFlags} from '../../common/policy.js'

/**
 * Reports what this invocation is permitted to do, and which layer decided.
 *
 * Exists because precedence bugs are otherwise invisible: a user sees "refused" with no
 * way to tell whether the environment denied it, a flag denied it, or nothing granted
 * it — and the fix is completely different in each case.
 *
 * Extends plain `Command`, not `AuthenticatedCommand`: answering "what may I do" must
 * not require working credentials. Someone diagnosing a refusal should not have to get
 * past auth first.
 */
export default class PolicyStatus extends NexCommand {
  static description =
    'Evaluates the nex policy for this invocation and prints it. It needs no credential and contacts no instance.\n\n' +
    'Two permissions are reported: write (changing instance data) and execute (running or scheduling ' +
    'server-side script: scripts, flows, ATF, scheduled jobs), each as permitted or REFUSED with the layer ' +
    'that decided. Changes are permitted by default. Layers, highest priority first: NEX_POLICY_DENY in the ' +
    'environment (write, execute or all, comma-separated; a value it does not recognise denies both), then ' +
    '--read-only, --deny-write and --deny-execute, then the default.\n\n' +
    'NEX_POLICY_DENY outranks every flag and is the only layer an agent driving this CLI cannot reach; no flag ' +
    'grants anything. Pass the same deny flags here to see what a command would be allowed with them. Reads ' +
    'are never gated. A command that policy refuses exits 4. --json carries the same as the text: the layers in ' +
    'order (layers[]) and any warning about a value in the environment that was not recognised (warnings[]).'
  static enableJsonFlag = true
  static examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --read-only --json',
    'NEX_POLICY_DENY=all <%= config.bin %> <%= command.id %>',
  ]
  static flags = {
    'deny-execute': Flags.boolean({description: 'Evaluate as if --deny-execute were passed.'}),
    'deny-write': Flags.boolean({description: 'Evaluate as if --deny-write were passed.'}),
    'read-only': Flags.boolean({description: 'Evaluate as if --read-only were passed (--deny-write and --deny-execute together).'}),
  }
  static guide: CommandGuide = {
    effect: 'local',
    keywords: ['read-only', 'permissions', 'NEX_POLICY_DENY', 'refused', 'lockdown', 'deny-write', 'deny-execute', 'exit code 4'],
    output: '{permitted{write{allowed, decidedBy}, execute{allowed, decidedBy}}, source, layers[], warnings[]}',
    seeAlso: ['auth doctor', 'elevation'],
    useFor: [
      'why a command was refused by policy (exit code 4), and by which layer',
      'checking that a lockdown set with NEX_POLICY_DENY is in effect',
      'what --read-only or --deny-execute would permit before running a command',
    ],
    useInstead: [
      {command: 'auth doctor', for: 'a command that fails for lack of a credential (exit code 3); that is not policy'},
      {command: 'elevation', for: 'instance-side role elevation such as security_admin'},
      {command: 'acl list', for: 'what the instance\'s own access controls let a role do'},
    ],
  }
  static summary = 'Show whether this invocation may write or execute on the instance, and what decided.'

  public async run(): Promise<{layers: string[]; permitted: Record<string, unknown>; source: string; warnings: string[]}> {
    const {flags} = await this.parse(PolicyStatus)

    const warnings: string[] = []
    installCliPolicy(flags as PolicyFlags, (m) => warnings.push(m))

    const verbs: Verb[] = ['write', 'execute']
    const permitted: Record<string, unknown> = {}
    for (const verb of verbs) {
      const decision = checkRequirement({target: 'instance', verbs: [verb]})
      permitted[verb] = {allowed: decision.allowed, decidedBy: decision.decidingLayer}
    }

    const envSet = Boolean(process.env[DENY_ENV])
    // Ordered, because the order IS the behaviour. The JSON document used to leave the layers and the warnings
    // out: a caller reading it could not tell that a mistyped NEX_POLICY_DENY was why everything was denied.
    const layers = currentLayers().map(layer => layer.name)
    const result = {layers, permitted, source: envSet ? `${DENY_ENV} is set` : 'no environment lockdown', warnings}

    if (!this.jsonEnabled()) {
      this.log('Instance changes')
      for (const verb of verbs) {
        const entry = permitted[verb] as {allowed: boolean; decidedBy: string}
        const mark = entry.allowed ? 'permitted' : 'REFUSED  '
        this.log(`  ${verb.padEnd(8)} ${mark}  (${entry.decidedBy})`)
      }

      this.log('')
      this.log('Reads are never gated.')
      this.log(
        envSet
          ? `${DENY_ENV} is set in the environment and outranks every flag.`
          : `${DENY_ENV} is not set. Set it in your shell profile or container ` +
            `environment to deny changes in a way a command-line flag cannot undo.`,
      )

      this.log('')
      this.log('Layers, highest priority first:')
      for (const name of layers) this.log(`  ${name}`)

      for (const warning of warnings) this.warn(warning)
    }

    return result
  }
}
