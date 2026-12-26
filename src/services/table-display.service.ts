import {  type TableFacetId, type TableProfileNext, type TableProfileResult, TableProfileText, type TableProfileWording } from '@sonisoft/now-sdk-ext-core'

/** How `nex table` renders a profile. */
export interface TableDisplayOptions {
  bin?: string
  /** The index only. */
  brief?: boolean
  /** The budget for the whole text, in bytes. Ignored with `show`: the caller asked for those parts. */
  maxBytes?: number
  /** Only these parts, in full: conditions uncut, every column and field. */
  show?: TableFacetId[]
}

/** A suggested next command. */
export type NextCommand = TableProfileNext

/** The text budget of `nex table`; see core's TABLE_PROFILE_TEXT_BYTES for where the number comes from. */


/** How the text names the way to ask for more, as nex commands. */
export function nexWording(bin = 'nex'): TableProfileWording {
  return {
    acl: () => `${bin} acl show <sys_id>`,
    choiceList: table => `${bin} metadata choice get --table ${table} --column <column>`,
    includeGlobal: table => `${bin} table ${table} --include-global`,
    partsHelp: `part names are in ${bin} table --help`,
    scripts: (table, category) => `${bin} behavior ${table} --category ${category} --details scripts`,
    show: (table, parts) => `${bin} table ${table} --show ${parts}`,
    table: name => `${bin} table ${name}`,
    view: (table, view) => `${bin} table ${table} --view ${view}`,
  }
}

/**
 * Text for `nex table`. The rendering is core's TableProfileText, which the MCP server uses too; this supplies
 * the commands the text names.
 */
export class TableDisplayService {
  private readonly text = new TableProfileText()

  /** The commands for what the output did not show. Also returned in the --json document as `next`. */
  next(profile: TableProfileResult, options: TableDisplayOptions = {}): NextCommand[] {
    return this.text.next(profile, this.options(options))
  }

  render(profile: TableProfileResult, options: TableDisplayOptions = {}): string[] {
    return this.text.render(profile, this.options(options))
  }

  private options(options: TableDisplayOptions): {brief?: boolean; maxBytes?: number; show?: TableFacetId[]; wording: TableProfileWording} {
    const {bin, ...rest} = options
    return {...rest, wording: nexWording(bin)}
  }
}

export {TABLE_PROFILE_TEXT_BYTES as DEFAULT_MAX_BYTES} from '@sonisoft/now-sdk-ext-core'