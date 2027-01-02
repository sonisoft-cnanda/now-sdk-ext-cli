import {Args, Command, Flags} from '@oclif/core'

import type {CommandGuide} from '../common/command-guide.js'

import {explainUsageError, type UsageSource} from '../common/usage-errors.js'
import {wantsJson} from '../help/document.js'
import {workflows, workflowSearch} from '../help/workflows.js'
import {renderPortableGuide, renderSkill, renderSkills} from '../services/skills-display.service.js'

// Like `commands`, stay independent of the SDK imported by NexCommand's exit-code table.
export default class Skills extends Command {
  static args = {
    name: Args.string({description: 'Exact workflow name. Omit to list workflows.', ignoreStdin: true, options: workflows.map(skill => skill.name)}),
  }
  static description = 'Without a name, lists workflows and when to use them. A name shows steps, examples and when to stop. Nothing runs against an instance and no credential is needed.'
  static enableJsonFlag = true
  static examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> diagnose-field',
    '<%= config.bin %> <%= command.id %> preflight-payload --json',
  ]
  static flags = {
    json: Flags.boolean({char: 'j', description: 'Return the workflow list or selected workflow as JSON.'}),
    markdown: Flags.boolean({description: 'Print a portable ServiceNow guide to stdout without installing it. Use alone, without a name or JSON.'}),
  }
  static guide: CommandGuide = {
    effect: 'local',
    keywords: ['workflow', 'agent', 'guide', 'steps', ...Object.values(workflowSearch).flat()],
    output: '{schemaVersion, kind, cliVersion, skills[{name, description}]} or {schemaVersion, kind, cliVersion, skill{name, description, keywords[], steps[], stopWhen[]}}',
    useFor: ['finding a workflow for a task', 'reviewing example commands and deciding when to stop'],
    useInstead: [{command: 'commands', for: 'searching the full command catalogue rather than a sequence of steps'}],
  }
  static summary = 'List workflows or show the steps and example commands for one task.'

  protected async catch(error: Error & {oclif?: {exit?: number}}): Promise<unknown> {
    if (explainUsageError(error, this.config.bin, this.ctor as unknown as UsageSource)) {
      error.oclif = {...error.oclif, exit: 2}
    }

    if (error.oclif?.exit === 2 && this.jsonEnabled()) process.exitCode = 2
    return super.catch(error)
  }

  public jsonEnabled(): boolean {
    return super.jsonEnabled() || wantsJson(this.argv)
  }

  public async run() {
    const {args, flags} = await this.parse(Skills)
    if (flags.markdown) {
      if (args.name || this.jsonEnabled()) this.error('Use --markdown without a workflow name or --json.', {exit: 2})
      this.log(renderPortableGuide())
      return
    }

    const version = {cliVersion: this.config.version, schemaVersion: 1}
    const skill = workflows.find(candidate => candidate.name === args.name)
    if (skill) {
      this.log(renderSkill(skill))
      return {...version, kind: 'skill', skill}
    }

    this.log(renderSkills(workflows, this.config.bin))
    return {...version, kind: 'skills', skills: workflows.map(({description, name}) => ({description, name}))}
  }

  protected toErrorJson(err: unknown): unknown {
    const document = super.toErrorJson(err) as {error?: Record<string, unknown>}
    if (document.error) {
      for (const key of ['nexUsage', 'parse', 'showHelp']) delete document.error[key]
    }

    return document
  }
}
