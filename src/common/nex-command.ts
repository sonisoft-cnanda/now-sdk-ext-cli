import {Command} from '@oclif/core'

import {applyExitCode, usageError} from './exit-codes.js'
import {explainHttpError} from './http-error.js'
import {distance, explainUsageError, firstExample, nearest, usageLine, type UsageSource} from './usage-errors.js'

/** Properties of an error that are for oclif and nex, not for the caller. */
const INTERNAL = new Set(['nexUsage', 'parse', 'showHelp'])

/**
 * Wait until what was printed has been handed over. oclif ends a failed command with process.exit(), and output to a
 * pipe is asynchronous: a result larger than the pipe takes at once was cut off at 64 KB, and `--json | jq` got half
 * a document. A reader that went away ends the wait with an error, which changes nothing here.
 */
async function flushOutput(): Promise<void> {
  for (const stream of [process.stdout, process.stderr]) {
    if (stream.writableLength > 0) await new Promise<void>(resolve => { stream.write('', () => resolve()) }) // eslint-disable-line no-await-in-loop
  }
}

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
    // this.exit(n) is how a command ends with a code after printing its own result. Under --json oclif's catch
    // printed a second document for it ({"error": {"code": "EEXIT"}}) after the result, and stdout no longer
    // parsed. Seen on a real instance after a failed nex script-sync push --json.
    if ((error as {code?: string}).code === 'EEXIT') {
      const code = (error as {oclif?: {exit?: number}}).oclif?.exit
      if (typeof code === 'number' && this.jsonEnabled()) process.exitCode = code
      await flushOutput()
      throw error
    }

    this.prepareError(error)
    await flushOutput()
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
   * Accept a value as a positional argument where the command declares a flag for it: `nex schema incident` for
   * `nex schema --table incident`. A command opts in with `static positionalFlags = {table: true}` and an argument
   * of the same name. Agents type the table first; refusing it cost a call each time.
   *
   * Runs before the real parse and rewrites argv, so the flag stays required, its type stays `string`, and a
   * command that parses again in run() sees the same input. Anything wrong with the command line is left for the
   * real parse to report.
   */
  protected async positionalsToFlags(): Promise<void> {
    const ctor = this.ctor as unknown as UsageSource & {baseFlags?: Record<string, object>; enableJsonFlag?: boolean; flags?: Record<string, object>; strict?: boolean}
    const names = Object.keys(ctor.positionalFlags ?? {})
    if (names.length === 0) return
    const loose = (flags: Record<string, object> | undefined) => Object.fromEntries(Object.entries(flags ?? {}).map(([name, flag]) => [name, {...flag, required: false}]))
    let parsed: {args: Record<string, unknown>; flags: Record<string, unknown>}
    try {
      parsed = await this.parse({args: ctor.args, baseFlags: loose(ctor.baseFlags), enableJsonFlag: ctor.enableJsonFlag, flags: loose(ctor.flags), strict: ctor.strict} as never) as never
    } catch {
      return
    }

    const {bin} = this.config
    const id = (this.id ?? '').replaceAll(':', ' ')
    const help = [`Usage: ${usageLine(bin, {...ctor, id: this.id})}`, `All flags: ${bin} ${id} --help`]
    const example = firstExample(bin, {...ctor, id: this.id})
    if (example) help.splice(1, 0, `Example: ${example}`)
    const added: string[] = []
    for (const [index, name] of names.entries()) {
      const arg = parsed.args[name]
      const flag = parsed.flags[name]
      if (typeof arg !== 'string') continue
      if (typeof flag === 'string' && flag !== arg) {
        throw usageError(`The ${name} was given twice: "${arg}" as an argument and "${flag}" with --${name}.`, help)
      }

      if (index === 0 && flag === undefined) {
        // A misspelt subcommand arrives here as the first argument: `nex schema fiedl`.
        const children = [...new Set(this.config.commandIDs.filter(other => other.startsWith(`${this.id}:`)).map(other => other.slice((this.id ?? '').length + 1).split(':')[0]))]
        // By spelling only. nearest() also counts a name inside another as close, so `nex query sys_app` was
        // taken for a misspelling of `nex query app` and refused: a table name often contains a subcommand's.
        const close = nearest(arg, children, 1, 2).filter(child => distance(arg.toLowerCase(), child.toLowerCase()) <= 2)
        if (close.length > 0) {
          throw usageError(`"${arg}" is not a subcommand of ${bin} ${id}.`, [`Did you mean: ${bin} ${id} ${close[0]}`, `If "${arg}" is a ${name} name, pass it as --${name} ${arg}`])
        }
      }

      if (flag === undefined) added.push(`--${name}`, arg)
    }

    if (added.length > 0) this.argv = [...added, ...this.argv]
  }

  /**
   * Make an error ready for oclif's own catch: explain a usage error, and give it its exit code. For a subclass
   * that hands an error to oclif's catch itself. Never throws: it runs while another error is being handled.
   */
  protected prepareError(error: unknown): void {
    try {
      explainUsageError(error, this.config.bin, this.ctor as unknown as UsageSource)
      explainHttpError(error)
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
