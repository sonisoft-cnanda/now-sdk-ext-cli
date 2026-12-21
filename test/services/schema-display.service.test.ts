import { describe, it, expect } from '@jest/globals'
import { SchemaDisplayService } from '../../src/services/schema-display.service.js'

describe('SchemaDisplayService', () => {
  const service = new SchemaDisplayService()

  describe('formatTableSchema', () => {
    const mockSchema = {
      table: 'incident',
      label: 'Incident',
      superClass: 'task',
      fields: [
        { name: 'number', label: 'Number', internalType: 'string', maxLength: 40, mandatory: false, readOnly: true },
        { name: 'short_description', label: 'Short description', internalType: 'string', maxLength: 160, mandatory: true, readOnly: false },
      ],
    }

    describe('JSON output', () => {
      it('should return schema as JSON string', () => {
        const lines = service.formatTableSchema(mockSchema, true)
        expect(lines).toHaveLength(1)

        const parsed = JSON.parse(lines[0])
        expect(parsed.table).toBe('incident')
        expect(parsed.label).toBe('Incident')
        expect(parsed.superClass).toBe('task')
        expect(parsed.fields).toHaveLength(2)
      })

      it('should include all field properties in JSON', () => {
        const lines = service.formatTableSchema(mockSchema, true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.fields[0].name).toBe('number')
        expect(parsed.fields[0].label).toBe('Number')
        expect(parsed.fields[0].internalType).toBe('string')
        expect(parsed.fields[0].maxLength).toBe(40)
        expect(parsed.fields[0].mandatory).toBe(false)
        expect(parsed.fields[0].readOnly).toBe(true)
      })

      it('should handle schema with no fields as JSON', () => {
        const emptySchema = { table: 'empty_table', label: 'Empty', fields: [] }
        const lines = service.formatTableSchema(emptySchema, true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.table).toBe('empty_table')
        expect(parsed.fields).toHaveLength(0)
      })
    })

    describe('text output', () => {
      it('should display table name and label', () => {
        const lines = service.formatTableSchema(mockSchema, false)
        const output = lines.join('\n')

        expect(output).toContain('Incident')
        expect(output).toContain('incident')
      })

      it('should display super class', () => {
        const lines = service.formatTableSchema(mockSchema, false)
        const output = lines.join('\n')

        expect(output).toContain('task')
      })

      it('should display field count', () => {
        const lines = service.formatTableSchema(mockSchema, false)
        const output = lines.join('\n')

        expect(output).toContain('Fields (2)')
      })

      it('should display field details in table format', () => {
        const lines = service.formatTableSchema(mockSchema, false)
        const output = lines.join('\n')

        expect(output).toContain('number')
        expect(output).toContain('Number')
        expect(output).toContain('short_description')
        expect(output).toContain('Short description')
      })

      it('should display column headers', () => {
        const lines = service.formatTableSchema(mockSchema, false)
        const output = lines.join('\n')

        expect(output).toContain('Name')
        expect(output).toContain('Label')
        expect(output).toContain('Type')
        expect(output).toContain('Max Length')
        expect(output).toContain('Mandatory')
        expect(output).toContain('Read Only')
      })

      it('should show no fields message when fields array is empty', () => {
        const emptySchema = { table: 'empty_table', label: 'Empty', fields: [] }
        const lines = service.formatTableSchema(emptySchema, false)
        const output = lines.join('\n')

        expect(output).toContain('No fields found')
      })

      it('should handle schema without superClass', () => {
        const noSuperSchema = { table: 'custom_table', label: 'Custom', fields: [] }
        const lines = service.formatTableSchema(noSuperSchema, false)
        const output = lines.join('\n')

        expect(output).toContain('custom_table')
        expect(output).not.toContain('Super Class')
      })
    })
  })

  describe('formatFieldExplanation', () => {
    const mockField = {
      field: 'state',
      table: 'incident',
      label: 'State',
      type: 'integer',
      maxLength: 40,
      mandatory: false,
      readOnly: false,
      choices: [
        { label: 'New', value: '1' },
        { label: 'In Progress', value: '2' },
      ],
    }

    describe('JSON output', () => {
      it('should return field info as JSON string', () => {
        const lines = service.formatFieldExplanation(mockField, true)
        expect(lines).toHaveLength(1)

        const parsed = JSON.parse(lines[0])
        expect(parsed.field).toBe('state')
        expect(parsed.table).toBe('incident')
        expect(parsed.label).toBe('State')
        expect(parsed.type).toBe('integer')
      })

      it('should include choices in JSON output', () => {
        const lines = service.formatFieldExplanation(mockField, true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.choices).toHaveLength(2)
        expect(parsed.choices[0].label).toBe('New')
        expect(parsed.choices[0].value).toBe('1')
        expect(parsed.choices[1].label).toBe('In Progress')
        expect(parsed.choices[1].value).toBe('2')
      })

      it('should handle field without choices as JSON', () => {
        const noChoicesField = { field: 'number', table: 'incident', label: 'Number', type: 'string' }
        const lines = service.formatFieldExplanation(noChoicesField, true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.field).toBe('number')
        expect(parsed.choices).toBeUndefined()
      })
    })

    describe('text output', () => {
      it('should display field name and label', () => {
        const lines = service.formatFieldExplanation(mockField, false)
        const output = lines.join('\n')

        expect(output).toContain('state')
        expect(output).toContain('State')
      })

      it('should display table name', () => {
        const lines = service.formatFieldExplanation(mockField, false)
        const output = lines.join('\n')

        expect(output).toContain('incident')
      })

      it('should display type', () => {
        const lines = service.formatFieldExplanation(mockField, false)
        const output = lines.join('\n')

        expect(output).toContain('integer')
      })

      it('should display max length', () => {
        const lines = service.formatFieldExplanation(mockField, false)
        const output = lines.join('\n')

        expect(output).toContain('40')
      })

      it('should display mandatory and read only status', () => {
        const lines = service.formatFieldExplanation(mockField, false)
        const output = lines.join('\n')

        expect(output).toContain('Mandatory:    false')
        expect(output).toContain('Read Only:    false')
      })

      it('should display choices when present', () => {
        const lines = service.formatFieldExplanation(mockField, false)
        const output = lines.join('\n')

        expect(output).toContain('Choices (2)')
        expect(output).toContain('New')
        expect(output).toContain('In Progress')
        expect(output).toContain('1')
        expect(output).toContain('2')
      })

      it('should not display choices section when no choices', () => {
        const noChoicesField = {
          field: 'number', table: 'incident', label: 'Number', type: 'string',
          mandatory: false, readOnly: true,
        }
        const lines = service.formatFieldExplanation(noChoicesField, false)
        const output = lines.join('\n')

        expect(output).not.toContain('Choices')
      })
    })
  })

  describe('formatCatalogValidation', () => {
    describe('JSON output', () => {
      it('should return valid result as JSON string', () => {
        const result = { valid: true, issues: [], warnings: 0, errors: 0 }
        const lines = service.formatCatalogValidation(result, true)
        expect(lines).toHaveLength(1)

        const parsed = JSON.parse(lines[0])
        expect(parsed.valid).toBe(true)
        expect(parsed.issues).toHaveLength(0)
        expect(parsed.warnings).toBe(0)
        expect(parsed.errors).toBe(0)
      })

      it('should return invalid result with issues as JSON', () => {
        const result = {
          valid: false,
          issues: ['Missing variable set', 'Invalid workflow reference'],
          warnings: 1,
          errors: 1,
        }
        const lines = service.formatCatalogValidation(result, true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.valid).toBe(false)
        expect(parsed.issues).toHaveLength(2)
        expect(parsed.warnings).toBe(1)
        expect(parsed.errors).toBe(1)
      })
    })

    describe('text output', () => {
      it('should display valid status', () => {
        const result = { valid: true, issues: [], warnings: 0, errors: 0 }
        const lines = service.formatCatalogValidation(result, false)
        const output = lines.join('\n')

        expect(output).toContain('Valid:      Yes')
        expect(output).toContain('Warnings:   0')
        expect(output).toContain('Errors:     0')
      })

      it('should display invalid status', () => {
        const result = { valid: false, issues: ['Problem found'], warnings: 0, errors: 1 }
        const lines = service.formatCatalogValidation(result, false)
        const output = lines.join('\n')

        expect(output).toContain('Valid:      No')
        expect(output).toContain('Errors:     1')
      })

      it('should display no issues message when issues array is empty', () => {
        const result = { valid: true, issues: [], warnings: 0, errors: 0 }
        const lines = service.formatCatalogValidation(result, false)
        const output = lines.join('\n')

        expect(output).toContain('No issues found')
      })

      it('should display issues when present', () => {
        const result = {
          valid: false,
          issues: ['Missing variable set', 'Invalid workflow reference'],
          warnings: 1,
          errors: 1,
        }
        const lines = service.formatCatalogValidation(result, false)
        const output = lines.join('\n')

        expect(output).toContain('Issues (2)')
        expect(output).toContain('Missing variable set')
        expect(output).toContain('Invalid workflow reference')
      })

      it('prints an issue as core returns it: an object, which used to come out as [object Object]', () => {
        // Core's ValidationIssue. The tests above pass strings, which core never returns.
        const result = {
          errors: 1, valid: false, warnings: 1,
          issues: [
            {component: 'variable', fix: 'Rename the variable to be unique within the catalog item', issue: 'Duplicate variable name: dup', severity: 'error', sys_id: 'var3'},
            {component: 'ui_policy', issue: 'UI policy has no short description', severity: 'warning', sys_id: 'pol1'},
          ],
        }
        const output = service.formatCatalogValidation(result, false).join('\n')

        expect(output).not.toContain('[object Object]')
        expect(output).toContain('    1. error: Duplicate variable name: dup (variable var3)\n       Fix: Rename the variable to be unique within the catalog item')
        expect(output).toContain('    2. warning: UI policy has no short description (ui_policy pol1)')
      })

      it('should display warning and error counts', () => {
        const result = { valid: false, issues: ['Issue 1'], warnings: 3, errors: 2 }
        const lines = service.formatCatalogValidation(result, false)
        const output = lines.join('\n')

        expect(output).toContain('Warnings:   3')
        expect(output).toContain('Errors:     2')
      })
    })
  })

  describe('effective columns', () => {
    const schema = {
      fields: [
        {definedOn: 'incident', inherited: false, internalType: 'reference', label: 'Caller', mandatory: true, maxLength: 32, name: 'caller_id', readOnly: false},
        {definedOn: 'task', inherited: true, internalType: 'integer', label: 'State', mandatory: false, maxLength: 40, name: 'state', readOnly: false},
        {definedOn: 'task', inherited: true, internalType: 'string', label: 'Number', mandatory: false, maxLength: 40, name: 'number', readOnly: true},
      ],
      label: 'Incident', superClass: 'task', table: 'incident', warnings: [],
    }

    it('says how many columns the table defines and how many it inherits, from where', () => {
      expect(service.formatTableSchema(schema, false).join('\n')).toContain('Fields (3): 1 defined on incident, 2 inherited from task')
    })

    it('shows the defining table of each column', () => {
      const lines = service.formatTableSchema(schema, false)
      expect(lines.find(line => line.includes('Defined on'))).toBeDefined()
      expect(lines.find(line => line.trimStart().startsWith('state'))).toMatch(/task$/)
      expect(lines.find(line => line.trimStart().startsWith('caller_id'))).toMatch(/incident$/)
    })

    it('says when the list is incomplete', () => {
      const partial = {...schema, warnings: [{code: 'permission_denied', message: 'Reading sys_choice failed (HTTP 403).'}]}
      expect(service.formatTableSchema(partial, false).join('\n')).toContain('Incomplete: Reading sys_choice failed (HTTP 403).')
    })

    it('keeps the older table for a schema without defining tables', () => {
      const old = {fields: [{internalType: 'string', label: 'Number', mandatory: false, maxLength: 40, name: 'number', readOnly: true}], label: 'Task', table: 'task'}
      const output = service.formatTableSchema(old, false).join('\n')
      expect(output).toContain('Fields (1)')
      expect(output).not.toContain('Defined on')
    })
  })

  describe('a search', () => {
    const found = {
      fields: [{definedOn: 'task', inherited: true, internalType: 'integer', label: 'State', mandatory: false, maxLength: 40, name: 'state', readOnly: false}],
      label: 'Incident', search: 'stat', superClass: 'task', table: 'incident', totalFields: 88, warnings: [],
    }

    it('says what was searched for and how many of the table\'s columns matched', () => {
      const output = service.formatTableSchema(found, false).join('\n')
      expect(output).toContain('Search:       "stat" (1 of 88 columns)')
      expect(output).toContain('Fields (1): 1 inherited from task')
    })

    it('says that nothing matched, and not that the table has no fields', () => {
      const output = service.formatTableSchema({...found, fields: []}, false).join('\n')
      expect(output).toContain('No column of incident has "stat" in its name or label.')
      expect(output).not.toContain('No fields found')
    })
  })

  describe('one column', () => {
    it('names the defining table of an inherited column, the reference, and whose choice list applies', () => {
      const field = {choices: [{label: 'New', value: '1'}], choicesFrom: 'incident', definedOn: 'task', field: 'state', inherited: true, label: 'State', mandatory: false, maxLength: 40, readOnly: false, referenceTable: undefined, table: 'incident', type: 'integer'}
      const output = service.formatFieldExplanation(field, false).join('\n')
      expect(output).toContain('Defined on:   task (inherited)')
      expect(output).toContain("Choices (1), incident's own list:")
      expect(service.formatFieldExplanation({...field, definedOn: 'incident', referenceTable: 'sys_user'}, false).join('\n')).toContain('References:   sys_user')
    })
  })
})
