import {afterEach, describe, expect, it, jest} from '@jest/globals'
import {Parser} from '@oclif/core'
import {ServiceNowInstance, UpdateSetManager, WorkingSetError} from '@sonisoft/now-sdk-ext-core'

import UpdateSetComplete from '../../../src/commands/update-set/complete.js'
import {Create} from '../../../src/commands/update-set/create.js'
import {Inspect} from '../../../src/commands/update-set/inspect.js'
import {projectWorkingSetError} from '../../../src/services/working-set-display.service.js'

const id = 'a'.repeat(32)
const set = {sys_id: id, state: 'in progress', name: 'Story'}
const instance = new ServiceNowInstance({alias: 'unit-test'})
const original = process.env.NEX_HINTS

afterEach(() => {
  jest.restoreAllMocks()
  if (original === undefined) delete process.env.NEX_HINTS
  else process.env.NEX_HINTS = original
})

for (const [Command, argv] of [[Create, ['--name', 'Story']], [UpdateSetComplete, [id, '--expected-captures', '1']]] as const) {
  describe(Command.name, () => {
    const parse = (extra: string[]) => Parser.parse([...argv, ...extra], {args: Command.args, flags: Command.flags} as any)
    it.each(['--description', '--notes', '-d'])('parses %s as the description and rejects blanks', async flag => {
      const {flags} = await parse([flag, 'Review text'])
      expect(flags.description).toBe('Review text')
      const blank = await parse([flag, '   '])
      const target = Object.assign(Object.create(Command.prototype), {flags: blank.flags})
      expect(() => target.checkInput()).toThrow('nonblank')
    })
    it('rejects conflicting aliases', async () => {
      await expect(parse(['--notes', 'first', '--description', 'second'])).rejects.toThrow()
    })
  })
}

it('suggests only help on an omitted description, even on a named instance, and respects hint suppression', async () => {
  const stderr = jest.spyOn(process.stderr, 'write').mockReturnValue(true)
  const flags = {auth: 'other', 'cred-store': true, name: set.name}
  const local = {instance, log: jest.fn(), parse: async () => ({flags})}
  jest.spyOn(UpdateSetManager.prototype, 'createUpdateSet').mockResolvedValue(set as any)
  jest.spyOn(UpdateSetManager.prototype, 'inspectUpdateSet').mockResolvedValue({updateSet: {...set, description: ''}, totalRecords: 1, components: []} as any)
  for (const Command of [Create, Inspect]) {
    const cmd = Object.assign(Object.create(Command.prototype), local)
    process.env.NEX_HINTS = '1'
    stderr.mockClear()
    await cmd.run()
    expect(stderr).toHaveBeenCalledWith(expect.stringMatching(/--notes.*nex update-set complete --help/))
    expect(stderr.mock.calls.flat().join('')).not.toMatch(/<|--expected-captures|aaaaaaaa/)
    process.env.NEX_HINTS = '0'
    stderr.mockClear()
    await cmd.run()
    expect(stderr).not.toHaveBeenCalled()
  }
})

it('reports a completed set rather than encouraging a second write', () => {
  const failure = projectWorkingSetError(new WorkingSetError('description_not_verified', {updateSet: id, state: 'complete'}), 'complete')
  expect(failure.message).toContain('is Complete')
  expect(failure.remediation[0]).toMatch(/Do not repeat.*inspect --sys-id.*--json.*restore/)
})
