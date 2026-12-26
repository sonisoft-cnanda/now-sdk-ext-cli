import {RoleInspector, type SignInState} from '@sonisoft/now-sdk-ext-core'

import type {CommandGuide} from '../../common/command-guide.js'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {clean} from '../../common/record-command.js'

const VERDICTS = {blocked: 'BLOCKED', limited: 'limited', not_blocked: 'nothing on the account blocks it'} as const

export default class AccessSignIn extends AccessCommand<typeof AccessSignIn> {
  static args = {user: userArg}
  static description = `Checks the account, not the password, single sign-on or network rules. Shows up to ten failed sign-ins from the event log, newest first. Times are UTC.`
  static examples = [
    '<%= config.bin %> <%= command.id %> abel.tuter',
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --json',
  ]
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['login', 'authentication', 'locked out', 'failed attempts', 'inactive user'],
    output: '{user, verdict, findings[], lastSignIn, failedSignIns[]}',
    seeAlso: ['access roles', 'access check'],
    useFor: ['finding why a user cannot log in', 'checking account lockout and recent failed attempts'],
    useInstead: [
      {command: 'access unlock', for: 'clearing a lockout after checking the account'},
    ],
  }
  static summary = 'Diagnose account restrictions and recent failed sign-ins for a user.'

  public async run(): Promise<SignInState> {
    const state = await new RoleInspector(this.instance).signInState(this.args.user)
    this.print(
      `${clean(state.user.userName)} (${clean(state.user.name)}): ${VERDICTS[state.verdict]}`, ...state.findings.map(finding => `  ${finding.effect}: ${clean(finding.text)}`),
      ...(state.lastSignIn ? [`  last sign-in: ${clean(state.lastSignIn)} UTC`] : []), ...state.failedSignIns.map(entry => `  failed: ${clean(entry.on)} UTC from ${clean(entry.from)}`),
    )
    return state
  }
}
