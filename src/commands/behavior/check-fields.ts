import {Args, Flags} from '@oclif/core'
import {FieldBehavior, type FieldNameCheck} from '@sonisoft/now-sdk-ext-core'

import type {CommandGuide} from '../../common/command-guide.js'

import {usageError} from '../../common/exit-codes.js'
import {clean, RecordCommand} from '../../common/record-command.js'

export default class BehaviorCheckFields extends RecordCommand<typeof BehaviorCheckFields> {
  static args = {table: Args.string({description: 'The table to write to.', required: true})}
  static description = `Reads the dictionary without writing a record. ServiceNow may silently ignore unknown names or store display text instead of an encoded condition. Exit 1 indicates either problem. This does not validate every value or check write permissions.`
  static examples = [
    '<%= config.bin %> <%= command.id %> incident --data \'{"short_description":"Printer offline"}\'',
    '<%= config.bin %> <%= command.id %> sys_ui_policy --data \'{"conditions":"active=true"}\' --json',
  ]
  static flags = {data: Flags.string({char: 'd', description: 'The values as a JSON object.', required: true})}
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['validate', 'column names', 'typo', 'encoded query', 'payload', 'preflight'],
    output: '{table, unknown[{name, suggestions[]}], displayConditions[]}',
    seeAlso: ['schema field', 'behavior field', 'access check'],
    useFor: ['checking JSON field names before a write', 'spotting condition text that is not an encoded query'],
    useInstead: [{command: 'schema', for: 'listing all available columns and their types'}],
  }
  static summary = 'Check a proposed write for unknown fields and display text in conditions.'

  public async run(): Promise<FieldNameCheck> {
    let values: unknown
    try {
      values = JSON.parse(this.flags.data)
    } catch {}

    if (!values || typeof values !== 'object' || Array.isArray(values)) throw usageError('--data must be a JSON object. Nothing was sent.')
    const result = await new FieldBehavior(this.instance).checkFields(this.args.table, values as Record<string, unknown>)
    this.print(
      ...result.unknown.map(entry => `${clean(entry.name)}: ${result.table} has no such field${entry.suggestions.length > 0 ? `; did you mean ${entry.suggestions.join(', ')}?` : ''}`),
      ...result.displayConditions.map(name => `${name}: this is the text of a condition, not an encoded query`), ...(result.unknown.length + result.displayConditions.length === 0 ? ['All fields exist.'] : []),
    )
    if (result.unknown.length + result.displayConditions.length > 0) process.exitCode = 1
    return result
  }
}
