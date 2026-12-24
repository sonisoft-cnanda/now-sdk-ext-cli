import {Errors, Flags} from '@oclif/core'
import {compareCustomizations, type Customization, type CustomizationComparison, CustomizationInventory, type CustomizationInventoryReport} from '@sonisoft/now-sdk-ext-core'
import {readFile} from 'node:fs/promises'

import {PromotionCommand} from '../../common/promotion-command.js'
import {clean, sinceFlag} from '../../common/record-command.js'

export default class UpgradeCustomizations extends PromotionCommand<typeof UpgradeCustomizations> {
  static description = `List every customized file of an instance. Read-only.

A file is customized when its version in use came from an update set. "modified" means that an upgrade or
application had installed it; "created" that it was made on this instance. With --baseline, shows what changed
since an earlier run that was saved with --json and the same filters.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --kind modified --auth dev',
    '<%= config.bin %> <%= command.id %> --application x_acme_app --json --auth dev > before.json',
    '<%= config.bin %> <%= command.id %> --application x_acme_app --baseline before.json --auth dev',
  ]
  static flags = {
    application: Flags.string({description: 'Only this application: global, a scope name or a sys_id.'}),
    baseline: Flags.string({description: 'File with an earlier --json output to compare with.'}),
    kind: Flags.option({description: 'Only files of this kind.', options: ['modified', 'created'] as const})(),
    'max-read': Flags.integer({default: 5000, description: 'Read at most this many files.', max: 20_000, min: 1}),
    since: sinceFlag,
  }

  public async run(): Promise<CustomizationComparison | CustomizationInventoryReport> {
    const {application, baseline, kind, 'max-read': maxRead, since} = this.flags
    const before = baseline ? await readBaseline(baseline) : undefined
    const report = await new CustomizationInventory(this.instance).list({application, kind, maxRead, since})
    if (before) {
      const changes = compareCustomizations(before, report)
      for (const [what, files] of [['New', changes.added], ['Changed again', changes.changed], ['No longer customized', changes.removed]] as const) this.print(`${what}: ${files.length}`, ...files.map(file => `  ${line(file)}`))
      if (!changes.reliable) this.print('NOT RELIABLE: one of the reports did not read every file, so a difference may only mean that.')
      return changes
    }

    this.print(...report.customizations.map(file => line(file)), `${report.customizations.length} file(s)${report.complete ? '' : ' (INCOMPLETE)'}.`, ...report.notes)
    return report
  }
}

const line = (file: Customization): string =>
  `${file.kind}${file.deleted ? ', deleted' : ''}  ${clean(file.type)} "${clean(file.name)}"  ${clean(file.application.name)}  ${clean(file.changedOn)} by ${clean(file.changedBy)}  in ${clean(file.updateSet.name)}${file.openFindings.length > 0 ? `  skipped by an upgrade: ${file.openFindings.join(', ')}` : ''}`

async function readBaseline(path: string): Promise<CustomizationInventoryReport> {
  try {
    const report = JSON.parse(await readFile(path, 'utf8')) as CustomizationInventoryReport
    if (Array.isArray(report.customizations) && typeof report.complete === 'boolean') return report
  } catch {/* reported below */}

  throw new Errors.CLIError(`${path} is not the --json output of an earlier run. Nothing was sent.`, {exit: 2})
}
