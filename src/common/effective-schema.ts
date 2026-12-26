import type { EffectiveColumn, EffectiveSchemaResult } from '@sonisoft/now-sdk-ext-core'

/** A column as `nex schema` and `nex query columns` print it: the keys they always had, plus where it comes from. */
export interface SchemaField {
  choices?: EffectiveColumn['choices']
  default?: EffectiveColumn['default']
  /** The stored default, as before. A dynamic default is in `default`. */
  defaultValue?: string
  /** The table whose dictionary defines the column. */
  definedOn: string
  hint?: string
  inherited: boolean
  internalType: string
  label: string
  mandatory: boolean
  maxLength: number
  name: string
  overriddenOn?: string
  readOnly: boolean
  referenceTable?: string
}

/** The document `nex schema --json` returns. `table`, `label`, `superClass` and `fields` are as they were. */
export interface SchemaDocument {
  counts: EffectiveSchemaResult['counts']
  fields: SchemaField[]
  label: string
  status: EffectiveSchemaResult['status']
  /** The parent table's name. */
  superClass?: string
  table: string
  warnings: EffectiveSchemaResult['warnings']
}

export function toField(column: EffectiveColumn): SchemaField {
  return {
    ...(column.choices ? {choices: column.choices} : {}),
    ...(column.default ? {default: column.default} : {}),
    ...(column.default && !column.default.dynamic ? {defaultValue: column.default.value} : {}),
    definedOn: column.definedOn,
    ...(column.hint ? {hint: column.hint} : {}),
    inherited: column.inherited,
    internalType: column.type,
    label: column.label,
    mandatory: column.mandatory,
    maxLength: column.maxLength ?? 0,
    name: column.name,
    ...(column.overriddenOn ? {overriddenOn: column.overriddenOn} : {}),
    readOnly: column.readOnly,
    ...(column.reference ? {referenceTable: column.reference} : {}),
  }
}

/** Core's effective schema in the shape the schema commands have always returned. */
export function toSchemaDocument(result: EffectiveSchemaResult): SchemaDocument {
  return {
    counts: result.counts,
    fields: result.columns.map(column => toField(column)),
    label: result.table.label || result.table.name,
    status: result.status,
    ...(result.ancestors[0] ? {superClass: result.ancestors[0].name} : {}),
    table: result.table.name,
    warnings: result.warnings,
  }
}
