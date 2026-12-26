import {RoleGrants, RoleInspector, type SignInState, type UnlockResult} from '@sonisoft/now-sdk-ext-core'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {clean, yesFlag} from '../../common/record-command.js'
import {rerun} from '../../services/access-display.service.js'

export default class AccessUnlock extends AccessCommand<typeof AccessUnlock> {
  static args = {user: userArg}
  static description = `Unlock a user who is locked out, and reset the count of failed sign-ins.

A password change that is due stays due. Without --yes only says whether the user is locked out.`
  static examples = ['<%= config.bin %> <%= command.id %> abel.tuter --yes --auth dev']
  static flags = {yes: yesFlag('Unlock the user.')}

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
