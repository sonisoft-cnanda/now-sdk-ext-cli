import {Command} from '@oclif/core'
import * as credstore from '@sonisoft/sn-credstore'

type CredentialRunner = (args: string[]) => Promise<number>
type RunnerName = 'runAuthCli' | 'runCredstoreCli'
const runners = credstore as Partial<Record<RunnerName, CredentialRunner>> & typeof credstore

export abstract class CredentialStoreCommand extends Command {
  protected async runCredentialCommand(name: RunnerName, args: string[]): Promise<void> {
    const run = runners[name]
    if (typeof run !== 'function') {
      this.error('The bundled credential store lacks this command. Update nex with npm install -g @sonisoft/now-sdk-ext-cli@latest.')
    }

    const exitCode = await run(args)
    if (exitCode !== 0) this.exit(exitCode)
  }
}
