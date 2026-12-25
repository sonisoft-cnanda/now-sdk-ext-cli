import {RoleInspector, type SignInState} from '@sonisoft/now-sdk-ext-core'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {clean} from '../../common/record-command.js'

const VERDICTS = {blocked: 'BLOCKED', limited: 'limited', not_blocked: 'nothing on the account blocks it'} as const  

export default class AccessSignIn extends AccessCommand<typeof AccessSignIn> {
  static args = {user: userArg}
  static description = `Say what stops a user from signing in, as far as the account itself says. Read-only.

It knows nothing about passwords, single sign-on or network rules. nex access unlock unlocks a user.`
  static examples = ['<%= config.bin %> <%= command.id %> abel.tuter --auth dev']

  public async run(): Promise<SignInState> {
    const state = await new RoleInspector(this.instance).signInState(this.args.user)
    this.print(
      `${clean(state.user.userName)} (${clean(state.user.name)}): ${VERDICTS[state.verdict]}`, ...state.findings.map(finding => `  ${finding.effect}: ${clean(finding.text)}`),
      ...(state.lastSignIn ? [`  last sign-in: ${clean(state.lastSignIn)} UTC`] : []), ...state.failedSignIns.map(entry => `  failed: ${clean(entry.on)} UTC from ${clean(entry.from)}`),
    )
    return state
  }
}
