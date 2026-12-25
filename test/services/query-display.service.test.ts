import { describe, it, expect } from '@jest/globals'
import { QueryDisplayService } from '../../src/services/query-display.service.js'

describe('QueryDisplayService', () => {
  const service = new QueryDisplayService()

  describe('formatTableResults', () => {
    const mockRecords = [
      { sys_id: 'rec-001', number: 'INC0010001', short_description: 'Test incident', state: '1', priority: '1' },
      { sys_id: 'rec-002', number: 'INC0010002', short_description: 'Another incident', state: '2', priority: '2' },
    ]

    describe('JSON output', () => {
      it('should return results as JSON string', () => {
        const lines = service.formatTableResults(mockRecords, 'incident', true)
        expect(lines).toHaveLength(1)

        const parsed = JSON.parse(lines[0])
        expect(parsed.table).toBe('incident')
        expect(parsed.count).toBe(2)
        expect(parsed.records).toHaveLength(2)
      })

      it('should include record data in JSON', () => {
        const lines = service.formatTableResults(mockRecords, 'incident', true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.records[0].number).toBe('INC0010001')
        expect(parsed.records[0].short_description).toBe('Test incident')
      })

      it('should handle empty records as JSON', () => {
        const lines = service.formatTableResults([], 'incident', true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.table).toBe('incident')
        expect(parsed.count).toBe(0)
        expect(parsed.records).toHaveLength(0)
      })
    })

    describe('text output', () => {
      it('should display table name and record count', () => {
        const lines = service.formatTableResults(mockRecords, 'incident', false)
        const output = lines.join('\n')

        expect(output).toContain('incident')
        expect(output).toContain('2 records')
      })

      it('should display record data', () => {
        const lines = service.formatTableResults(mockRecords, 'incident', false)
        const output = lines.join('\n')

        expect(output).toContain('INC0010001')
        expect(output).toContain('INC0010002')
      })

      it('should show no records message when empty', () => {
        const lines = service.formatTableResults([], 'incident', false)
        const output = lines.join('\n')

        expect(output).toContain('No records found')
      })

      it('should display column headers', () => {
        const lines = service.formatTableResults(mockRecords, 'incident', false)
        const output = lines.join('\n')

        expect(output).toContain('number')
        expect(output).toContain('short_description')
      })

      it('should handle single record pluralization', () => {
        const lines = service.formatTableResults([mockRecords[0]], 'incident', false)
        const output = lines.join('\n')

        expect(output).toContain('1 record)')
        expect(output).not.toContain('1 records')
      })

      describe('says what it leaves out', () => {
        const wide = [{a: '1', b: '2', c: '3', d: '4', e: '5', f: '6', g: '7', h: '8', sys_id: '0123456789abcdef0123456789abcdef'}]

        it('names the columns it did not show, sys_id among them', () => {
          const output = service.formatTableResults(wide, 'incident', false).join('\n')
          expect(output).toContain('3 more columns not shown: g, h, sys_id. Name the ones you want with --fields, or use --json.')
        })

        it('shows exactly the columns named with --fields, in that order, sys_id included and uncut', () => {
          const lines = service.formatTableResults(wide, 'incident', false, {fields: 'sys_id, h, a, g, f, e, d, c'})
          const header = lines.find(line => line.includes('sys_id'))!
          expect(header.trim().split(/\s+/)).toEqual(['sys_id', 'h', 'a', 'g', 'f', 'e', 'd', 'c'])
          expect(lines.join('\n')).toContain('0123456789abcdef0123456789abcdef')
          expect(lines.join('\n')).not.toContain('not shown')
        })

        it('shows a named field that only a later record has, and says when no record has one', () => {
          // A dot-walked column is absent from a record whose reference is empty.
          const records = [{number: 'INC1'}, {'caller_id.email': 'a@b.c', number: 'INC2'}]
          const output = service.formatTableResults(records, 'incident', false, {fields: 'number,caller_id.email,nope'}).join('\n')
          expect(output).toContain('a@b.c')
          expect(output).toContain('No record on this page has nope: empty, or not readable by this user.')
          expect(output).not.toContain('page has caller_id.email')
        })

        it('prints what a reference holds, never [object Object]', () => {
          const records = [{assigned_to: {link: 'https://x/api/now/table/sys_user/1', value: 'abc123'}, caller_id: {display_value: 'Abel Tuter', value: 'def456'}, number: 'INC1'}]
          const output = service.formatTableResults(records, 'incident', false).join('\n')
          expect(output).not.toContain('[object Object]')
          expect(output).toContain('abc123')
          expect(output).toContain('Abel Tuter')
        })

        it('says when values were cut, and only then', () => {
          const long = service.formatTableResults([{description: 'x'.repeat(200)}], 'incident', false).join('\n')
          expect(long).toContain('Values ending in ... are cut to fit. --json returns them whole.')
          expect(service.formatTableResults(mockRecords, 'incident', false).join('\n')).not.toContain('are cut to fit')
        })

        it('says when the result stopped at --limit, and not when it did not', () => {
          const at = service.formatTableResults(mockRecords, 'incident', false, {limit: 2}).join('\n')
          expect(at).toContain('Stopped at --limit 2; more records may match. Raise --limit, or count them with nex aggregate count.')
          expect(service.formatTableResults(mockRecords, 'incident', false, {limit: 20}).join('\n')).not.toContain('Stopped at')
        })

        it('says how many matched in all when the instance reported a total', () => {
          expect(service.formatTableResults(mockRecords, 'incident', false, {limit: 2, total: 1432}).join('\n')).toContain('Query Results: incident (2 of 1432 records)')
          expect(service.formatTableResults(mockRecords, 'incident', false).join('\n')).toContain('Query Results: incident (2 records)')
          expect(service.formatAppResults([{name: 'ITSM'}], 'IT', false, {total: 35}).join('\n')).toContain('Application Search: "IT" (1 of 35 results)')
        })

        it('adds none of this to the JSON document', () => {
          const parsed = JSON.parse(service.formatTableResults(wide, 'incident', true, {fields: 'a', limit: 1, total: 50})[0])
          expect(Object.keys(parsed).sort()).toEqual(['count', 'records', 'table'])
        })
      })
    })
  })

  describe('formatRecord', () => {
    // One Table API row with sysparm_display_value=false: a reference is {link, value}.
    const SYS_ID = '9c573169c611228700193229fff72400'
    const record = {
      short_description: 'Cannot read email',
      caller_id: { link: 'https://dev.service-now.com/api/now/table/sys_user/5137153cc611227c000bbd1bd8cd2005', value: '5137153cc611227c000bbd1bd8cd2005' },
      number: 'INC0010001',
      description: `Line one\nline two ${'x'.repeat(200)}`,
      sys_id: SYS_ID,
      closed_at: '',
    }

    it('returns the document a query returns, with the record as its only entry', () => {
      const lines = service.formatRecord(record, 'incident', true)
      expect(lines).toHaveLength(1)
      expect(JSON.parse(lines[0])).toEqual({ count: 1, records: [record], table: 'incident' })
    })

    it('prints a line for every column, by name, with the table and the sys_id in the heading', () => {
      const lines = service.formatRecord(record, 'incident', false)
      expect(lines[0]).toBe(`\nRecord: incident ${SYS_ID} (6 columns)`)
      const names = lines.filter(line => /^ {2}[a-z_]+( |$)/.test(line)).map(line => line.trim().split(/\s+/)[0])
      expect(names).toEqual(['caller_id', 'closed_at', 'description', 'number', 'short_description', 'sys_id'])
      expect(lines).toContain('  number             INC0010001')
      // A sys_id is never cut, and a column with no value is still listed.
      expect(lines).toContain(`  sys_id             ${SYS_ID}`)
      expect(lines).toContain('  closed_at')
    })

    it('prints what a reference holds, never [object Object]', () => {
      const output = service.formatRecord(record, 'incident', false).join('\n')
      expect(output).not.toContain('[object Object]')
      expect(output).toContain('  caller_id          5137153cc611227c000bbd1bd8cd2005')
      const labelled = service.formatRecord({ caller_id: { display_value: 'Abel Tuter', link: 'https://x/api/now/table/sys_user/1' }, sys_id: SYS_ID }, 'incident', false).join('\n')
      expect(labelled).toContain('  caller_id  Abel Tuter')
    })

    it('keeps a long value on one line, cuts it, and says so; and says nothing when no value was cut', () => {
      const lines = service.formatRecord(record, 'incident', false)
      const description = lines.find(line => line.startsWith('  description'))!
      expect(description).toContain('Line one line two xxx')
      expect(description.endsWith('...')).toBe(true)
      expect(description.length).toBeLessThanOrEqual(2 + 19 + 100)
      expect(lines.at(-1)).toBe('  Values ending in ... are cut to fit. --json returns them whole.')
      expect(service.formatRecord({ number: 'INC0010001', sys_id: SYS_ID }, 'incident', false).join('\n')).not.toContain('are cut to fit')
    })

    it('shows the columns named with --fields, in that order, and takes the sys_id for the heading from the option', () => {
      const { sys_id: _omitted, ...rest } = record
      const lines = service.formatRecord(rest, 'incident', false, { fields: 'short_description, number, nope', sysId: SYS_ID })
      expect(lines[0]).toBe(`\nRecord: incident ${SYS_ID} (2 columns)`)
      expect(lines.filter(line => /^ {2}[a-z_]+ /.test(line)).map(line => line.trim().split(/\s+/)[0])).toEqual(['short_description', 'number'])
    })
  })

  describe('formatAppResults', () => {
    const mockApps = [
      { sys_id: 'app-001', name: 'ITSM App', scope: 'x_itsm_app', version: '1.0.0', active: 'true', source: 'sys_scope' },
      { sys_id: 'app-002', name: 'HR Service', scope: 'x_hr_svc', version: '2.1.0', active: 'true', source: 'sys_scope' },
    ]

    describe('JSON output', () => {
      it('should return apps as JSON string', () => {
        const lines = service.formatAppResults(mockApps, 'ITSM', true)
        expect(lines).toHaveLength(1)

        const parsed = JSON.parse(lines[0])
        expect(parsed.search).toBe('ITSM')
        expect(parsed.count).toBe(2)
        expect(parsed.apps).toHaveLength(2)
      })

      it('should include app data in JSON', () => {
        const lines = service.formatAppResults(mockApps, 'ITSM', true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.apps[0].name).toBe('ITSM App')
        expect(parsed.apps[0].scope).toBe('x_itsm_app')
      })

      it('should handle empty results as JSON', () => {
        const lines = service.formatAppResults([], 'nothing', true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.count).toBe(0)
        expect(parsed.apps).toHaveLength(0)
      })
    })

    describe('text output', () => {
      it('should display search term and result count', () => {
        const lines = service.formatAppResults(mockApps, 'ITSM', false)
        const output = lines.join('\n')

        expect(output).toContain('ITSM')
        expect(output).toContain('2 results')
      })

      it('should display app names', () => {
        const lines = service.formatAppResults(mockApps, 'app', false)
        const output = lines.join('\n')

        expect(output).toContain('ITSM App')
        expect(output).toContain('HR Service')
      })

      it('should display column headers', () => {
        const lines = service.formatAppResults(mockApps, 'app', false)
        const output = lines.join('\n')

        expect(output).toContain('Name')
        expect(output).toContain('Scope')
        expect(output).toContain('Version')
        expect(output).toContain('Active')
        expect(output).toContain('Source')
      })

      it('should show no apps message when empty', () => {
        const lines = service.formatAppResults([], 'nonexistent', false)
        const output = lines.join('\n')

        expect(output).toContain('No applications found')
        expect(output).toContain('nonexistent')
      })
    })
  })

  describe('formatColumnsResults', () => {
    const mockFields = [
      { name: 'number', label: 'Number', internalType: 'string', maxLength: 40, mandatory: false, readOnly: true },
      { name: 'short_description', label: 'Short description', internalType: 'string', maxLength: 160, mandatory: true, readOnly: false },
    ]

    describe('JSON output', () => {
      it('should return fields as JSON string', () => {
        const lines = service.formatColumnsResults(mockFields, 'incident', undefined, true)
        expect(lines).toHaveLength(1)

        const parsed = JSON.parse(lines[0])
        expect(parsed.table).toBe('incident')
        expect(parsed.count).toBe(2)
        expect(parsed.fields).toHaveLength(2)
      })

      it('should include search term in JSON when provided', () => {
        const lines = service.formatColumnsResults(mockFields, 'incident', 'num', true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.search).toBe('num')
      })

      it('should handle empty fields as JSON', () => {
        const lines = service.formatColumnsResults([], 'incident', undefined, true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.count).toBe(0)
        expect(parsed.fields).toHaveLength(0)
      })
    })

    describe('text output', () => {
      it('should display table name and field count', () => {
        const lines = service.formatColumnsResults(mockFields, 'incident', undefined, false)
        const output = lines.join('\n')

        expect(output).toContain('incident')
        expect(output).toContain('2 fields')
      })

      it('should display search filter in header', () => {
        const lines = service.formatColumnsResults(mockFields, 'incident', 'num', false)
        const output = lines.join('\n')

        expect(output).toContain('matching "num"')
      })

      it('should display field data', () => {
        const lines = service.formatColumnsResults(mockFields, 'incident', undefined, false)
        const output = lines.join('\n')

        expect(output).toContain('number')
        expect(output).toContain('Number')
        expect(output).toContain('short_description')
      })

      it('should display column headers', () => {
        const lines = service.formatColumnsResults(mockFields, 'incident', undefined, false)
        const output = lines.join('\n')

        expect(output).toContain('Name')
        expect(output).toContain('Label')
        expect(output).toContain('Type')
        expect(output).toContain('Max Length')
        expect(output).toContain('Mandatory')
        expect(output).toContain('Read Only')
      })

      it('should show no columns message when empty', () => {
        const lines = service.formatColumnsResults([], 'incident', undefined, false)
        const output = lines.join('\n')

        expect(output).toContain('No columns found')
      })

      it('should include search term in no-results message', () => {
        const lines = service.formatColumnsResults([], 'incident', 'xyz', false)
        const output = lines.join('\n')

        expect(output).toContain('matching "xyz"')
      })
    })
  })

  describe('formatSyslogResults', () => {
    const mockRecords = [
      { sys_id: 'log-001', sys_created_on: '2025-01-01 12:00:00', level: 'error', message: 'Test error message', source: 'test_script' },
      { sys_id: 'log-002', sys_created_on: '2025-01-01 12:01:00', level: 'warning', message: 'Test warning message', source: 'test_script' },
    ]

    describe('JSON output', () => {
      it('should return records as JSON string', () => {
        const lines = service.formatSyslogResults(mockRecords, true)
        expect(lines).toHaveLength(1)

        const parsed = JSON.parse(lines[0])
        expect(parsed.count).toBe(2)
        expect(parsed.records).toHaveLength(2)
      })

      it('should include record data in JSON', () => {
        const lines = service.formatSyslogResults(mockRecords, true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.records[0].level).toBe('error')
        expect(parsed.records[0].message).toBe('Test error message')
      })

      it('should handle empty records as JSON', () => {
        const lines = service.formatSyslogResults([], true)
        const parsed = JSON.parse(lines[0])

        expect(parsed.count).toBe(0)
        expect(parsed.records).toHaveLength(0)
      })
    })

    describe('text output', () => {
      it('should display record count', () => {
        const lines = service.formatSyslogResults(mockRecords, false)
        const output = lines.join('\n')

        expect(output).toContain('2 records')
      })

      it('should display log entries', () => {
        const lines = service.formatSyslogResults(mockRecords, false)
        const output = lines.join('\n')

        expect(output).toContain('error')
        expect(output).toContain('Test error message')
        expect(output).toContain('test_script')
      })

      it('should display column headers', () => {
        const lines = service.formatSyslogResults(mockRecords, false)
        const output = lines.join('\n')

        expect(output).toContain('Created On')
        expect(output).toContain('Level')
        expect(output).toContain('Source')
        expect(output).toContain('Message')
      })

      it('should show no records message when empty', () => {
        const lines = service.formatSyslogResults([], false)
        const output = lines.join('\n')

        expect(output).toContain('No syslog records found')
      })

      it('should truncate long messages', () => {
        const longRecord = [{
          sys_id: 'log-003',
          sys_created_on: '2025-01-01 12:02:00',
          level: 'info',
          message: 'A'.repeat(100),
          source: 'test',
        }]
        const lines = service.formatSyslogResults(longRecord, false)
        const output = lines.join('\n')

        expect(output).toContain('...')
        expect(output).not.toContain('A'.repeat(100))
      })
    })

    describe('says when the read stopped at --limit', () => {
      // Core's SyslogRecord, with the level as the instance stores it: 2 is error, 1 is warning.
      const stored = [
        { level: '2', message: 'Cannot read property of undefined', source: 'IncidentUtils', sys_created_by: 'system', sys_created_on: '2026-12-21 02:59:00', sys_id: 'a'.repeat(32) },
        { level: '1', message: 'Slow business rule', source: 'Evaluator', sys_created_by: 'system', sys_created_on: '2026-12-21 02:58:00', sys_id: 'b'.repeat(32) },
      ]

      it('in a line under the table, and not when fewer entries came back', () => {
        const at = service.formatSyslogResults(stored, false, { limit: 2 })
        expect(at.at(-1)).toBe('  Stopped at --limit 2; more entries may match. Raise --limit, or narrow the read with --since, --level or --query.')
        expect(service.formatSyslogResults(stored, false, { limit: 3 }).join('\n')).not.toContain('Stopped at')
        expect(service.formatSyslogResults(stored, false).join('\n')).not.toContain('Stopped at')
      })

      it('prints the stored level, also when it is 0', () => {
        const output = service.formatSyslogResults([{ ...stored[0], level: '0' }, { ...stored[1], level: '-1' }], false).join('\n')
        expect(output).toMatch(/2026-12-21 02:59:00 {3}0 {9}IncidentUtils/)
        expect(output).toMatch(/2026-12-21 02:58:00 {3}-1 {8}Evaluator/)
      })

      it('in the JSON document, as limit and limitReached, with the query that was sent', () => {
        const query = 'sys_created_on>=2026-12-21 02:45:00^ORDERBYDESCsys_created_on'
        expect(JSON.parse(service.formatSyslogResults(stored, true, { limit: 2, query })[0])).toEqual({ count: 2, limit: 2, limitReached: true, more: true, query, records: stored })
        expect(JSON.parse(service.formatSyslogResults(stored, true, { limit: 100, query })[0])).toEqual({ count: 2, limit: 100, limitReached: false, more: false, query, records: stored })
        expect(JSON.parse(service.formatSyslogResults([], true, { limit: 100, query })[0])).toEqual({ count: 0, limit: 100, limitReached: false, more: false, query, records: [] })
      })

      it('leaves the document as it was when no limit is passed', () => {
        expect(Object.keys(JSON.parse(service.formatSyslogResults(stored, true)[0])).sort()).toEqual(['count', 'records'])
      })
    })
  })
})
