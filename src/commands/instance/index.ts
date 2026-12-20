import { Flags } from '@oclif/core'
import { checkRequirement, InstanceOverview, type InstanceOverviewResult } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { InstanceDisplayService, type InstanceNext, type Permitted } from '../../services/instance-display.service.js'

export default class Instance extends AuthenticatedCommand<typeof Instance> {
  static description = 'Start here on an instance you have not worked on. One call answers what would otherwise take five:\n\n' +
    '- which instance this is, and its release\n' +
    '- who you are signed in as, and the roles you hold\n' +
    '- the application new work is created in, and the update set that captures changes\n' +
    '- what this run may do: reading is always allowed; writing and running scripts can be refused by ' +
    '--read-only or by NEX_POLICY_DENY\n' +
    '- the applications developed on the instance\n\n' +
    'Read-only. Each part is read on its own: one that cannot be read is listed under INCOMPLETE with the reason, ' +
    'and the rest is still shown. The application and update set are the ones selected for this user, the same ' +
    'answer nex scope and nex update-set current give.\n\n' +
    'Text output lists up to 30 roles; --json has all of them.'
  static enableJsonFlag = true
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %>',
      description: 'Where am I, who am I, and what will my changes land in',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --auth dev --json',
      description: 'The same for the alias dev, as JSON',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --applications 0',
      description: 'Without the list of applications',
    },
  ]
  static flags = {
    applications: Flags.integer({default: 25, description: 'How many applications developed on the instance to list, 0 to 200', max: 200, min: 0}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['whoami', 'who am i', 'current user', 'roles', 'instance', 'version', 'release', 'current scope', 'current application', 'current update set', 'orientation', 'context', 'overview', 'what can i do'],
    output: '{instance{alias, url}, user{sysId, userName, name, roles[]}, version{family, build, buildTag, buildDate}, application{sysId, name, scope}, updateSet{sysId, name, state, isDefault}, customApplications{count, truncated, listed[{sysId, name, scope, version}]}, permitted{write{allowed, decidedBy}, execute{allowed, decidedBy}}, status, warnings[{code, message}], next[{command, what}]}',
    seeAlso: ['table', 'policy status', 'scope', 'update-set current', 'health check'],
    useFor: [
      'the first call on an instance: which one it is, who you are, and what your changes will land in',
      'checking the current application and update set before creating or changing anything',
      'whether this run may write or run scripts, before trying to',
      'which roles the signed-in user holds',
    ],
    useInstead: [
      {command: 'table', for: 'what is configured on one table'},
      {command: 'health check', for: 'whether the instance is healthy: cluster nodes, stuck jobs, semaphores'},
      {command: 'policy status', for: 'which policy layer decided, when a change is refused'},
      {command: 'scope', for: 'every application on the instance (--list), not only the ones developed here'},
    ],
  }
  static summary = 'Where you are: instance, user, roles, current application and update set, permissions.'

  public async run(): Promise<InstanceOverviewResult & {next: InstanceNext[]; permitted: Permitted}> {
    const overview = await new InstanceOverview(this.instance).describe({applications: this.flags.applications})
    // The policy was installed when the command started; this asks it, and contacts nothing.
    const decide = (verb: 'execute' | 'write'): Permitted['write'] => {
      const decision = checkRequirement({target: 'instance', verbs: [verb]})
      return {allowed: decision.allowed, decidedBy: decision.decidingLayer}
    }

    const permitted: Permitted = {execute: decide('execute'), write: decide('write')}
    const display = new InstanceDisplayService()
    if (!this.jsonEnabled()) for (const line of display.render(overview, permitted, this.config.bin)) this.log(line)
    return {...overview, next: display.next(overview, permitted, this.config.bin), permitted}
  }
}
