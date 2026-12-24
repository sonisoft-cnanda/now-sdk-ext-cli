import {Args} from '@oclif/core'
import {setDefaultAlias} from '@sonisoft/sn-credstore'

import {credStoreFlag} from '../../common/cred-store-flag.js'
import {CredentialStoreCommand} from '../../common/credential-store-cli.js'

export class AuthUse extends CredentialStoreCommand {
  static args = {
    alias: Args.string({description: 'Alias to make the default', required: true}),
  }
static description =
    'Set the default alias in the bundled credential store.\n\n' +
    'Commands in bundled-store mode use this alias when --auth is omitted.'
static examples = [{command: '<%= config.bin %> <%= command.id %> dev206299', description: 'Make dev206299 the default'}]
static flags = {...credStoreFlag}

  async run(): Promise<void> {
    const {args} = await this.parse(AuthUse)

    if (!(await setDefaultAlias(args.alias))) {
      this.error(`No such alias "${args.alias}".`, {suggestions: ['Run "nex auth list" to see stored aliases.']})
    }

    this.log(`Default alias is now "${args.alias}"`)
  }
}
