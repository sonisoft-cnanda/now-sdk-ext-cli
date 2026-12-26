import {describe, expect, it} from '@jest/globals'

import {DEFAULT_MAX_BYTES, nexWording, TableDisplayService} from '../../src/services/table-display.service.js'
import {incidentProfile} from '../fixtures/table-profile.js'

// The rendering is core's TableProfileText and is tested there (test/unit/sn/table/TableProfileText.test.ts).
// What is tested here is what the CLI adds: the commands the text names.
const service = new TableDisplayService()
const text = (options = {}, profile = incidentProfile()): string => service.render(profile, options).join('\n')
const block = (output: string, title: string): string => output.slice(output.indexOf(`\n${title}`)).split('\n\n')[0]

describe('TableDisplayService', () => {
  it('renders the brief: the table, the index, the lists, then MORE', () => {
    const output = text()
    expect(output).toMatch(/^incident — Incident\n/)
    const order = ['WHAT EXISTS', 'COLUMNS', 'BUSINESS RULES', 'ACCESS CONTROLS', 'MORE']
    const positions = order.map(title => output.indexOf(`\n${title}`))
    expect(positions.every(position => position > 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it('names nex commands wherever the text points onward', () => {
    const output = text()
    expect(output).toContain('Items on global apply to every table. List them with: nex table incident --include-global')
    const more = block(output, 'MORE')
    expect(more).toMatch(/nex behavior incident --category business_rules --details scripts +script bodies/)
    expect(more).toMatch(/nex metadata choice get --table incident --column <column> +a long choice list in full/)
    expect(more).toMatch(/nex acl show <sys_id> +one access control/)
    expect(more).toMatch(/nex table incident --view ess +the form in another view/)
    expect(more).toMatch(/nex table task +the parent table, Task, on its own/)
    expect(more).toMatch(/nex table incident --show <part,\.\.\.> +parts in full, with uncut conditions; part names are in nex table --help/)
  })

  it('names the command that lists a part it had no room for', () => {
    const tight = text({maxBytes: 2500})
    expect(block(tight, 'NOT LISTED')).toMatch(/Access controls +4 +nex table incident --show acls/)
  })

  it('returns the same commands as `next`, for the --json document', () => {
    const commands = service.next(incidentProfile()).map(entry => entry.command)
    expect(commands).toEqual(expect.arrayContaining(['nex table task', 'nex acl show <sys_id>', 'nex table incident --show <part,...>']))
  })

  it('uses the binary name it is given', () => {
    expect(service.next(incidentProfile(), {bin: 'snx'}).every(entry => entry.command.startsWith('snx '))).toBe(true)
    expect(text({bin: 'snx'})).not.toContain('nex ')
    expect(nexWording('snx').partsHelp).toBe('part names are in snx table --help')
  })

  it('passes --show, --brief and the limit through', () => {
    expect(text({brief: true})).not.toContain('\nCOLUMNS')
    expect(text({show: ['acls']})).not.toContain('\nCOLUMNS')
    expect(text({show: ['acls']})).toContain('\nACCESS CONTROLS')
    // The index and MORE are always printed; the limit governs the lists between them.
    expect(Buffer.byteLength(text({maxBytes: 4000}))).toBeLessThanOrEqual(4000)
    expect(text({maxBytes: 4000})).toContain('NOT LISTED')
  })

  it('has the limit core gives, inside what an agent harness reads back from a command', () => {
    expect(DEFAULT_MAX_BYTES).toBe(28_000)
  })
})
