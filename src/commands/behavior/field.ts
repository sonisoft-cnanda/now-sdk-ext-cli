import {Args, Flags} from '@oclif/core'
import {FieldBehavior, type FieldBehaviorResult, type FieldEffect} from '@sonisoft/now-sdk-ext-core'

import {clean, RecordCommand} from '../../common/record-command.js'

const SOURCES = {data_policy: 'data policy', dictionary: 'dictionary', dictionary_override: 'dictionary override', ui_policy: 'UI policy'} as const
const APPLIES = {no: 'does not apply', unknown: 'UNKNOWN', yes: 'applies'} as const
const effectLine = (effect: FieldEffect): string =>
  `  ${SOURCES[effect.source]} "${clean(effect.name)}": ${effect.value ? '' : 'not '}${effect.property.replace('_', '-')}, ${effect.where === 'everywhere' ? 'everywhere' : `only on ${effect.where === 'form' ? 'forms' : effect.where === 'server' ? 'the server' : `the view ${clean(effect.where)}`}`}; ${APPLIES[effect.applies]}, ${clean(effect.reason)}${effect.sysId ? ` (${effect.sysId})` : ''}`

export default class BehaviorField extends RecordCommand<typeof BehaviorField> {
  static args = {field: Args.string({description: 'The field.', required: true})}
  static description = `Explain why a field is mandatory, read-only or hidden on one record. Read-only.

Looks at the dictionary, its overrides, data policies and UI policies, and tests each condition on the record.
Client scripts that name the field are listed, not run. For access controls use nex access check.`
  static examples = ['<%= config.bin %> <%= command.id %> hold_reason --table incident --sys-id 0123456789abcdef0123456789abcdef --auth dev']
  static flags = {
    'sys-id': Flags.string({aliases: ['record'], char: 's', description: 'Record sys_id.', required: true}),
    table: Flags.string({char: 't', description: 'Table if not supplied as table.field.'}),
  }

  public async run(): Promise<FieldBehaviorResult> {
    this.requireSysId(this.flags['sys-id'])
    const [table, field, extra] = this.flags.table ? [this.flags.table, this.args.field] : this.args.field.split('.')
    if (!table || !field || extra !== undefined) this.error('Supply table.field or field --table TABLE.', {exit: 2})
    const result = await new FieldBehavior(this.instance).explain(table, this.flags['sys-id'], field)
    this.print(
      `${result.table}.${result.field} (${clean(result.type)}, defined on ${result.definedOn})`,
      ...([['mandatory', result.mandatory], ['read-only', result.readOnly], ['hidden', result.hidden]] as const).map(([name, state]) => `${name}: ${state.onForm} on the form${name === 'hidden' ? '' : `, ${state.onServer} for API calls`}`),
      'In the order they take effect:', ...result.effects.map(effect => effectLine(effect)),
      ...(result.clientScripts.length > 0 ? ['Client scripts that name the field:', ...result.clientScripts.map(script => `  ${clean(script.type)} "${clean(script.name)}" on ${clean(script.table)} (${script.sysId})`)] : []), ...result.notes.map(note => `Note: ${note}`),
    )
    return result
  }
}
