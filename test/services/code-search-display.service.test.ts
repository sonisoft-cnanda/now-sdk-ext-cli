import { describe, it, expect } from '@jest/globals'
import type { CodeSearchResult, CodeSearchTableRecord } from '@sonisoft/now-sdk-ext-core'

import { CodeSearchDisplayService, MATCH_LINE_WIDTH } from '../../src/services/code-search-display.service.js'

describe('CodeSearchDisplayService', () => {
  const service = new CodeSearchDisplayService()

  describe('formatSearchResults', () => {
    // Core's CodeSearchResult (CodeSearchModels.d.ts): one record field that matched. It has no sys_id, match or
    // context, which the formatter used to read; the matching lines are in lineMatches.
    const results: CodeSearchResult[] = [
      {
        field: 'script',
        fieldLabel: 'Script',
        firstMatchContext: '    var gr = new GlideRecord("incident");',
        firstMatchLine: 12,
        lineMatches: [
          { context: '    var gr = new GlideRecord("incident");', escaped: '    var gr = new GlideRecord(&quot;incident&quot;);', line: 12 },
          { context: '    var child = new GlideRecord("task");', line: 40 },
        ],
        matchCount: 2,
        name: 'MyScriptInclude',
        table: 'sys_script_include',
        tableLabel: 'Script Include',
      },
      {
        field: 'script',
        fieldLabel: 'Script',
        firstMatchContext: 'current.update();',
        firstMatchLine: 3,
        lineMatches: [{ context: 'current.update();', line: 3 }],
        matchCount: 1,
        name: 'OnBeforeInsert',
        table: 'sys_script',
        tableLabel: 'Business Rule',
      },
    ]

    it('shows the first matching line of each result, with its line number', () => {
      const output = service.formatSearchResults(results, false).join('\n')

      expect(output).toContain('=== Code Search Results (2) ===')
      expect(output).toContain('1. MyScriptInclude')
      expect(output).toContain('Table:    sys_script_include (Script Include)')
      expect(output).toContain('Field:    script (Script)')
      expect(output).toContain('Matches:  2')
      expect(output).toContain('Line 12:  var gr = new GlideRecord("incident");')
      expect(output).toContain('2. OnBeforeInsert')
      expect(output).toContain('Table:    sys_script (Business Rule)')
      expect(output).toContain('Line 3:   current.update();')
      expect(output).toContain('Total: 2 result(s)')
      // Only the first line of a result is printed, and the output says so.
      expect(output).not.toContain('new GlideRecord("task")')
      expect(output).toContain('Only the first matching line of each result is shown. --json has every line.')
    })

    it('does not point at --json when every result has one matching line', () => {
      const output = service.formatSearchResults([results[1]], false).join('\n')
      expect(output).toContain('Line 3:   current.update();')
      expect(output).not.toContain('--json')
    })

    it('prints the first match from firstMatchContext when lineMatches is missing', () => {
      const { lineMatches: _omitted, ...withoutLines } = results[1]
      const output = service.formatSearchResults([withoutLines as CodeSearchResult], false).join('\n')
      expect(output).toContain('Matches:  1')
      expect(output).toContain('Line 3:   current.update();')
    })

    it('labels a match with no line number as a match', () => {
      const output = service.formatSearchResults([{ ...results[1], firstMatchLine: 0, lineMatches: [{ context: 'current.update();', line: 0 }] }], false).join('\n')
      expect(output).toContain('Match:    current.update();')
      expect(output).not.toContain('Line 0')
    })

    it('prints a matching line as one line, cut at the width', () => {
      const long = `var a = "${'x'.repeat(500)}";`
      const output = service.formatSearchResults([
        { ...results[1], lineMatches: [{ context: `\t\tif (a) {\n\t\t\treturn ${long}`, line: 7 }] },
      ], false).join('\n')
      const line = output.split('\n').find(text => text.includes('Line 7:'))!
      expect(line.startsWith('   Line 7:   if (a) { return var a = "xxx')).toBe(true)
      expect(line.endsWith('…')).toBe(true)
      expect(line.length).toBe('   Line 7:   '.length + MATCH_LINE_WIDTH + 1)
    })

    it('does not repeat a label that says the same as the name', () => {
      const output = service.formatSearchResults([{ ...results[1], fieldLabel: 'script', tableLabel: '' }], false).join('\n')
      expect(output).toContain('Table:    sys_script\n')
      expect(output).toContain('Field:    script\n')
    })

    it('should format results as JSON, with every matching line', () => {
      const lines = service.formatSearchResults(results, true)
      expect(lines).toHaveLength(1)

      const parsed = JSON.parse(lines[0])
      expect(parsed).toHaveLength(2)
      expect(parsed[0].name).toBe('MyScriptInclude')
      expect(parsed[0].table).toBe('sys_script_include')
      expect(parsed[0].lineMatches).toHaveLength(2)
      expect(parsed[1].name).toBe('OnBeforeInsert')
    })

    it('should handle empty results as text', () => {
      const lines = service.formatSearchResults([], false)
      const output = lines.join('\n')
      expect(output).toContain('No search results found.')
    })

    it('should handle empty results as JSON', () => {
      const lines = service.formatSearchResults([], true)
      expect(lines).toHaveLength(1)

      const parsed = JSON.parse(lines[0])
      expect(parsed).toHaveLength(0)
    })

    it('should handle a result with no matching lines and no name', () => {
      const bare = { field: '', fieldLabel: '', firstMatchContext: '', firstMatchLine: 0, lineMatches: [], matchCount: 0, name: '', table: '', tableLabel: '' }
      const output = service.formatSearchResults([bare], false).join('\n')

      expect(output).toContain('1. Unnamed')
      expect(output).not.toContain('Table:')
      expect(output).not.toContain('Field:')
      expect(output).not.toContain('Matches:')
      expect(output).not.toContain('Match:')
      expect(output).not.toContain('Line ')
    })
  })

  describe('formatSearchGroups', () => {
    const mockGroups = [
      {
        name: 'Script Includes',
        sys_id: 'group-001',
        description: 'All script include tables',
        order: 100,
      },
      {
        name: 'Business Rules',
        sys_id: 'group-002',
        description: 'Business rule tables',
        order: 200,
      },
    ]

    it('should format groups as text with all fields', () => {
      const lines = service.formatSearchGroups(mockGroups, false)
      const output = lines.join('\n')

      expect(output).toContain('=== Search Groups (2) ===')
      expect(output).toContain('1. Script Includes')
      expect(output).toContain('Sys ID:       group-001')
      expect(output).toContain('Description:  All script include tables')
      expect(output).toContain('Order:        100')
      expect(output).toContain('2. Business Rules')
      expect(output).toContain('Total: 2 group(s)')
    })

    it('should format groups as JSON', () => {
      const lines = service.formatSearchGroups(mockGroups, true)
      expect(lines).toHaveLength(1)

      const parsed = JSON.parse(lines[0])
      expect(parsed).toHaveLength(2)
      expect(parsed[0].name).toBe('Script Includes')
      expect(parsed[1].name).toBe('Business Rules')
    })

    it('should handle empty groups as text', () => {
      const lines = service.formatSearchGroups([], false)
      const output = lines.join('\n')
      expect(output).toContain('No search groups found.')
    })

    it('should handle empty groups as JSON', () => {
      const lines = service.formatSearchGroups([], true)
      expect(lines).toHaveLength(1)

      const parsed = JSON.parse(lines[0])
      expect(parsed).toHaveLength(0)
    })

    it('should fall back to label when name is not present', () => {
      const groupsWithLabel = [{ label: 'Custom Label', sys_id: 'g-001' }]
      const lines = service.formatSearchGroups(groupsWithLabel, false)
      const output = lines.join('\n')
      expect(output).toContain('1. Custom Label')
    })

    it('should show Unnamed when neither name nor label is present', () => {
      const unnamedGroups = [{ sys_id: 'g-anon' }]
      const lines = service.formatSearchGroups(unnamedGroups, false)
      const output = lines.join('\n')
      expect(output).toContain('1. Unnamed')
    })

    it('should handle groups without optional fields', () => {
      const sparseGroups = [{ name: 'Minimal Group' }]
      const lines = service.formatSearchGroups(sparseGroups, false)
      const output = lines.join('\n')

      expect(output).toContain('1. Minimal Group')
      expect(output).not.toContain('Sys ID:')
      expect(output).not.toContain('Description:')
      expect(output).not.toContain('Order:')
    })
  })

  describe('formatTablesForGroup', () => {
    const mockTables = [
      {
        name: 'sys_script_include',
        sys_id: 'table-001',
        search_fields: 'script',
        table: 'sys_script_include',
      },
      {
        name: 'sys_script',
        sys_id: 'table-002',
        search_fields: 'script,condition',
        table: 'sys_script',
      },
    ]

    it('should format tables as text with group name', () => {
      const lines = service.formatTablesForGroup(mockTables, 'Script Includes', false)
      const output = lines.join('\n')

      expect(output).toContain('=== Tables in Search Group "Script Includes" (2) ===')
      expect(output).toContain('1. sys_script_include')
      expect(output).toContain('Sys ID:          table-001')
      expect(output).toContain('Search Fields:   script')
      expect(output).toContain('2. sys_script')
      expect(output).toContain('Search Fields:   script,condition')
      expect(output).toContain('Total: 2 table(s)')
    })

    it('should format tables as JSON with group name', () => {
      const lines = service.formatTablesForGroup(mockTables, 'Script Includes', true)
      expect(lines).toHaveLength(1)

      const parsed = JSON.parse(lines[0])
      expect(parsed.group).toBe('Script Includes')
      expect(parsed.tables).toHaveLength(2)
      expect(parsed.tables[0].name).toBe('sys_script_include')
    })

    it('should handle empty tables as text', () => {
      const lines = service.formatTablesForGroup([], 'Empty Group', false)
      const output = lines.join('\n')
      expect(output).toContain('No tables found for search group "Empty Group".')
    })

    it('should handle empty tables as JSON', () => {
      const lines = service.formatTablesForGroup([], 'Empty Group', true)
      expect(lines).toHaveLength(1)

      const parsed = JSON.parse(lines[0])
      expect(parsed.group).toBe('Empty Group')
      expect(parsed.tables).toHaveLength(0)
    })

    it('should fall back to label when name is not present', () => {
      const tablesWithLabel = [{ label: 'Script Include Table', sys_id: 't-001' }]
      const lines = service.formatTablesForGroup(tablesWithLabel, 'Group', false)
      const output = lines.join('\n')
      expect(output).toContain('1. Script Include Table')
    })

    it('should handle tables without optional fields', () => {
      const sparseTables = [{ name: 'Minimal Table' }]
      const lines = service.formatTablesForGroup(sparseTables, 'Group', false)
      const output = lines.join('\n')

      expect(output).toContain('1. Minimal Table')
      expect(output).not.toContain('Sys ID:')
      expect(output).not.toContain('Search Fields:')
      expect(output).not.toContain('Table:')
    })
  })

  describe('formatAddTableResult', () => {
    const GROUP = 'a'.repeat(32)
    const RECORD = 'b'.repeat(32)
    // Core's CodeSearchTableRecord as the Table API returns it from a POST: the reference to the group is
    // {link, value}, not a string.
    const created: CodeSearchTableRecord = {
      search_fields: 'script,description',
      search_group: { link: `https://dev.service-now.com/api/now/table/sn_codesearch_search_group/${GROUP}`, value: GROUP },
      sys_created_on: '2026-01-05 10:00:00',
      sys_id: RECORD,
      sys_updated_on: '2026-01-05 10:00:00',
      table: 'u_custom_script',
    }
    const group = { name: 'Default Code Search Group', sys_id: GROUP }

    it('names the group, with its sys_id, and never prints the reference object', () => {
      const output = service.formatAddTableResult(created, false, group).join('\n')

      expect(output).toContain('Table added to search group successfully!')
      expect(output).toContain('Table:          u_custom_script')
      expect(output).toContain('Search Fields:  script,description')
      expect(output).toContain(`Search Group:   Default Code Search Group (${GROUP})`)
      expect(output).toContain(`Sys ID:         ${RECORD}`)
      expect(output).not.toContain('[object Object]')
    })

    it('prints the sys_id of the group when its name is not known', () => {
      const output = service.formatAddTableResult(created, false).join('\n')
      expect(output).toContain(`Search Group:   ${GROUP}`)
      expect(output).not.toContain('[object Object]')
    })

    it('prints a group that came back as a plain sys_id', () => {
      const output = service.formatAddTableResult({ ...created, search_group: GROUP }, false, group).join('\n')
      expect(output).toContain(`Search Group:   Default Code Search Group (${GROUP})`)
    })

    it('returns the record as the instance created it under --json', () => {
      const lines = service.formatAddTableResult(created, true, group)
      expect(lines).toHaveLength(1)
      expect(JSON.parse(lines[0])).toEqual(created)
    })

    it('should format error result as text', () => {
      const errorResult = { error: 'Table already exists in search group' }
      const lines = service.formatAddTableResult(errorResult, false)
      const output = lines.join('\n')

      expect(output).toContain('Failed to add table: Table already exists in search group')
    })

    it('should format error result as JSON', () => {
      const errorResult = { error: 'Table already exists in search group' }
      const lines = service.formatAddTableResult(errorResult, true)
      expect(lines).toHaveLength(1)

      const parsed = JSON.parse(lines[0])
      expect(parsed.error).toBe('Table already exists in search group')
    })

    it('should handle result with only some fields', () => {
      const partialResult = { table: 'sys_script' }
      const lines = service.formatAddTableResult(partialResult, false)
      const output = lines.join('\n')

      expect(output).toContain('Table added to search group successfully!')
      expect(output).toContain('Table:          sys_script')
      expect(output).not.toContain('Search Fields:')
      expect(output).not.toContain('Search Group:')
      expect(output).not.toContain('Sys ID:')
    })
  })
})
