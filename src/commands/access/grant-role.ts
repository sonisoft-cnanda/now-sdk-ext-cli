import AccessGrant from './grant.js'

export default class AccessGrantRole extends AccessGrant {
  static examples = ['<%= config.bin %> <%= command.id %> itil --user example --auth dev']

  public async run() {
    if (!this.flags.user) this.error('Use --user with grant-role.', {exit: 2})
    return super.run()
  }
}
