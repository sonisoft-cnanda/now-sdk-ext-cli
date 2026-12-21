import { describe, expect, it, jest } from '@jest/globals'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { exitCodeFor } from '../../src/common/exit-codes.js'
import { loadWorkflowExport, parseInput, parseVariables, requireDraftRef, requireExportSource, requireReadableRef, resolveActivity, resolveDraftVersion, resolveExit, resolveReadableVersion } from '../../src/common/workflow-args.js'

const ID = 'a'.repeat(32)

function manager(overrides: Record<string, unknown> = {}): any {
  return {
    getDraftVersion: jest.fn<any>().mockResolvedValue('draft-1'),
    getWorkflowDefinition: jest.fn<any>().mockResolvedValue({
      activities: [
        { conditions: [{ name: 'Always', sysId: 'c1' }], name: 'Begin', sysId: 'b' }, { name: 'Wait', sysId: 'w1' },
        { name: 'Twin', sysId: 't1' }, { name: 'twin', sysId: 't2' },
        { conditions: [{ name: 'Approved', sysId: 'e1' }, { name: 'approved', sysId: 'e2' }, { name: 'Rejected', sysId: ID }], name: 'Appr', sysId: 'ap' },
        { name: 'Listed', sysId: 'c'.repeat(32) },
      ],
    }),
    resolveWorkflow: jest.fn<any>(),
    ...overrides,
  }
}

