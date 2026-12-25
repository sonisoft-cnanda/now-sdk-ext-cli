import {Flags} from '@oclif/core'
import {type CatalogItemVisibility, type CriteriaMatch, type KnowledgeVisibility, VisibilityCheck} from '@sonisoft/now-sdk-ext-core'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {clean} from '../../common/record-command.js'

const list = (title: string, criteria: CriteriaMatch[]): string[] =>
  criteria.length === 0 ? [] : [`${title}:`, ...criteria.map(entry => `  ${entry.matches === null ? 'FAILED ' : entry.matches ? 'met    ' : 'not met'}  ${clean(entry.name)} (${entry.sysId})`)]

export default class AccessSees extends AccessCommand<typeof AccessSees> {
  static args = {user: userArg}
  static description = `Say whether a user sees a catalog item, an article or a knowledge base, and which user criteria decide.

The instance's own checks give the answer. Changes nothing.`
  static examples = [
    '<%= config.bin %> <%= command.id %> abel.tuter --item "Standard Laptop" --auth dev',
    '<%= config.bin %> <%= command.id %> abel.tuter --article KB0010004 --auth dev',
  ]
  static flags = {
    article: Flags.string({description: 'Number or sys_id of a knowledge article.', exactlyOne: ['article', 'item', 'knowledge-base']}),
    item: Flags.string({description: 'Name or sys_id of a catalog item.'}),
    'knowledge-base': Flags.string({description: 'Title or sys_id of a knowledge base.'}),
  }

  public async run(): Promise<CatalogItemVisibility | KnowledgeVisibility> {
    const check = new VisibilityCheck(this.instance); const {article, item, 'knowledge-base': knowledgeBase} = this.flags; const {user} = this.args
    if (item !== undefined) {
      const result = await check.catalogItem(item, user)
      this.print(`${clean(result.user.userName)} ${result.visible ? 'sees' : 'does NOT see'} ${clean(result.item.name)}`, ...list('Available for', result.availableFor), ...list('Not available for', result.notAvailableFor), ...result.notes.map(note => `Note: ${clean(note)}`))
      return result
    }

    const result = await check.knowledge(article === undefined ? {knowledgeBase: knowledgeBase!} : {article}, user); const base = result.baseCriteria
    this.print(
      `${clean(result.user.userName)} ${result.access === 'none' ? 'has NO access to' : `may ${result.access === 'contribute' ? 'read and contribute to' : 'read'}`} ${result.article ? `${clean(result.article.number)} ${clean(result.article.title)} in ` : ''}${clean(result.knowledgeBase.title)}`,
      ...(result.byRole ? ['As owner, manager or administrator; criteria do not matter.'] : []), ...list('Can read', base.canRead), ...list('Cannot read', base.cannotRead), ...list('Can contribute', base.canContribute), ...list('Cannot contribute', base.cannotContribute),
      ...(result.articleCriteria ? [...list('Article: can read', result.articleCriteria.canRead), ...list('Article: cannot read', result.articleCriteria.cannotRead)] : []), ...result.notes.map(note => `Note: ${clean(note)}`),
    )
    return result
  }
}
