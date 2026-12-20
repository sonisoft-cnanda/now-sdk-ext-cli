import {Errors} from '@oclif/core'
import * as credstore from '@sonisoft/sn-credstore'
import {realpathSync} from 'node:fs'

import {NexCommand} from './nex-command.js'

type CredentialRunner = (args: string[]) => Promise<number>
type RunnerName = 'runAuthCli' | 'runCredstoreCli'
const runners = credstore as Partial<Record<RunnerName, CredentialRunner>> & typeof credstore

export const chooseBackend =
  'On a host without systemd-creds, or for an existing unencrypted store, run "nex auth backend --set file" ' +
  'to select the unencrypted owner-only file backend.'

const backendErrors = new Set(['PLAINTEXT_NOT_PERMITTED', 'STORE_DECRYPT_FAILED', 'STORE_UNAVAILABLE'])

/** A command on the bundled store: a store it cannot read is reported with what to do about it. */
export abstract class CredentialStoreCommand extends NexCommand {
  protected async catch(error: Error & {exitCode?: number}): Promise<unknown> {
    // The JSON error already carries the store's remediation as a field.
    if (this.jsonEnabled() || !credstore.isCredentialStoreError(error)) return super.catch(error)
    const suggestions = [error.remediation, ...(backendErrors.has(error.code) ? [chooseBackend] : [])]
    return super.catch(new Errors.CLIError(error.message, {code: error.code, suggestions}))
  }

  protected async runCredentialCommand(name: RunnerName, args: string[]): Promise<void> {
    const run = runners[name]
    if (typeof run !== 'function') {
      this.error('The bundled credential store lacks this command. Update nex with npm install -g @sonisoft/now-sdk-ext-cli@latest.')
    }

    // sn-credstore looks for the SDK's keyring module next to the launcher. A global install starts through a symlink
    // in the prefix's bin directory, from which the SDK bundled with nex cannot be found.
    try {
      process.argv[1] = realpathSync(process.argv[1])
    } catch {
      // Started without a file extension, or not from a file: keep the launcher as it is.
    }

    const exitCode = await run(args)
    if (exitCode !== 0) this.exit(exitCode)
  }
}
