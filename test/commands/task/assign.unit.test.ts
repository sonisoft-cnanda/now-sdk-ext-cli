import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { AssignTaskOptions, ServiceNowInstance, TaskRecord } from '@sonisoft/now-sdk-ext-core'

const assignTask = jest.fn<(options: AssignTaskOptions) => Promise<TaskRecord>>()
const findByNumber = jest.fn<(table: string, number: string) => Promise<null | TaskRecord>>()
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  isPolicyRefusal: () => false,
  TaskOperations: jest.fn().mockImplementation(() => ({ assignTask, findByNumber })),
}))
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends Command {
    _logger = { error: jest.fn() }
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    protected checkInput(): void {}
    async init(): Promise<void> {
      await super.init()
      const ctor = this.constructor as typeof Command
      this.flags = (await this.parse({enableJsonFlag: true, flags: ctor.flags, strict: true})).flags
      this.checkInput()
    }

    async run(): Promise<void> {}
  },
}))
const { Assign: Assign } = await import('../../../src/commands/task/assign.js')

const RECORD = 'a'.repeat(32)
const GROUP = {link: 'https://x.example/api/now/table/sys_user_group/g1', value: 'b'.repeat(32)}
let printed: string[]

beforeEach(() => {
  jest.clearAllMocks()
  printed = []
  jest.spyOn(Assign.prototype, 'log').mockImplementation((line?: string) => { printed.push(line ?? '') })
  findByNumber.mockResolvedValue({ number: 'INC0010001', sys_id: RECORD } as TaskRecord)
  assignTask.mockResolvedValue({ assignment_group: GROUP, number: 'INC0010001', state: '2', sys_id: RECORD } as unknown as TaskRecord)
})

describe('nex task assign', () => {
  it('assigns to a group alone: --user used to be required', async () => {
    const { error } = await captureOutput(async () => Assign.run(['--number', 'INC0010001', '--group', 'Service Desk']))
    expect(error).toBeUndefined()
    expect(assignTask).toHaveBeenCalledWith({ assignedTo: undefined, assignmentGroup: 'Service Desk', recordSysId: RECORD, table: 'task' })
    expect(printed.join('\n')).toContain(`Assigning INC0010001 to group 'Service Desk'...`)
  })

  it('assigns to a user and a group together', async () => {
    await captureOutput(async () => Assign.run(['-n', 'INC0010001', '-u', 'admin', '-g', 'Service Desk', '--table', 'incident']))
    expect(assignTask).toHaveBeenCalledWith({ assignedTo: 'admin', assignmentGroup: 'Service Desk', recordSysId: RECORD, table: 'incident' })
    expect(printed.join('\n')).toContain(`Assigning INC0010001 to user 'admin' and group 'Service Desk'...`)
  })

  it('refuses neither a user nor a group as a usage error, before the task is looked up', async () => {
    const { error } = await captureOutput(async () => Assign.run(['--number', 'INC0010001']))
    expect(error?.message).toBe('Give --user, --group, or both: there is nothing to assign the task to.')
    expect((error as {nexUsage?: boolean}).nexUsage).toBe(true)
    expect(findByNumber).not.toHaveBeenCalled()
  })

  it('fails with core\'s message when the instance did not find the user', async () => {
    assignTask.mockRejectedValue(new Error('The instance did not find user "nosuchuser": the field was saved empty.'))
    const { error } = await captureOutput(async () => Assign.run(['--number', 'INC0010001', '--user', 'nosuchuser']))
    expect(error?.message).toContain('The instance did not find user "nosuchuser"')
    expect(printed.join('\n')).not.toContain('Task Assign Result')
  })
})
