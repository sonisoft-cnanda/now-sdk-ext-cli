import {type Hook} from '@oclif/core'

/**
 * `nex help <command> --json`: let the JSON flag through to the help class.
 *
 * `nex help` is @oclif/plugin-help's command. It declares no --json, and oclif's parser refuses a flag a command
 * does not declare even when the command is not strict, so `nex help schema --json` failed with "Nonexistent flag"
 * while `nex schema --help --json` worked. This preparse hook moves `--json` (or `-j`) behind a `--` for that one
 * command only. The parser then passes it on as an argument, and NexHelp reads it from the argv it is given.
 * Every other command's input is returned unchanged.
 */
const hook: Hook.Preparse = async function ({argv, options}) {
  const id = (options.context as undefined | {id?: string})?.id
  if (id !== 'help' || argv.includes('--')) return argv
  const json = argv.filter(arg => arg === '--json' || arg === '-j')
  if (json.length === 0) return argv
  return [...argv.filter(arg => arg !== '--json' && arg !== '-j'), '--', ...json]
}

export default hook