describe('workflow-args', () => {
  describe('parseVariables', () => {
    it('merges a vars file with --var flags, flags winning, splitting at the first =', () => {
      const dir = mkdtempSync(join(tmpdir(), 'wfargs-'))
      const file = join(dir, 'vars.json')
      writeFileSync(file, JSON.stringify({ duration: 60, script: 'from file' }))
      expect(parseVariables(['script=answer = 1;', 'timer_type=script'], file)).toEqual({
        duration: 60, script: 'answer = 1;', timer_type: 'script',
      })
    })

    it('returns undefined when nothing is given and rejects malformed input', () => {
      expect(parseVariables(undefined, undefined)).toBeUndefined()
      expect(() => parseVariables(['novalue'], undefined)).toThrow('--var must be key=value')
      const dir = mkdtempSync(join(tmpdir(), 'wfargs-'))
      const file = join(dir, 'vars.json')
      writeFileSync(file, '[1,2]')
      expect(() => parseVariables(undefined, file)).toThrow(/JSON object/)
    })
  })

  it('parses --input as a JSON object only', () => {
    expect(parseInput('{"a":"b"}')).toEqual({ a: 'b' })
    expect(parseInput(undefined)).toBeUndefined()
    expect(() => parseInput('[]')).toThrow('--input must be a JSON object')
  })

  describe('versions', () => {
    it('uses --version as given, otherwise the current user\'s draft, and refuses a version that is not that draft', async () => {
      const wm = manager()
      await expect(resolveDraftVersion(wm, undefined, 'given')).resolves.toBe('given')
      await expect(resolveDraftVersion(wm, 'WF')).resolves.toBe('draft-1')
      await expect(resolveDraftVersion(wm, 'WF', 'draft-1')).resolves.toBe('draft-1')
      await expect(resolveDraftVersion(wm, 'WF', 'other')).rejects.toThrow("Version other is not your draft of 'WF' (that is draft-1)")
      await expect(resolveDraftVersion(wm)).rejects.toThrow('Name the draft to work on: pass --workflow <name or sys_id>, or --version <draft version sys_id>.')
    })

    it('reads the user\'s draft first, then the published version', async () => {
      const wm = manager()
      wm.resolveWorkflow.mockResolvedValueOnce({ checkedOutVersion: { byCurrentUser: true, sysId: 'mine' }, publishedVersionSysId: 'pub' })
      await expect(resolveReadableVersion(wm, 'WF')).resolves.toBe('mine')
      wm.resolveWorkflow.mockResolvedValueOnce({ checkedOutVersion: { byCurrentUser: false, sysId: 'theirs' }, publishedVersionSysId: 'pub' })
      await expect(resolveReadableVersion(wm, 'WF')).resolves.toBe('pub')
      wm.resolveWorkflow.mockResolvedValueOnce({ name: 'Empty' })
      await expect(resolveReadableVersion(wm, 'WF')).rejects.toThrow(/no published or checked-out version/)
    })
  })

  describe('resolveActivity', () => {
    it('accepts sys_ids on the version and resolves unique names case-insensitively', async () => {
      const wm = manager()
      await expect(resolveActivity(wm, 'v', 'c'.repeat(32))).resolves.toBe('c'.repeat(32))
      await expect(resolveActivity(wm, 'v', ID)).rejects.toThrow(`Activity ${ID} is not on workflow version v.`)
      await expect(resolveActivity(wm, 'v', 'wait')).resolves.toBe('w1')
    })

    it('resolves exits of the activity only, refusing shared names', async () => {
      const wm = manager()
      await expect(resolveExit(wm, 'v', 'ap', 'rejected')).resolves.toBe(ID)
      await expect(resolveExit(wm, 'v', 'ap', ID)).resolves.toBe(ID)
      await expect(resolveExit(wm, 'v', 'b', ID)).rejects.toThrow(`Exit ${ID} does not belong to that activity.`)
      await expect(resolveExit(wm, 'v', 'ap', 'Approved')).rejects.toThrow("2 exits are named 'Approved'; use a sys_id: e1, e2")
      await expect(resolveExit(wm, 'v', 'ap', 'Maybe')).rejects.toThrow("The activity has no exit 'Maybe'. Exits: Approved, approved, Rejected")
    })

    it('explains missing and ambiguous names', async () => {
      const wm = manager()
      await expect(resolveActivity(wm, 'v', 'Nope')).rejects.toThrow("No activity named 'Nope'. Activities: Begin, Wait, Twin, twin, Appr, Listed")
      await expect(resolveActivity(wm, 'v', 'TWIN')).rejects.toThrow("2 activities are named 'TWIN'; use a sys_id: t1, t2")
    })
  })

  // A command line that cannot work exits 2 (usageError); what depends on the instance stays a plain failure (1).
  describe('exit codes', () => {
    const thrown = (action: () => unknown): unknown => {
      try {
        action()
      } catch (error) {
        return error
      }
    }

    it('a missing workflow, version or file is a usage error, named with the flags the command has', async () => {
      const names = { version: '--version-id <draft version sys_id>', workflow: '--workflow <name or sys_id>' }
      const publish = thrown(() => requireDraftRef(undefined, undefined, names)) as Error
      expect(publish.message).toBe('Name the draft to work on: pass --workflow <name or sys_id>, or --version-id <draft version sys_id>.')
      expect(exitCodeFor(publish)).toBe(2)
      expect(exitCodeFor(await resolveDraftVersion(manager(), undefined, undefined, names).catch(error => error))).toBe(2)
      expect(exitCodeFor(thrown(() => requireReadableRef(undefined, undefined)))).toBe(2)
      expect(exitCodeFor(await resolveReadableVersion(manager()).catch(error => error))).toBe(2)
      expect(exitCodeFor(thrown(() => requireExportSource(undefined, undefined)))).toBe(2)
      expect(exitCodeFor(thrown(() => requireExportSource('WF', 'export.json')))).toBe(2)
      expect(thrown(() => requireDraftRef('WF', undefined))).toBeUndefined()
      expect(thrown(() => requireDraftRef(undefined, 'v'))).toBeUndefined()
      expect(thrown(() => requireExportSource(undefined, 'export.json'))).toBeUndefined()
    })

    it('a malformed --var, --vars-file, --input or --file is a usage error', async () => {
      expect(exitCodeFor(thrown(() => parseVariables(['novalue'], undefined)))).toBe(2)
      expect(exitCodeFor(thrown(() => parseVariables(undefined, join(tmpdir(), 'no-such-file.json'))))).toBe(2)
      expect(exitCodeFor(thrown(() => parseInput('[]')))).toBe(2)
      expect(exitCodeFor(thrown(() => parseInput('{')))).toBe(2)
      const file = join(mkdtempSync(join(tmpdir(), 'wfargs-')), 'not-an-export.json')
      writeFileSync(file, '{"format":"other"}')
      const wm = () => manager()
      const notExport = await loadWorkflowExport(wm, undefined, file, 'current').catch(error => error)
      expect(notExport.message).toBe(`${file} is not a \`nex workflow export\` document.`)
      expect(exitCodeFor(notExport)).toBe(2)
      expect(exitCodeFor(await loadWorkflowExport(wm, undefined, join(tmpdir(), 'no-such-export.json'), 'current').catch(error => error))).toBe(2)
    })

    it('what the instance decides is a failure, not a usage error', async () => {
      const wm = manager()
      expect(exitCodeFor(await resolveDraftVersion(wm, 'WF', 'other').catch(error => error))).toBe(1)
      expect(exitCodeFor(await resolveActivity(wm, 'v', 'Nope').catch(error => error))).toBe(1)
      expect(exitCodeFor(await resolveExit(wm, 'v', 'ap', 'Maybe').catch(error => error))).toBe(1)
    })
  })
})
