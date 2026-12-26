import AccessRevoke from './revoke.js'

export default class AccessRevokeRole extends AccessRevoke {
  static examples = ['<%= config.bin %> <%= command.id %> itil --user example --auth dev']

  public async run() {
    if (!this.flags.user) this.error('Use --user with revoke-role.', {exit: 2})
    return super.run()
  }
}
