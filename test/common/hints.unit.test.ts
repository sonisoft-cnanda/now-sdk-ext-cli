import {afterEach, describe, expect, it, jest} from '@jest/globals'

import {flowRunHints, hintsEnabled, queryHint, tableHints, writeHints} from '../../src/common/hints.js'

describe('hints', () => {
  afterEach(() => jest.restoreAllMocks())

  it('are on unless NEX_HINTS=0', () => {
    expect(hintsEnabled({})).toBe(true)
    expect(hintsEnabled({NEX_HINTS: '1'})).toBe(true)
    expect(hintsEnabled({NEX_HINTS: '0'})).toBe(false)
  })

  it('go to stderr, one hint: line each, and never to stdout', () => {
    const stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const stdout = jest.spyOn(process.stdout, 'write').mockImplementation(() => true)
    writeHints(['first', undefined, 'second'], {})
    expect(stderr).toHaveBeenCalledWith('hint: first\nhint: second\n')
    expect(stdout).not.toHaveBeenCalled()
  })

  it('print nothing when there is nothing to say, or when turned off', () => {
    const stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true)
    writeHints([undefined], {})
    writeHints(['something'], {NEX_HINTS: '0'})
    expect(stderr).not.toHaveBeenCalled()
  })

  describe('queryHint', () => {
    it('names the command built for a system table, with the table taken from the query', () => {
      expect(queryHint('sys_script', 'collection=incident^active=true')).toContain('nex behavior incident lists the business rules')
      expect(queryHint('sys_ui_policy', 'table=change_request')).toContain('nex behavior change_request lists the UI policies')
      expect(queryHint('sys_data_policy2', 'model_table=task')).toContain('nex behavior task lists the data policies')
      expect(queryHint('sys_dictionary', 'name=incident^elementISNOTEMPTY')).toContain('nex schema incident lists')
      expect(queryHint('sys_choice', 'name=incident^element=state')).toContain('nex metadata choice get --table incident --column state')
      expect(queryHint('syslog', 'level=2')).toContain('nex query syslog')
      expect(queryHint('sys_security_acl', 'nameSTARTSWITHincident')).toContain('nex acl list --table <table>')
      expect(queryHint('sys_update_xml', '')).toContain('nex update-set inspect')
      expect(queryHint('wf_workflow', '')).toContain('nex workflow list')
      expect(queryHint('sys_store_app', '')).toContain('nex query app')
    })

    it('uses a placeholder when the query does not name one table', () => {
      expect(queryHint('sys_script', 'collectionINincident,task')).toContain('nex behavior <table> ')
      expect(queryHint('sys_script', undefined)).toContain('nex behavior <table> ')
      // A value that is not a plain name is never copied into a command.
      expect(queryHint('sys_dictionary', 'name=incident;rm -rf')).toContain('nex schema <table> ')
    })

    it('says what the purpose-built command adds, not only that it exists', () => {
      expect(queryHint('sys_script', 'collection=incident')).toContain('inherits from parent tables')
    })

    it('points one record looked up by number at task find', () => {
      expect(queryHint('incident', 'number=INC0010023')).toBe('nex task find --number INC0010023 --table incident returns this one record whole, and fails if it does not exist.')
      expect(queryHint('incident', 'active=true^number=INC0010023')).toContain('nex task find --number INC0010023')
    })

    it('is silent for an ordinary query', () => {
      expect(queryHint('incident', 'active=true^priority=1')).toBeUndefined()
      expect(queryHint('incident', 'numberSTARTSWITHINC')).toBeUndefined()
      expect(queryHint('u_custom', '')).toBeUndefined()
    })

    it('uses the binary name it is given', () => {
      expect(queryHint('syslog', '', 'snx')).toContain('snx query syslog')
    })
  })

  describe('flowRunHints', () => {
    it('fills the context id into the commands that follow a run', () => {
      const id = 'd4e5f6789012345678abcdef01234567'
      const [line] = flowRunHints(id)
      for (const command of ['flow status', 'flow details', 'flow logs']) expect(line).toContain(`nex ${command} --context-id ${id}`)
    })

    it('says nothing without a usable id', () => {
      expect(flowRunHints(undefined)).toEqual([])
      expect(flowRunHints('')).toEqual([])
      expect(flowRunHints('not-an-id')).toEqual([])
    })
  })

  describe('tableHints', () => {
    it('after columns: names the commands for rules, access controls and choices', () => {
      const [line, inherited] = tableHints('columns', 'incident', {parent: 'task'})
      expect(line).toMatch(/^columns only\./)
      for (const command of ['nex behavior incident', 'nex acl list incident', 'nex metadata choice get --table incident --column <column>']) expect(line).toContain(command)
      expect(inherited).toBe('columns inherited from task are not listed: nex schema task')
    })

    it('after columns: says nothing about a parent it cannot name', () => {
      expect(tableHints('columns', 'task')).toHaveLength(1)
      // Core returns the parent's sys_id on some paths (NSE-87): never print it as a table name.
      expect(tableHints('columns', 'incident', {parent: '0123456789abcdef0123456789abcdef'})).toHaveLength(1)
      expect(tableHints('columns', 'incident', {parent: 'Task'})).toHaveLength(1)
    })

    it('after behaviour and access controls: names the other parts', () => {
      expect(tableHints('behavior', 'incident')[0]).toContain('nex schema incident')
      expect(tableHints('behavior', 'incident')[0]).toContain('nex acl list incident')
      expect(tableHints('acls', 'incident')[0]).toContain('nex behavior incident')
      expect(tableHints('acls', 'incident')[0]).toContain('ACLs named for a parent table are not listed')
    })

    it('never suggests the command that was just run', () => {
      expect(tableHints('columns', 'incident')[0]).not.toContain('nex schema incident')
      expect(tableHints('behavior', 'incident')[0]).not.toContain('nex behavior incident ')
      expect(tableHints('acls', 'incident')[0]).not.toContain('nex acl list incident')
    })
  })
})
