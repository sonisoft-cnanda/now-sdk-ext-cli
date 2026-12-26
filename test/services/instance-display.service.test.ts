import { describe, expect, it } from '@jest/globals'
import type { InstanceOverviewResult } from '@sonisoft/now-sdk-ext-core'

import { InstanceDisplayService, type Permitted } from '../../src/services/instance-display.service.js'

const id = (n: number): string => n.toString(16).padStart(32, '0')
const overview = (change: Partial<InstanceOverviewResult> = {}): InstanceOverviewResult => ({
  application: {name: 'Acme App', scope: 'x_acme_app', sysId: id(2)},
  customApplications: {count: 2, listed: [{name: 'Alpha', scope: 'x_acme_alpha', sysId: id(21)}, {name: 'Zeta', scope: 'x_acme_zeta', sysId: id(20), version: '1.2.0'}], truncated: false},
  instance: {alias: 'dev', url: 'https://dev.example.com'},
  status: 'complete',
  updateSet: {isDefault: false, name: 'Feature work', state: 'in progress', sysId: id(3)},
  user: {name: 'Pat Developer', roles: ['admin', 'itil'], sysId: id(1), userName: 'pat.dev'},
  version: {build: 'glide-xanadu.zip', buildTag: 'glide-xanadu-07-02-2024__patch4', family: 'Xanadu'},
  warnings: [],
  ...change,
})
const open: Permitted = {execute: {allowed: true, decidedBy: 'default (changes permitted)'}, write: {allowed: true, decidedBy: 'default (changes permitted)'}}
const locked: Permitted = {execute: {allowed: false, decidedBy: 'NEX_POLICY_DENY'}, write: {allowed: false, decidedBy: 'command-line flag'}}
const service = new InstanceDisplayService()
const text = (change: Partial<InstanceOverviewResult> = {}, permitted = open): string => service.render(overview(change), permitted).join('\n')

describe('InstanceDisplayService', () => {
  it('opens with the instance, the release and who is signed in', () => {
    const lines = service.render(overview(), open)
    expect(lines[0]).toBe('dev — https://dev.example.com')
    expect(lines[1]).toMatch(/Release +Xanadu · glide-xanadu-07-02-2024__patch4/)
    expect(lines[2]).toMatch(/Signed in +pat\.dev \(Pat Developer\)/)
  })

  it('counts the roles, says when admin is among them, and lists them', () => {
    expect(text()).toMatch(/Roles +2, including admin: admin, itil/)
    expect(text({user: {name: 'x', roles: [], sysId: id(1), userName: 'x'}})).toMatch(/Roles +none/)
  })

  it('lists 30 roles and says how many more there are', () => {
    const roles = Array.from({length: 45}, (_unused, index) => `role_${String(index).padStart(2, '0')}`)
    const output = text({user: {name: 'x', roles, sysId: id(1), userName: 'x'}})
    expect(output).toContain('role_29, and 15 more (--json has all)')
    expect(output).not.toContain('role_30')
  })

  it('says that security_admin needs elevating', () => {
    expect(text({user: {name: 'x', roles: ['security_admin'], sysId: id(1), userName: 'x'}})).toContain('security_admin takes effect only when elevated: add --elevate security_admin')
    expect(text()).not.toContain('--elevate')
  })

  it('leaves the roles line out when the roles could not be read: no line reads as "none"', () => {
    expect(text({user: {name: 'x', sysId: id(1), userName: 'x'}})).not.toMatch(/Roles/)
  })

  it('names the application and update set that work lands in', () => {
    const output = text()
    expect(output).toMatch(/WORKING IN\n {2}Application +Acme App \(x_acme_app\)\n {2}Update set +Feature work \[in progress\]/)
  })

  it('warns about a Default update set, and about one that is closed', () => {
    expect(text({updateSet: {isDefault: true, name: 'Default', state: 'in progress', sysId: id(3)}})).toContain('This is a Default update set: changes captured in it are not meant to be moved')
    expect(text({updateSet: {isDefault: false, name: 'Done', state: 'complete', sysId: id(3)}})).toContain('It is complete, so it captures nothing new.')
  })

  it('says "could not be read", not nothing, for a part that is missing', () => {
    const output = text({application: undefined, updateSet: undefined, warnings: [{code: 'request_failed', message: 'Could not read the current application and update set: HTTP 500'}]})
    expect(output).toMatch(/Application +could not be read/)
    expect(output).toMatch(/Update set +could not be read/)
    expect(output).toContain('INCOMPLETE (1 part could not be read; what is shown above is still right)\n  Could not read the current application and update set: HTTP 500')
  })

  it('says what this run may do, and what refused it', () => {
    expect(text()).toMatch(/THIS RUN MAY\n {2}read +yes\n {2}write +yes {3}change records and configuration\n {2}execute +yes {3}run scripts on the instance/)
    expect(text({}, locked)).toMatch(/write +no {4}refused by command-line flag\n {2}execute +no {4}refused by NEX_POLICY_DENY/)
  })

  it('lists the applications developed on the instance, or says there are none or more', () => {
    expect(text()).toMatch(/APPLICATIONS DEVELOPED HERE \(2\)\n {2}x_acme_alpha +Alpha\n {2}x_acme_zeta +Zeta {3}1\.2\.0/)
    expect(text({customApplications: {count: 0, listed: [], truncated: false}})).toContain('APPLICATIONS DEVELOPED HERE (0)\n  none')
    expect(text({customApplications: {count: 1, listed: [{name: 'Alpha', scope: 'x_a', sysId: id(1)}], truncated: true}})).toContain('(the first 1; there are more)')
    expect(text({customApplications: undefined})).not.toContain('APPLICATIONS DEVELOPED HERE')
  })

  describe('next', () => {
    const commands = (change: Partial<InstanceOverviewResult> = {}, permitted = open): string[] => service.next(overview(change), permitted).map(entry => entry.command)

    it('always names the table command', () => {
      expect(commands()[0]).toBe('nex table <table>')
    })

    it('suggests a named update set when the current one is a Default set and writing is allowed', () => {
      const defaultSet = {updateSet: {isDefault: true, name: 'Default', state: 'in progress', sysId: id(3)}}
      expect(commands(defaultSet)).toContain('nex update-set create --name <name>')
      expect(commands(defaultSet, locked)).not.toContain('nex update-set create --name <name>')
      expect(commands()).not.toContain('nex update-set create --name <name>')
    })

    it('points at policy status only when something is refused', () => {
      expect(commands({}, locked)).toContain('nex policy status')
      expect(commands()).not.toContain('nex policy status')
    })

    it('uses the binary name it is given', () => {
      expect(service.next(overview(), open, 'nex2')[0].command).toBe('nex2 table <table>')
    })
  })
})
