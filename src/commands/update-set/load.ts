import {Args, Errors, Flags} from '@oclif/core'
import {inspectUpdateSetXml, type LoadUpdateSetResult, RetrievedUpdateSetManager, UpdateSetXmlError, type UpdateSetXmlInspection} from '@sonisoft/now-sdk-ext-core'
import {readFile} from 'node:fs/promises'

import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {PromotionCommand, setLine} from '../../common/promotion-command.js'
import {clean} from '../../common/record-command.js'

export default class UpdateSetLoad extends PromotionCommand<typeof UpdateSetLoad> {
  static args = {
    file: Args.string({description: 'XML file from nex update-set export, or from Export to XML.', required: true}),
  }
  static description = `Load an update set from its XML file, as "Import Update Set from XML" does (--auth is the target).

The file is checked first, and every update is read back. A set that is there already is not loaded again.
Nothing in it is applied yet: in order, load, preview, decide each problem, commit. --dry-run only shows what the file holds and
needs no instance.`
  static examples = [
    '<%= config.bin %> <%= command.id %> ./update-set.xml --dry-run',
    '<%= config.bin %> <%= command.id %> ./update-set.xml --auth test',
  ]
  static flags = {
    'dry-run': Flags.boolean({description: 'Only check the file and show what it holds.'}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['import update set', 'upload xml', 'promote', 'deploy'],
    output: '{set, alreadyLoaded, membersVerified, inspection{name, members[], summary[]}}; with --dry-run the inspection alone',
    seeAlso: ['update-set export', 'update-set preview', 'update-set commit'],
    useFor: [
      'moving an update set to another instance as a file',
      'seeing what an update set XML file holds, without an instance (--dry-run)',
    ],
    useInstead: [
      {command: 'update-set retrieve', for: 'a set on an instance that this one has as a source; no file is needed'},
      {command: 'xml import', for: 'records exported as XML; it applies them at once, with no preview'},
    ],
  }
  static summary = 'Load an update set from its XML file into this instance; nothing is applied.'

  protected needsInstance(): boolean {
    return !this.flags['dry-run']
  }

  public async run(): Promise<LoadUpdateSetResult | UpdateSetXmlInspection> {
    const xml = await readFile(this.args.file, 'utf8').catch((error: NodeJS.ErrnoException) => {
      throw usageError(`Could not read ${this.args.file} (${error.code ?? 'error'}). Nothing was sent.`)
    })
    if (this.flags['dry-run']) {
      try {
        const inspection = inspectUpdateSetXml(xml)
        this.describe(inspection)
        return inspection
      } catch (error) {
        if (error instanceof UpdateSetXmlError) throw new Errors.CLIError(error.message, {code: error.batch ? 'batch_not_supported' : 'invalid_xml', exit: 1})
        throw error
      }
    }

    const result = await new RetrievedUpdateSetManager(this.instance).loadFromXml(xml)
    this.describe(result.inspection)
    this.print(`${result.alreadyLoaded ? 'It was there already; nothing was sent' : 'Loaded; every update read back'}: ${setLine(result.set)}`)
    if (!result.membersVerified) this.note('WARNING: the set on the instance does not hold the same updates as the file.')
    if (result.recoveredAfterError) this.note('The upload reported an error, but the set and all its updates are there.')
    if (result.set.state !== 'committed') this.print(`Next: nex update-set preview ${result.set.sysId}${this.connection()}`)
    return result
  }

  private describe(inspection: UpdateSetXmlInspection): void {
    this.print(`${clean(inspection.name)}: ${inspection.members.length} update(s)`, ...inspection.summary.map(entry => `  ${entry.count} ${clean(entry.table || 'other')}${entry.action === 'DELETE' ? ' (delete)' : ''}`))
  }
}
