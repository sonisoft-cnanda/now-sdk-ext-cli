import {Args, Flags} from '@oclif/core'
import {type CatalogItemVisibility, VisibilityCheck} from '@sonisoft/now-sdk-ext-core'

import type {CommandGuide} from '../../common/command-guide.js'

import {AccessCommand} from '../../common/access-command.js'
import {itemLines} from '../../services/access-display.service.js'

export default class AccessItemCriteria extends AccessCommand<typeof AccessItemCriteria> {
  static args = {item: Args.string({description: 'Catalog item name or sys_id.', required: true})}
  static description = `Runs the platform visibility check as an admin and requires execute permission. Changes nothing. Matching Not Available For overrides Available For; other restrictions may also apply.`
  static examples = [
    '<%= config.bin %> <%= command.id %> "Standard Laptop" --user abel.tuter',
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --user beth.anglin --json',
  ]
  static flags = {user: Flags.string({description: 'User name or sys_id for the criteria evaluation.', required: true})}
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['service catalog', 'available for', 'not available for', 'visibility', 'eligibility'],
    output: '{user, item, visible, availableFor[], notAvailableFor[], notes[]}',
    seeAlso: ['access roles', 'access check'],
    useFor: ['finding why a catalog item is hidden', 'checking which inclusion and exclusion criteria match a user'],
    useInstead: [
      {command: 'access sees', for: 'checking a knowledge article or knowledge base instead'},
    ],
  }
  static summary = 'Check catalog item visibility and both user criteria lists for one user.'

  public async run(): Promise<CatalogItemVisibility> {
    const result = await new VisibilityCheck(this.instance).catalogItem(this.args.item, this.flags.user)
    this.print(...itemLines(result))
    return result
  }
}
