import AccessGrant from './grant.js'

export default class AccessContainRole extends AccessGrant {
  static examples = ['<%= config.bin %> <%= command.id %> itil --in-role example --auth dev']

  public async run() {
    if (!this.flags['in-role']) this.error('Use --in-role with contain-role.', {exit: 2})
    return super.run()
  }
}
