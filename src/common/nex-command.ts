import {Command} from '@oclif/core'

import {applyExitCode} from './exit-codes.js'
import {explainUsageError, type UsageSource} from './usage-errors.js'

/** Properties of an error that are for oclif and nex, not for the caller. */
const INTERNAL = new Set(['nexUsage', 'parse', 'showHelp'])

/**
 * The base of every nex command. It owns what must be the same on all of them, whether or not they talk to an
 * instance:
 *   - a usage error says how to fix the command line (usage-errors.ts);
 *   - a failure exits with the code for its kind, the same in text and --json mode (exit-codes.ts);
 *   - `-j` is `--json`.
 *
 * Commands that work against an instance extend AuthenticatedCommand, which extends this.
 */
export abstract class NexCommand extends Command {
  protected async catch(error: Error & {exitCode?: number}): Promise<unknown> {
    this.prepareError(error)
    return super.catch(error)
  }

  /**
   * Whether this run prints JSON. oclif looks only for the literal `--json`, but thirty commands declare the short
   * form `-j`, and with it the progress lines printed through this.log() stayed on stdout ahead of the JSON
   * document, so the output did not parse. `-j` counts, alone or inside a group of boolean short flags.
   */
  public jsonEnabled(): boolean {
    if (super.jsonEnabled()) return true
    const ctor = this.ctor as undefined | {enableJsonFlag?: boolean; flags?: Record<string, {char?: string; type?: string}>}
    if (!ctor?.enableJsonFlag || ctor.flags?.json?.char !== 'j') return false
    const booleans = new Set(Object.values(ctor.flags).filter(flag => flag.type === 'boolean' && flag.char).map(flag => flag.char))
    for (const arg of this.argv) {
      if (arg === '--') break
      if (arg === '-j') return true
      if (/^-[A-Za-z]{2,}$/.test(arg) && arg.includes('j') && [...arg].slice(1).every(char => booleans.has(char))) return true
    }

    return false
  }

  /**
   * Make an error ready for oclif's own catch: explain a usage error, and give it its exit code. For a subclass
   * that hands an error to oclif's catch itself. Never throws: it runs while another error is being handled.
   */
  protected prepareError(error: unknown): void {
    try {
      explainUsageError(error, this.config.bin, this.ctor as unknown as UsageSource)
      applyExitCode(error, this.jsonEnabled())
    } catch {
      applyExitCode(error, false)
    }
  }

  /**
   * The --json error document, without the parser's internals.
   *
   * A parse error carries `parse`: its input, including oclif's whole config. Serialised, a missing flag under
   * --json was a 2 MB document for a two-line message.
   */
  protected toErrorJson(err: unknown): unknown {
    const document = super.toErrorJson(err) as {error?: Record<string, unknown>}
    if (document?.error && typeof document.error === 'object') {
      const error = Object.fromEntries(Object.entries(document.error).filter(([key]) => !INTERNAL.has(key)))
      return {...document, error}
    }

    return document
  }
}
