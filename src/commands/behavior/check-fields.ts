import {Args, Flags} from '@oclif/core'
import {FieldBehavior, type FieldNameCheck} from '@sonisoft/now-sdk-ext-core'

import type {CommandGuide} from '../../common/command-guide.js'

import {usageError} from '../../common/exit-codes.js'
import {clean, RecordCommand} from '../../common/record-command.js'
import {type KeysReport, readEvidence, requireDiagnostics} from '../../common/schema-evidence.js'
import {keyLines} from '../../services/schema-evidence-display.service.js'

export default class BehaviorCheckFields extends RecordCommand<typeof BehaviorCheckFields> {
  static args = {table: Args.string({description: 'The table to write to.', required: true})}
  static description = `Reads the dictionary without writing a record. ServiceNow may silently ignore unknown names or store display text instead of an encoded condition. Exit 1 with findings indicates either problem; an error without findings is not a validation result. For a payload with choice fields, check stored values with nex metadata choice get TABLE COLUMN --read-only --json. This does not validate every value or check write permissions. With --evidence, check names only (not values or conditions); exit 1 for absent, unknown or omitted names, or no names to check. Supply null placeholders instead of sensitive values.`
  static examples = [
    '<%= config.bin %> <%= command.id %> incident --data \'{"short_description":"Printer offline"}\'',
    '<%= config.bin %> <%= command.id %> sys_ui_policy --data \'{"conditions":"active=true"}\' --json',
    '<%= config.bin %> <%= command.id %> incident --data \'{"state":null}\' --evidence --json',
  ]
  static flags = {
    data: Flags.string({char: 'd', description: 'The values as a JSON object.', required: true}),
    evidence: Flags.boolean({description: 'Show caller-visible dictionary evidence for names only (off by default).'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['evidence', 'validate', 'column names', 'typo', 'encoded query', 'payload', 'preflight', 'validate payload', 'validate field names'],
    output: '{table, unknown[{name, suggestions[]}], displayConditions[]}; --evidence: {result, evidence}',
    seeAlso: ['schema field', 'behavior field', 'access check', 'metadata choice get'],
    useFor: ['checking JSON field names before a write', 'spotting condition text that is not an encoded query'],
    useInstead: [{command: 'schema', for: 'listing all available columns and their types'}],
  }
  static summary = 'Check a proposed write for unknown fields and display text in conditions.'

  protected checkInput(): void {
    if (this.flags.evidence) requireDiagnostics('inspectKeys')
  }

  public async run(): Promise<FieldNameCheck | KeysReport> {
    let values: unknown
    try {
      values = JSON.parse(this.flags.data)
    } catch {}

    if (!values || typeof values !== 'object' || Array.isArray(values)) throw usageError('--data must be a JSON object. Nothing was sent.')
    if (this.flags.evidence) {
      const report = await readEvidence(this.instance, this.args.table, Object.keys(values))
      const {decisions, omitted} = report.result
      this.print(...keyLines(report))
      if (decisions.length === 0 || omitted.budget || omitted.unsafe || decisions.some(d => d.membership !== 'present')) process.exitCode = 1
      return report
    }

    const result = await new FieldBehavior(this.instance).checkFields(this.args.table, values as Record<string, unknown>)
    this.print(
      ...result.unknown.map(entry => `${clean(entry.name)}: ${result.table} has no such field${entry.suggestions.length > 0 ? `; did you mean ${entry.suggestions.join(', ')}?` : ''}`),
      ...result.displayConditions.map(name => `${name}: this is the text of a condition, not an encoded query`), ...(result.unknown.length + result.displayConditions.length === 0 ? ['All fields exist.'] : []),
    )
    if (result.unknown.length + result.displayConditions.length > 0) process.exitCode = 1
    return result
  }
}
