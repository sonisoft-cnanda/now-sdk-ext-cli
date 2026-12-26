import {RoleGrants, RoleInspector, type SignInState, type UnlockResult} from '@sonisoft/now-sdk-ext-core'

import type {CommandGuide} from '../../common/command-guide.js'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {clean, yesFlag} from '../../common/record-command.js'
import {rerun} from '../../services/access-display.service.js'

export default class AccessUnlock extends AccessCommand<typeof AccessUnlock> {
  static args = {user: userArg}
  static description = `Without --yes, reports the lockout state only. With --yes, unlocks a locked account and reads it back. A required password change stays due.`
  static examples = [
    '<%= config.bin %> <%= command.id %> abel.tuter',
    '<%= config.bin %> <%= command.id %> abel.tuter --yes',
  ]
  static flags = {yes: yesFlag('Unlock the user.')}
  static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['login', 'locked out', 'failed sign-ins', 'account recovery'],
    output: '{user, verdict, findings[], lastSignIn, failedSignIns[]} for a preview; {user, unlocked} with --yes',
    seeAlso: ['access roles'],
    useFor: ['checking whether an account is locked', 'clearing a lockout without changing the password'],
    useInstead: [
      {command: 'access sign-in', for: 'diagnosing login restrictions beyond a lockout'},
    ],
  }
  static summary = 'Check a user’s lockout or unlock the account and reset failed attempts.'

  public async run(): Promise<SignInState | UnlockResult> {
    if (this.flags.yes) {
      const result = await new RoleGrants(this.instance).unlockUser(this.args.user)
      this.print(result.unlocked ? `${clean(result.user.name)} is unlocked; read back.` : `${clean(result.user.name)} was not locked out; nothing was changed.`)
      return result
    }

    const state = await new RoleInspector(this.instance).signInState(this.args.user); const locked = state.findings.some(finding => finding.fact === 'locked_out')
    this.print(`${clean(state.user.userName)} is ${locked ? '' : 'not '}locked out. Nothing was changed.${locked ? ` To unlock: ${rerun('unlock', this.argv)}` : ''}`)
    return state
  }
}
