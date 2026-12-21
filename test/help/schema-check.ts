import {readFileSync} from 'node:fs'
import {join} from 'node:path'

/**
 * A JSON Schema check for the keywords schemas/help.schema.json uses: type, enum, const, properties, required,
 * additionalProperties, items, oneOf and local $ref. No dependency: ajv is not one of this package's.
 * Returns the problems found, as `path: what`; an empty list means the document is valid.
 */

type Schema = Record<string, unknown>

export const HELP_SCHEMA: Schema = JSON.parse(readFileSync(join(process.cwd(), 'schemas', 'help.schema.json'), 'utf8'))

function typeOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number'
  return typeof value
}

function resolve(root: Schema, schema: Schema): Schema {
  const ref = schema.$ref as string | undefined
  if (!ref) return schema
  if (!ref.startsWith('#/')) throw new Error(`unsupported $ref ${ref}`)
  let target: unknown = root
  for (const part of ref.slice(2).split('/')) target = (target as Record<string, unknown>)[part]
  if (!target) throw new Error(`unresolved $ref ${ref}`)
  return resolve(root, target as Schema)
}

export function validate(value: unknown, schema: Schema = HELP_SCHEMA, root: Schema = schema, path = '$'): string[] {
  const s = resolve(root, schema)
  const problems: string[] = []
  if (s.oneOf) {
    const passing = (s.oneOf as Schema[]).filter(option => validate(value, option, root, path).length === 0)
    if (passing.length !== 1) {
      // Name the closest option's problems, so a failure says what is wrong rather than only "no match".
      const each = (s.oneOf as Schema[]).map(option => validate(value, option, root, path))
      const best = each.sort((a, b) => a.length - b.length)[0]
      problems.push(`${path}: matches ${passing.length} of oneOf`, ...(passing.length === 0 ? best : []))
    }
  }

  if (s.const !== undefined && value !== s.const) problems.push(`${path}: is ${JSON.stringify(value)}, not ${JSON.stringify(s.const)}`)
  if (s.enum && !(s.enum as unknown[]).includes(value)) problems.push(`${path}: ${JSON.stringify(value)} is not one of ${JSON.stringify(s.enum)}`)
  if (s.type) {
    const types = Array.isArray(s.type) ? s.type as string[] : [s.type as string]
    const actual = typeOf(value)
    if (!types.includes(actual) && !(actual === 'integer' && types.includes('number'))) {
      problems.push(`${path}: is ${actual}, not ${types.join('|')}`)
      return problems
    }
  }

  if (typeOf(value) === 'object' && (s.properties || s.required || s.additionalProperties !== undefined)) {
    const object = value as Record<string, unknown>
    const properties = (s.properties ?? {}) as Record<string, Schema>
    for (const key of (s.required ?? []) as string[]) if (!(key in object)) problems.push(`${path}: lacks ${key}`)
    for (const [key, item] of Object.entries(object)) {
      if (properties[key]) problems.push(...validate(item, properties[key], root, `${path}.${key}`))
      else if (s.additionalProperties === false) problems.push(`${path}: has ${key}, which the schema does not allow`)
    }
  }

  if (Array.isArray(value) && s.items) for (const [index, item] of value.entries()) problems.push(...validate(item, s.items as Schema, root, `${path}[${index}]`))
  return problems
}
