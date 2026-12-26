import {Flags} from '@oclif/core'
import {type CatalogItemVisibility, type KnowledgeVisibility, VisibilityCheck} from '@sonisoft/now-sdk-ext-core'

import type {CommandGuide} from '../../common/command-guide.js'

import {AccessCommand, userArg} from '../../common/access-command.js'
import {usageError} from '../../common/exit-codes.js'
import {clean} from '../../common/record-command.js'
import {itemLines, list} from '../../services/access-display.service.js'

export default class AccessSees extends AccessCommand<typeof AccessSees> {
  static aliases = ['access:criteria']
  static args = {user: userArg}
  static description = `Choose exactly one of --item, --article or --knowledge-base. Runs platform diagnostics as an admin and requires execute permission. Changes nothing. Knowledge results distinguish reading from contributing.`
  static examples = [
    '<%= config.bin %> <%= command.id %> abel.tuter --item "Standard Laptop"',
    '<%= config.bin %> <%= command.id %> abel.tuter --article KB0010004',
    '<%= config.bin %> <%= command.id %> abel.tuter --knowledge-base "IT Knowledge"',
  ]
  static flags = {
    article: Flags.string({description: 'Number or sys_id of a knowledge article.', exactlyOne: ['article', 'item', 'knowledge-base']}),
    item: Flags.string({description: 'Name or sys_id of a catalog item.'}),
    'knowledge-base': Flags.string({aliases: ['kb'], description: 'Title or sys_id of a knowledge base.'}),
  }
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['user criteria', 'catalog visibility', 'knowledge access', 'KB', 'contribute'],
    output: '{user, item, visible, availableFor[], notAvailableFor[], notes[]} or {user, knowledgeBase, article, access, byRole, baseCriteria, articleCriteria, notes[]}',
    seeAlso: ['access item-criteria', 'access roles'],
    useFor: ['why a catalog item or article is missing', 'checking who can read or contribute to a knowledge base'],
    useInstead: [
      {command: 'access check', for: 'checking table or field ACLs for a specific user'},
    ],
  }
  static summary = 'Check whether a user can see a catalog item, article or knowledge base.'

  public async run(): Promise<CatalogItemVisibility | KnowledgeVisibility> {
    const {article, item, 'knowledge-base': knowledgeBase} = this.flags
    if ([article, item, knowledgeBase].filter(value => value !== undefined).length !== 1) {
      throw usageError('Specify exactly one of --article, --item or --knowledge-base.')
    }

    const check = new VisibilityCheck(this.instance); const {user} = this.args
    if (item !== undefined) {
      const result = await check.catalogItem(item, user)
      this.print(...itemLines(result))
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
