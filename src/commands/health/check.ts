/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { InstanceHealth } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { HealthDisplayService } from '../../services/health-display.service.js'

export class HealthCheck extends AuthenticatedCommand<typeof HealthCheck> {

  static args = {}
  static description = 'Returns five sections, each of which can be left out with its --no-include flag: the version and build ' +
    'of the instance (from sys_properties), the cluster nodes and their status, scheduled jobs that look ' +
    'stuck (sys_trigger rows in state 0 whose next action is more than --stuck-job-threshold minutes ago, 30 ' +
    'by default), the number of sys_semaphore rows, and the counts of active incidents, change requests and ' +
    'problems.\n\n' +
    'It reports and does not judge: there is no pass or fail, and the exit code is 0 whatever it finds. A ' +
    'section that could not be read comes back as null in --json and is left out of the text output, with no ' +
    'error. The lists are capped at 100 nodes and 100 stuck jobs, and the semaphore count stops at 1000.'
  static examples = [
    {
      description: 'Run full health check',
      command: '<%= config.bin %> <%= command.id %>',
    },
    {
      description: 'Check only version and stuck jobs',
      command: '<%= config.bin %> <%= command.id %> --include-version --include-stuck-jobs --no-include-cluster --no-include-semaphores --no-include-operational-counts',
    },
    {
      description: 'Health check with custom stuck job threshold',
      command: '<%= config.bin %> <%= command.id %> --stuck-job-threshold 60',
    },
    {
      description: 'Health check as JSON',
      command: '<%= config.bin %> <%= command.id %> --json',
    },
  ]
  static flags = {
    'include-version': Flags.boolean({
      description: 'Include instance version information',
      required: false,
      default: true,
      allowNo: true,
    }),
    'include-cluster': Flags.boolean({
      description: 'Include cluster node status',
      required: false,
      default: true,
      allowNo: true,
    }),
    'include-stuck-jobs': Flags.boolean({
      description: 'Include stuck job detection',
      required: false,
      default: true,
      allowNo: true,
    }),
    'include-semaphores': Flags.boolean({
      description: 'Include active semaphore count',
      required: false,
      default: true,
      allowNo: true,
    }),
    'include-operational-counts': Flags.boolean({
      description: 'Include operational record counts (incidents, changes, problems)',
      required: false,
      default: true,
      allowNo: true,
    }),
    'stuck-job-threshold': Flags.integer({
      description: 'Minutes past its next action time before a job counts as stuck',
      required: false,
      default: 30,
    }),
    'json': Flags.boolean({
      char: 'j',
      description: 'Output results as JSON',
      required: false,
      default: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['version', 'build', 'release', 'cluster', 'nodes', 'stuck jobs', 'semaphores', 'status', 'diagnostics'],
    output: '{timestamp, version{version, buildDate, buildTag}, clusterNodes[], stuckJobs[], activeSemaphoreCount, operationalCounts{openIncidents, openChanges, openProblems}, summary}',
    seeAlso: ['transaction list', 'query syslog', 'aggregate count'],
    useFor: [
      'which release and build an instance is on',
      'whether scheduled jobs are stuck or cluster nodes are offline',
      'a quick look at an instance before or after a change',
    ],
    useInstead: [
      {command: 'transaction list', for: 'the transactions running right now on each node'},
      {command: 'query syslog', for: 'recent errors in the system log'},
      {command: 'aggregate count', for: 'counting the records of any table with your own filter'},
    ],
  }
static summary = 'Report instance health: version, cluster nodes, stuck jobs, semaphores, open tasks.'

  async run(): Promise<void> {
    const { flags } = await this.parse(HealthCheck);
    const displayService = new HealthDisplayService();

    try {
      const instanceHealth = new InstanceHealth(this.instance);

      this.log('Running instance health check...');

      const result = await instanceHealth.checkHealth({
        includeVersion: flags['include-version'],
        includeCluster: flags['include-cluster'],
        includeStuckJobs: flags['include-stuck-jobs'],
        includeSemaphores: flags['include-semaphores'],
        includeOperationalCounts: flags['include-operational-counts'],
        stuckJobThresholdMinutes: flags['stuck-job-threshold'],
      });

      const lines = displayService.formatHealthResult(result, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error occurred when running health check.", error as Error);
      this.error(error as Error);
    }
  }
}
