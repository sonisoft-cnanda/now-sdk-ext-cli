import {Flags} from '@oclif/core'
import {type AliasInfo} from '@sonisoft/sn-credstore'

import {type CommandGuide} from '../../common/command-guide.js'
import {credStoreFlag} from '../../common/cred-store-flag.js'
import {CredentialStoreCommand} from '../../common/credential-store-cli.js'
import {captureStoreCommand} from './backend.js'

interface ImportReport {
  dryRun: boolean
  found: AliasInfo[]
  from: string
  imported?: number
  skipped?: string[]
}

/** One alias of the store's import report: `  * dev   oauth  https://dev.example.com  [expires 2027-01-01T00:00:00.000Z]`. */
const FOUND = /^ {2}([ *]) (.*?) +(basic|oauth) +(\S+) {2}\[(?:username (.*)|expires (\S+)( \(EXPIRED.*\))?)]$/

/**
 * The --json document, from the text the store's CLI prints: it has no other form of this report. The text
 * lists each alias found with its type, instance and user name or expiry, never a secret, and then what was
 * written. Returns undefined when the text is not in that form, so a changed report is an error and not a
 * document with aliases missing.
 */
function readImportReport(report: string, from: string): ImportReport | undefined {
  const lines = report.split('\n')
  const count = Number(/^Found (\d+) credential\(s\):$/.exec(lines[0] ?? '')?.[1] ?? Number.NaN)
  if (Number.isNaN(count)) return undefined
  const found: AliasInfo[] = []
  for (const line of lines.slice(1, 1 + count)) {
    const match = FOUND.exec(line)
    if (!match) return undefined
    const [, mark, alias, type, instanceUrl, username, expires, expired] = match
    found.push({alias, instanceUrl, isDefault: mark === '*', type: type as AliasInfo['type'],
      ...(type === 'basic' ? {username} : {expired: expired !== undefined, expiresAt: Date.parse(expires) / 1000})})
  }

  if (found.length !== count) return undefined
  if (lines.includes('Dry run — nothing was written.')) return {dryRun: true, found, from}
  const imported = lines.map(line => /^Imported (\d+) credential\(s\) into /.exec(line)).find(Boolean)
  if (!imported) return undefined
  const skipped = lines.map(line => /^Skipping (\d+) alias\(es\) already present: (.*)$/.exec(line)).find(Boolean)
  const names = skipped ? skipped[2].split(', ') : []
  if (skipped && names.length !== Number(skipped[1])) return undefined
  return {dryRun: false, found, from, imported: Number(imported[1]), skipped: names}
}

export default class AuthImport extends CredentialStoreCommand {
  static description = 'Reads the aliases the ServiceNow SDK holds and copies them into the bundled store; the source is left as it is.\n\n' +
    '--from now-sdk reads the encrypted store of SDK 4.14 and newer (~/.now-sdk/credentials.enc by default); ' +
    '--from keyring reads the OS keyring entry of SDK 4.13 and older. A keyring import is refused once a 4.14 or ' +
    'newer store exists, because the keyring copy is no longer updated: --allow-stale imports it anyway. Either ' +
    'source may prompt for a wallet password.\n\n' +
    'The aliases found are listed with their type and instance, never their secrets. Aliases already in the ' +
    'bundled store are skipped unless --overwrite. --dry-run lists what was found and writes nothing. No ' +
    'instance is contacted.\n\n' +
    '--json returns the aliases found, as nex auth list shows an alias, and for a real import how many were ' +
    'written and which were skipped; it never holds a password or a token. The notice that the source is being ' +
    'read is written to stderr.'
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> --from now-sdk --dry-run', description: 'Preview an import from the encrypted SDK store'},
    {command: '<%= config.bin %> <%= command.id %> --from keyring', description: 'Import aliases from a legacy keyring'},
    {command: '<%= config.bin %> <%= command.id %> --from now-sdk --dry-run --json', description: 'List the aliases the SDK store holds as JSON, writing nothing'},
  ]
  static flags = {
    ...credStoreFlag,
    'allow-stale': Flags.boolean({description: 'With --from keyring: import the keyring copy even though a newer SDK store exists. Default: refuse.'}),
    'dry-run': Flags.boolean({description: 'List the credentials found without writing any.'}),
    from: Flags.option({
      description: 'Source store: now-sdk for SDK 4.14 and newer, keyring for SDK 4.13 and older.',
      options: ['now-sdk', 'keyring'] as const,
      required: true,
    })(),
    overwrite: Flags.boolean({description: 'Replace aliases that already exist in the bundled store. Default: skip them.'}),
  }
  static guide: CommandGuide = {
    effect: 'local',
    keywords: ['now-sdk', 'migrate credentials', 'keyring', 'sdk auth', 'copy aliases'],
    output: '{from, dryRun, found[{alias, isDefault, type, instanceUrl, username?, expiresAt?, expired?}], imported?, skipped?[]}; imported and skipped are absent with --dry-run',
    seeAlso: ['auth list', 'auth add', 'auth doctor'],
    useFor: [
      'reusing the instances already signed in with the ServiceNow SDK',
      'moving to the bundled store without signing in again',
      'previewing which SDK aliases exist: --dry-run',
    ],
    useInstead: [
      {command: 'auth add', for: 'an instance the SDK holds no credential for'},
      {command: 'auth list', for: 'what the bundled store already holds'},
    ],
  }
  static summary = 'Copy credentials from the ServiceNow SDK store or OS keyring into the bundled store.'

  async run(): Promise<ImportReport | undefined> {
    const {flags} = await this.parse(AuthImport)
    const options = ['import', '--from', flags.from]
    if (flags['dry-run']) options.push('--dry-run')
    if (flags['allow-stale']) options.push('--allow-stale')
    if (flags.overwrite) options.push('--overwrite')
    if (!this.jsonEnabled()) {
      await this.runCredentialCommand('runCredstoreCli', options)
      return
    }

    const report = readImportReport(await captureStoreCommand(() => this.runCredentialCommand('runCredstoreCli', options)), flags.from)
    if (!report) {
      this.error(`The import ${flags['dry-run'] ? 'preview ran and wrote nothing' : 'ran'}, but its report was not in the form nex reads, so there is no JSON document for it.`,
        {suggestions: [`Run it without --json to read the report as text.${flags['dry-run'] ? '' : ' "nex auth list --json" shows what the store holds now.'}`]})
    }

    return report
  }
}
