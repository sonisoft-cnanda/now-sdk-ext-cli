import {Args, Flags} from '@oclif/core'
import {type CatalogItemVisibility, VisibilityCheck} from '@sonisoft/now-sdk-ext-core'

import {AccessCommand} from '../../common/access-command.js'
import {itemLines} from '../../services/access-display.service.js'

export default class AccessItemCriteria extends AccessCommand<typeof AccessItemCriteria> {
  static args = {item: Args.string({description: 'Catalog item name or sys_id.', required: true})}
  static description = 'Show both criteria lists for an item and evaluate them for a named user.'
  static examples = ['<%= config.bin %> <%= command.id %> "Standard Laptop" --user abel.tuter --auth dev']
  static flags = {user: Flags.string({description: 'User name or sys_id for the criteria evaluation.', required: true})}

  public async run(): Promise<CatalogItemVisibility> {
    const result = await new VisibilityCheck(this.instance).catalogItem(this.args.item, this.flags.user)
    this.print(...itemLines(result))
    return result
  }
}
