import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'

import PolicyStatus from '../../../src/commands/policy/status.js'

type Status = {layers: string[]; permitted: Record<string, {allowed: boolean; decidedBy: string}>; source: string; warnings: string[]}

/** Run the command; `document` is what it wrote on stdout. */
async function status(argv: string[]): Promise<{document: string; result: Status}> {
  const output = jest.spyOn(console, 'log').mockImplementation(() => undefined)
  try {
    const result = await PolicyStatus.run(argv) as Status
    return {document: output.mock.calls.flat().join('\n'), result}
  } finally {
    output.mockRestore()
  }
}

describe('nex policy status --json', () => {
  let saved: string | undefined
  beforeEach(() => {
    saved = process.env.NEX_POLICY_DENY
  })
  afterEach(() => {
    if (saved === undefined) delete process.env.NEX_POLICY_DENY
    else process.env.NEX_POLICY_DENY = saved
    jest.restoreAllMocks()
  })

  it('carries the layers, in order, as the text output lists them', async () => {
    delete process.env.NEX_POLICY_DENY
    const {document, result} = await status(['--read-only', '--json'])
    expect(result.layers).toEqual(['command-line flag', 'default (changes permitted)'])
    expect(result.warnings).toEqual([])
    expect(result.permitted.write).toEqual({allowed: false, decidedBy: 'command-line flag'})
    // stdout is that one document.
    expect(JSON.parse(document)).toEqual(result)
  })

  it('carries the warning about a mistyped NEX_POLICY_DENY, which is why everything is refused', async () => {
    process.env.NEX_POLICY_DENY = 'wrtie'
    const {result} = await status(['--json'])
    expect(result.permitted.write.allowed).toBe(false)
    expect(result.permitted.execute.allowed).toBe(false)
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('NEX_POLICY_DENY contains unrecognised value(s): wrtie')
    expect(result.layers[0]).toBe(result.permitted.write.decidedBy)
    expect(result.layers.at(-1)).toBe('default (changes permitted)')
  })

  it('names the same layers in text mode', async () => {
    delete process.env.NEX_POLICY_DENY
    const lines: string[] = []
    jest.spyOn(PolicyStatus.prototype, 'log').mockImplementation((line?: string) => { lines.push(line ?? '') })
    const result = await PolicyStatus.run(['--deny-write']) as Status
    const listed = lines.slice(lines.indexOf('Layers, highest priority first:') + 1).map(line => line.trim())
    expect(listed).toEqual(result.layers)
  })
})
