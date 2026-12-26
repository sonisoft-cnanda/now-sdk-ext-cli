#!/usr/bin/env node
// Prints every nex command's help metadata as one JSON document, for test/common/help-contract.unit.test.ts.
//
// Runs in its own process because it loads oclif's Config and every built command class; inside jest that would
// go through jest's module mocks and resolver. Nothing here runs a command, and nothing contacts an instance.
//
//   node scripts/help-contract/catalog.mjs      (needs dist/: run npm run build first)
import {Config, Parser} from '@oclif/core'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))
const config = await Config.load(root)
const bin = config.bin

/** A minimal shell split: quotes and <placeholders> kept, stops at a pipe, redirect or `;`. */
function words(line) {
  const out = []
  let current = ''
  let quote = null
  let quoted = false
  const text = line.replaceAll(/\\\n\s*/g, ' ')
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quote) { if (ch === quote) quote = null; else current += ch; continue }
    if (ch === '"' || ch === "'") { quote = ch; quoted = true; continue }
    if (/\s/.test(ch)) { if (current || quoted) out.push(current); current = ''; quoted = false; continue }
    const placeholder = ch === '<' && text.slice(i).match(/^<[\w .:|-]+>/)
    if (placeholder) { current += placeholder[0]; i += placeholder[0].length - 1; continue }
    if ('|><;'.includes(ch) || (ch === '&' && text[i + 1] === '&')) break
    current += ch
  }

  if (current || quoted) out.push(current)
  return out
}

const commands = []
for (const loadable of config.commands.filter(c => c.pluginName === config.name).sort((a, b) => a.id.localeCompare(b.id))) {
  const Command = await loadable.load()
  const idWords = loadable.id.split(':')
  const runtimeFlags = {...Command.baseFlags, ...Command.flags}
  if (Command.enableJsonFlag && !runtimeFlags.json) runtimeFlags.json = {name: 'json', parse: async value => value, type: 'boolean'}

  const examples = []
  for (const example of loadable.examples ?? []) {
    const raw = (typeof example === 'string' ? example : example.command ?? '')
      .replaceAll('<%= config.bin %>', bin).replaceAll('<%= command.id %>', idWords.join(' '))
    for (const line of raw.split('\n').map(l => l.trim().replace(/^\$ /, '')).filter(l => l.startsWith(`${bin} `))) {
      const argv = words(line)
      const record = {line}
      if (argv.slice(1, 1 + idWords.length).join(':') === loadable.id) {
        try {
          // As NexCommand.positionalsToFlags does: an argument that stands for a flag satisfies it. The parse is
          // run with those flags optional, then each must have arrived as one or the other.
          const mirrored = Object.keys(Command.positionalFlags ?? {})
          const flags = Object.fromEntries(Object.entries(runtimeFlags).map(([name, flag]) => [name, mirrored.includes(name) ? {...flag, required: false} : flag]))
          const parsed = await Parser.parse(argv.slice(1 + idWords.length), {args: Command.args ?? {}, context: {config}, flags, strict: Command.strict ?? true})
          for (const name of mirrored) {
            if (runtimeFlags[name]?.required && parsed.flags[name] === undefined && parsed.args[name] === undefined) throw new Error(`Missing ${name}: give it as an argument or with --${name}`)
          }
        } catch (error) {
          record.error = String(error.message).replace('\nSee more help with --help', '').replaceAll(/\s+/g, ' ').trim()
        }
      } else {
        record.otherCommand = true
      }

      examples.push(record)
    }
  }

  commands.push({
    args: Object.entries(loadable.args ?? {}).map(([name, arg]) => ({description: arg.description ?? null, name, required: Boolean(arg.required)})),
    description: loadable.description ?? null,
    examples,
    // What help shows (the manifest entry) against what the parser accepts (the class).
    flags: Object.entries(loadable.flags ?? {}).map(([name, flag]) => ({
      char: flag.char ?? null, description: flag.description ?? flag.summary ?? null, group: flag.helpGroup ?? null,
      hidden: Boolean(flag.hidden), name, required: Boolean(flag.required), type: flag.type,
    })),
    guide: loadable.guide ?? null,
    hidden: Boolean(loadable.hidden),
    id: loadable.id,
    runtimeFlags: Object.entries(runtimeFlags).map(([name, flag]) => ({char: flag.char ?? null, name})),
    summary: loadable.summary ?? null,
  })
}

const topics = config.topics.map(topic => ({description: topic.description ?? null, hidden: Boolean(topic.hidden), name: topic.name}))
process.stdout.write(JSON.stringify({bin, commands, topics, version: config.version}))
