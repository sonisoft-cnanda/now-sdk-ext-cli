import { type TableFacetId, type TableProfileNext, type TableProfileResult, TableProfileText, type TableProfileWording, type TableSearchResult } from '@sonisoft/now-sdk-ext-core'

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

  /**
   * The tables a search found, one line each: the name to use, its label, and the table it extends. The name
   * comes first because it is what every other command takes.
   */
  renderSearch(found: TableSearchResult, bin = 'nex'): string[] {
    if (found.tables.length === 0) {
      return [`No table has "${found.term}" in its name or label.`, 'Try part of the word, or the singular: labels are matched as written, in any case.']
    }

    const shown = found.tables.length
    const count = found.truncated ? `more than ${found.total}` : String(found.total)
    const width = (pick: (table: TableSearchResult['tables'][number]) => string, cap: number): number => Math.min(Math.max(...found.tables.map(table => pick(table).length)), cap)
    const names = width(table => table.name, 40)
    const labels = width(table => table.label, 40)
    return [
      `Tables with "${found.term}" in the name or label: ${count}${shown < found.total || found.truncated ? `, the ${shown} nearest shown` : ''}`,
      ...found.tables.map(table => `  ${table.name.padEnd(names)}  ${table.label.padEnd(labels)}  ${table.extends ? `extends ${table.extends.name}` : 'extends nothing'}`.trimEnd()),
      '',
      ...this.searchNext(found, bin).map(next => `${next.what}: ${next.command}`),
    ]
  }

  /** What to run after a search. Also returned in the --json document as `next`. */
  searchNext(found: TableSearchResult, bin = 'nex'): NextCommand[] {
    if (found.tables.length === 0) return []
    return [
      {command: `${bin} table ${found.tables[0].name}`, what: found.tables.length === 1 ? 'Everything configured on it' : 'Everything configured on one of them'},
      {command: `${bin} schema ${found.tables[0].name}`, what: 'Only its columns'},
    ]
  }

  private options(options: TableDisplayOptions): {brief?: boolean; maxBytes?: number; show?: TableFacetId[]; wording: TableProfileWording} {
    const {bin, ...rest} = options
    return {...rest, wording: nexWording(bin)}
  }
}

export {TABLE_PROFILE_TEXT_BYTES as DEFAULT_MAX_BYTES} from '@sonisoft/now-sdk-ext-core'