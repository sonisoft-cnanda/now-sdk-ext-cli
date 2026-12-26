import {Args, Flags} from '@oclif/core'
import {FieldBehavior, type FieldNameCheck} from '@sonisoft/now-sdk-ext-core'

import {clean, RecordCommand} from '../../common/record-command.js'

export default class BehaviorCheckFields extends RecordCommand<typeof BehaviorCheckFields> {
  static args = {table: Args.string({description: 'The table to write to.', required: true})}
  static description = `Check the names and values of a write before it is made. Read-only.

ServiceNow ignores a field that the table does not have, without an error, so the write seems to succeed. It
also stores a condition written as display text ("Active = true"), which then matches nothing.
Exits 1 when something is wrong.`
  static examples = [`<%= config.bin %> <%= command.id %> sys_ui_policy --data '{"condition":"active=true"}' --auth dev`]
  static flags = {data: Flags.string({char: 'd', description: 'The values as a JSON object.', required: true})}

  public async run(): Promise<FieldNameCheck> {
    let values: unknown
    try {
      values = JSON.parse(this.flags.data)
    } catch {}

    if (!values || typeof values !== 'object' || Array.isArray(values)) this.error('--data must be a JSON object. Nothing was sent.', {exit: 2})
    const result = await new FieldBehavior(this.instance).checkFields(this.args.table, values as Record<string, unknown>)
    this.print(
      ...result.unknown.map(entry => `${clean(entry.name)}: ${result.table} has no such field${entry.suggestions.length > 0 ? `; did you mean ${entry.suggestions.join(', ')}?` : ''}`),
      ...result.displayConditions.map(name => `${name}: this is the text of a condition, not an encoded query`), ...(result.unknown.length + result.displayConditions.length === 0 ? ['All fields exist.'] : []),
    )
    if (result.unknown.length + result.displayConditions.length > 0) process.exitCode = 1
    return result
  }
}
