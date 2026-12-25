import {Flags} from '@oclif/core'
import {FormLayoutWriter, type FormLayoutWriteResult, type MetadataWriteOptions} from '@sonisoft/now-sdk-ext-core'
import {readFileSync} from 'node:fs'

import {type CommandGuide} from '../../../common/command-guide.js'
import {identifier, MetadataBaseCommand, type MetadataFlags, scopeFlags, scopeOptions} from '../../../common/metadata-command.js'
import {ID, inputAsUsage, MetadataDisplayService, MetadataInputError} from '../../../services/metadata-display.service.js'

/** The whole layout, in order: comma-separated, or a JSON array of strings in a file. */
export async function layoutElements(flags: MetadataFlags): Promise<string[]> {
  return elementsOf(flags)
}

// Not async: checkInput() reads the file too, before a credential is looked for.
function elementsOf(flags: MetadataFlags): string[] {
  let elements: unknown
  if (flags['elements-file'] === undefined) {
    elements = typeof flags.elements === 'string' ? flags.elements.split(',').map(item => item.trim()) : undefined
  } else {
    try {
      elements = JSON.parse(readFileSync(flags['elements-file'] as string, 'utf8'))
    } catch {
      throw new MetadataInputError('The elements file must be a readable JSON array of strings.')
    }
  }

  if (!Array.isArray(elements) || elements.length === 0 || !elements.every(item => typeof item === 'string' && /^\.?[a-z\d_]+(\.[a-z\d_]+)*$/i.test(item))) {
    throw new MetadataInputError('Supply the whole layout as field names, .begin_split, .split, .end_split or .formatter.<sys_id>.')
  }

  return elements as string[]
}

export default class MetadataLayoutSet extends MetadataBaseCommand<typeof MetadataLayoutSet> {
  static description = `Replaces the whole layout of one form section through the Form Layout page: the elements given become the section,
in that order, and a field left out is taken off the form. It then checks the saved order and the capture. Read the
current layout first with nex metadata layout get, edit it, and pass all of it back.

Elements are field names (dot-walked as field.field), .begin_split, .split, .end_split and .formatter.<sys_id>,
given as --elements (comma-separated) or --elements-file (a JSON array of strings); one of the two is required. A
field or formatter may appear once, and must be one the Form Layout page offers for the section. A section that
holds an annotation, chart or embedded list is refused: change it in the Form Layout UI.

--section is the sys_id of a form section (sys_ui_section), not a table name. Pass exactly one of --scope (a scope
name, or global) and --scope-id: the section's application. --update-set must be an In progress set of that
application and your current set for it (nex update-set use). The platform captures a section as one Form Layout
file, sys_ui_section_<section sys_id>. For a section of an installed Store application, pass
--acknowledge-upgrade-skip: upgrades of that application then skip the file. "previousElements" in the result puts
the layout back. A refusal names its reason and what to do next (error.metadata with --json).`
  static examples = [
    '<%= config.bin %> <%= command.id %> --section 0123456789abcdef0123456789abcdef --elements "name,.begin_split,type,.split,url,.end_split" --scope x_example_app --update-set 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --section 0123456789abcdef0123456789abcdef --elements-file ./layout.json --scope-id 0123456789abcdef0123456789abcdef --update-set 0123456789abcdef0123456789abcdef --acknowledge-upgrade-skip',
  ]
  static flags = {
    ...scopeFlags,
    elements: Flags.string({description: 'The whole new layout in order, comma-separated: field names, .begin_split, .split, .end_split, .formatter.<sys_id>.', exclusive: ['elements-file']}),
    'elements-file': Flags.string({description: 'Read the layout from a JSON array of strings.', exclusive: ['elements']}),
    section: Flags.string({description: 'sys_id of the form section (a sys_ui_section record), not a table name.', required: true}),
    'update-set': Flags.string({description: 'In progress update set of the section\'s application. It must be the working set (nex update-set use).', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['form layout', 'form fields', 'add field to form', 'reorder form', 'form section', 'sys_ui_section', 'two columns'],
    output: '{section, table, view, scope{scope, sysId}, elements[], previousElements[], capture{action, updateSetSysId, updateSetName, updateSetScope, recordScope, updateName, ...}}',
    seeAlso: ['metadata layout get', 'metadata list-layout set', 'metadata column add', 'update-set use'],
    useFor: [
      'putting a field on a form, or taking one off',
      'reordering the fields of a form section',
      'arranging the fields of a section in two columns with splits',
    ],
    useInstead: [
      {command: 'metadata layout get', for: 'reading the section first; this replaces the whole layout'},
      {command: 'metadata list-layout set', for: 'the columns of a list; this changes a form section'},
      {command: 'metadata column add', for: 'creating the column; the platform then puts it on the Default view form itself'},
      {command: 'update-set use', for: 'making the update set your current one, which this requires'},
    ],
  }
  static summary = 'Replace the fields of one form section, in order, and verify its update set capture.'
protected metadataAction = 'layout set'
  protected metadataTable = 'sys_ui_section'
/** What checkInput() read. Kept: a file that is a pipe has nothing left for a second read. */
  private checked?: {elements: string[]; options: Pick<MetadataWriteOptions, 'scope' | 'storeCustomization' | 'updateSet'>; section: string}

  protected checkInput(): void {
    inputAsUsage(this, () => { this.checked = this.input() })
  }

  public async run(): Promise<FormLayoutWriteResult> {
    const {elements, options, section} = this.checked ?? this.input()
    const result = await new FormLayoutWriter(this.instance).setFormLayout(section, {...options, elements, updateSet: options.updateSet!})
    const display = new MetadataDisplayService()
    const safe = display.layoutResult(result)
    if (!this.jsonEnabled()) for (const line of display.layoutSuccess(safe)) this.log(line)
    return safe
  }

  /** The command line, checked: the section, the elements (one of --elements and --elements-file) and the application. */
  private input() {
    const flags = this.flags as MetadataFlags
    const section = identifier(flags, 'section', ID, true)!
    const elements = elementsOf(flags)
    return {elements, options: scopeOptions(flags), section}
  }
}
