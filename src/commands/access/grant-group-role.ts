import AccessGrant from './grant.js'

export default class AccessGrantGroupRole extends AccessGrant {
  static examples = ['<%= config.bin %> <%= command.id %> itil --group example --auth dev']

  public async run() {
    if (!this.flags.group) this.error('Use --group with grant-group-role.', {exit: 2})
    return super.run()
  }
}
