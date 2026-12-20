import type {EffectiveColumn, TableAcl, TableBehaviorSummary, TableFacet, TableFacetId, TableFormResult, TableProfileResult} from '@sonisoft/now-sdk-ext-core'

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
export interface NextCommand {
  command: string
  what: string
}

export const DEFAULT_MAX_BYTES = 24_000
/**
 * When the lists do not fit the budget, whole parts fall back to their count line, in this order. The form goes
 * first and the columns last: a rule that rejects a save matters more to most tasks than where a field sits.
 */
const DROP_ORDER: TableFacetId[] = ['form', 'ui_actions', 'client_scripts', 'ui_policies', 'state_models', 'workflows', 'flows', 'acls', 'data_policies', 'business_rules', 'columns']
const CONDITION_WIDTH = 100
const INLINE_CHOICES_WIDTH = 110

const bytes = (lines: string[]): number => Buffer.byteLength(lines.join('\n'), 'utf8') + 1
const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`
const cut = (value: string, width: number | undefined): string => {
  const flat = value.replaceAll(/\s+/g, ' ').trim()
  return width === undefined || flat.length <= width ? flat : `${flat.slice(0, width - 1)}…`
}

const pad = (value: string, width: number): string => (value.length >= width ? `${value} ` : value.padEnd(width))

/**
 * Text for `nex table`: a discovery brief of one table.
 *
 * The order is fixed so that a harness which cuts long output loses the least: the index of everything that
 * exists comes first, the commands for more come last, and the lists are in between.
 */
export class TableDisplayService {
  /** The commands that return more than the brief does. Every one is a real command with the table filled in. */
  next(profile: TableProfileResult, options: TableDisplayOptions = {}): NextCommand[] {
    const bin = options.bin ?? 'nex'
    const table = profile.table.name
    const has = (id: TableFacetId): boolean => (profile.facets.find(facet => facet.id === id)?.total ?? 0) > 0
    const next: NextCommand[] = []
    const scripted = (['business_rules', 'client_scripts', 'ui_actions'] as const).filter(id => has(id))
    if (scripted.length > 0) next.push({command: `${bin} behavior ${table} --category ${scripted[0]} --details scripts`, what: 'script bodies; other categories the same way'})
    if (profile.columns?.some(column => column.choices && !column.choices.values)) {
      next.push({command: `${bin} metadata choice get --table ${table} --column <column>`, what: 'a long choice list in full'})
    }

    if (has('acls')) next.push({command: `${bin} acl show <sys_id>`, what: 'one access control with its condition and script'})
    const other = profile.form?.otherViews ?? []
    // Only a view the command can be asked for by name: core accepts letters, digits and underscores.
    const askable = other.filter(view => /^\w+$/.test(view.name))
    if (askable.length > 0) next.push({command: `${bin} table ${table} --view ${askable[0].name}`, what: `the form in another view (${askable.map(view => view.name).join(', ')})`})
    for (const parent of profile.table.ancestors.slice(0, 1)) next.push({command: `${bin} table ${parent.name}`, what: `the parent table, ${parent.label || parent.name}, on its own`})
    next.push({command: `${bin} table ${table} --show <part,...>`, what: 'parts in full, with uncut conditions; part names are in nex table --help'})
    return next
  }

  render(profile: TableProfileResult, options: TableDisplayOptions = {}): string[] {
    const full = Boolean(options.show && options.show.length > 0)
    const head = [...this.identity(profile), '', ...this.index(profile)]
    if (options.brief) return [...head, '', ...this.more(profile, options)]

    const wanted = full ? options.show! : profile.facets.map(facet => facet.id)
    const blocks = new Map<TableFacetId, string[]>()
    for (const id of wanted) {
      const facet = profile.facets.find(candidate => candidate.id === id)
      if (!facet || facet.status === 'unavailable' || !facet.total) continue
      const block = this.block(profile, facet, full)
      if (block.length > 0) blocks.set(id, block)
    }

    const tail = this.more(profile, options)
    const dropped: TableFacet[] = []
    if (!full) {
      const budget = options.maxBytes ?? DEFAULT_MAX_BYTES
      const size = (): number => bytes([...head, ...[...blocks.values()].flatMap(block => ['', ...block]), '', ...this.dropped(profile, dropped, options), '', ...tail])
      for (const id of DROP_ORDER) {
        if (size() <= budget) break
        if (!blocks.has(id)) continue
        blocks.delete(id)
        dropped.push(profile.facets.find(facet => facet.id === id)!)
      }
    }

    const lines = [...head]
    // In the order of the index, whatever order the parts were asked for in.
    for (const facet of profile.facets) {
      const block = blocks.get(facet.id)
      if (block) lines.push('', ...block)
    }

    const notListed = this.dropped(profile, dropped, options)
    if (notListed.length > 0) lines.push('', ...notListed)
    lines.push('', ...tail)
    return lines
  }

  private acls(acls: TableAcl[], full: boolean): string[] {
    const name = Math.min(Math.max(...acls.map(acl => acl.name.length), 4) + 2, 44)
    return acls.map(acl => {
      const notes = [
        acl.roles.length > 0 ? acl.roles.join(', ') : 'no role required',
        acl.hasCondition ? 'has a condition' : '',
        acl.hasScript ? 'has a script' : '',
        acl.decisionType && acl.decisionType !== 'allow' ? `decision: ${acl.decisionType}` : '',
        acl.active ? '' : 'inactive',
        acl.shadowed ? `not consulted: ${acl.shadowedBy} takes its place` : '',
        full ? acl.sysId : '',
      ].filter(Boolean)
      return `  ${pad(acl.name, name)}${pad(acl.operation, 10)}${notes.join(' · ')}`
    })
  }

  private behavior(items: TableBehaviorSummary[], table: string, full: boolean): string[] {
    const width = full ? undefined : CONDITION_WIDTH
    const name = Math.min(Math.max(...items.map(item => item.name.length), 4) + 2, 62)
    return items.flatMap(item => {
      const s = item.summary as Record<string, Array<Record<string, string>> | boolean | number | string | string[] | undefined>
      // Said first, so that an inherited rule is not mistaken for one of the table's own.
      const where = item.table === table ? '' : item.table === 'global' ? 'global' : `from ${item.table}`
      const text = (key: string): string => (typeof s[key] === 'string' ? cut(s[key] as string, width) : '')
      const list = (key: string): string => (Array.isArray(s[key]) ? (s[key] as string[]).join(', ') : '')
      // A policy's effect on each field, in the words of the form: mandatory, read-only, hidden.
      const effects = (): string => (Array.isArray(s.fields) ? (s.fields as Array<Record<string, string>>).map(field => {
        const parts = [field.mandatory === 'true' ? 'mandatory' : field.mandatory === 'false' ? 'not mandatory' : '',
          field.readOnly === 'true' ? 'read-only' : field.readOnly === 'false' ? 'editable' : '',
          field.visible === 'true' ? 'visible' : field.visible === 'false' ? 'hidden' : ''].filter(Boolean)
        return `${field.field}${parts.length > 0 ? ` ${parts.join(' and ')}` : ''}`
      }).join('; ') : '')
      let lead = ''
      let notes: string[] = []
      switch (item.category) {
        case 'business_rules': {
          lead = pad([text('when'), list('operations')].filter(Boolean).join(' '), 30)
          notes = [text('condition'), text('scriptCondition') ? `if ${text('scriptCondition')}` : '', s.aborts ? 'aborts the operation' : '']
          break
        }

        case 'client_scripts': {
          lead = pad([text('type'), text('field')].filter(Boolean).join(' '), 30)
          notes = [text('view') ? `view ${text('view')}` : '']
          break
        }

        case 'data_policies': {
          const channels = [s.enforceUi ? 'forms' : '', s.applyImportSet ? 'import sets' : '', s.applySoap ? 'SOAP' : ''].filter(Boolean)
          notes = [text('conditions') ? `when ${text('conditions')}` : 'always', effects(), channels.length > 0 ? `also set to apply to: ${channels.join(', ')}` : '']
          break
        }

        case 'flows': {
          lead = pad([text('trigger'), list('on')].filter(Boolean).join(' '), 30)
          notes = [text('condition')]
          break
        }

        case 'ui_actions': {
          notes = [list('form') ? `form ${list('form')}` : '', list('list') ? `list ${list('list')}` : '', text('condition') ? `shown if ${text('condition')}` : '']
          break
        }

        case 'ui_policies': {
          notes = [text('conditions') ? `when ${text('conditions')}` : 'always', effects(), s.reverseIfFalse === false ? 'not reversed when false' : '', text('view') ? `view ${text('view')}` : '']
          break
        }

        default: {
          notes = [text('condition'), text('stateField') ? `state field ${text('stateField')}` : '']
        }
      }

      const line = `  ${lead}${pad(item.name, name)}${[where, ...notes, item.active ? '' : 'inactive'].filter(Boolean).join(' · ')}`.trimEnd()
      return full ? [line, `      ${item.reference.kind}:${item.reference.sourceTable}:${item.reference.sysId}`] : [line]
    })
  }

  private block(profile: TableProfileResult, facet: TableFacet, full: boolean): string[] {
    const table = profile.table.name
    const where = facet.runs === 'server' ? ' (server)' : facet.runs === 'form' ? ' (form only)' : ''
    const title = `${facet.title.toUpperCase()}${where}`
    if (facet.id === 'columns') return profile.columns ? [title, ...this.columns(profile.columns, table, full)] : []
    if (facet.id === 'acls') return profile.acls ? [title, ...this.acls(profile.acls, full)] : []
    if (facet.id === 'form') return profile.form ? [`${title}: ${profile.form.view.title || profile.form.view.name}${profile.form.inherited ? `, shown from ${profile.form.sectionsFrom}` : ''}`, ...this.form(profile.form)] : []
    const items = (profile.behavior ?? []).filter(item => item.category === facet.id)
    return items.length > 0 ? [title, ...this.behavior(items, table, full)] : []
  }

  private columns(columns: EffectiveColumn[], table: string, full: boolean): string[] {
    const listed = full ? columns : columns.filter(column => !column.system)
    const system = columns.filter(column => column.system)
    const name = Math.min(Math.max(...listed.map(column => column.name.length), 4) + 2, 34)
    const label = Math.min(Math.max(...listed.map(column => column.label.length), 5) + 2, 30)
    const lines: string[] = []
    for (const owner of new Set(listed.map(column => column.definedOn))) {
      lines.push(`  ${owner === table ? `on ${table}` : `from ${owner}`}`)
      for (const column of listed.filter(candidate => candidate.definedOn === owner)) {
        const type = column.type === 'string' && column.maxLength ? `string(${column.maxLength})` : column.type
        const {choices} = column
        const values = choices?.values?.map(choice => (choice.value === choice.label ? choice.value : `${choice.value} ${choice.label}`)).join(' · ')
        const inline = values !== undefined && (full || values.length <= INLINE_CHOICES_WIDTH)
        const notes = [
          column.reference ? `-> ${column.reference}` : '',
          column.mandatory ? 'mandatory' : '',
          column.readOnly ? 'read-only' : '',
          column.active ? '' : 'inactive',
          column.default ? `default ${column.default.dynamic ? (/^javascript:/i.test(column.default.value) ? '(script)' : '(dynamic)') : cut(column.default.value, 40)}` : '',
          column.overriddenOn ? `overridden on ${column.overriddenOn}` : '',
          choices ? `${choices.table === column.definedOn ? '' : `${choices.table}'s own list: `}${inline ? values : plural(choices.count, 'choice')}` : '',
        ].filter(Boolean)
        lines.push(`    ${pad(column.name, name)}${pad(cut(column.label, label - 2), label)}${pad(type, 22)}${notes.join(' · ')}`.trimEnd())
      }
    }

    if (!full && system.length > 0) {
      lines.push(`  ${plural(system.length, 'system column')} not listed: ${system.slice(0, 6).map(column => column.name).join(', ')}${system.length > 6 ? `, and ${system.length - 6} more` : ''}.`)
    }

    return lines
  }

  private dropped(profile: TableProfileResult, dropped: TableFacet[], options: TableDisplayOptions): string[] {
    if (dropped.length === 0) return []
    const bin = options.bin ?? 'nex'
    return [
      `NOT LISTED (the output limit is ${options.maxBytes ?? DEFAULT_MAX_BYTES} bytes; they exist, and are counted above)`,
      ...dropped.map(facet => `  ${pad(facet.title, 22)}${pad(String(facet.total), 6)}${bin} table ${profile.table.name} --show ${facet.id}`),
    ]
  }

  private form(form: TableFormResult): string[] {
    return form.sections.map((section, index) => {
      const at = (column: string): string => section.elements.filter(element => element.column === column).map(element => (element.kind === 'field' ? element.name : `(${element.kind})`)).join(', ')
      const parts = [at('left') ? `left: ${at('left')}` : '', at('right') ? `right: ${at('right')}` : '', at('full') ? `full width: ${at('full')}` : ''].filter(Boolean)
      return `  ${index + 1}. ${section.caption || '(main section)'}   ${parts.join(' · ') || 'empty'}`
    })
  }

  private identity(profile: TableProfileResult): string[] {
    const {table} = profile
    const parents = table.ancestors.map(parent => parent.name)
    const {children} = table
    const facts = [
      parents.length > 0 ? `extends ${parents.join(' > ')}` : 'extends nothing (a root table)',
      children ? (children.count === 0 ? 'no child tables' : `${plural(children.count, 'child table')}${children.truncated ? ' or more' : ''}: ${children.names.join(', ')}${children.count > children.names.length ? ', ...' : ''}`) : '',
      table.displayField ? `display field ${table.displayField.name}` : '',
      table.scope?.name ? `scope ${table.scope.name}` : '',
      table.numberPrefix ? `numbers start ${table.numberPrefix}` : '',
      profile.records === undefined ? '' : `${profile.records.toLocaleString('en-US')} ${profile.records === 1 ? 'record' : 'records'}`,
    ].filter(Boolean)
    const lines = [`${table.name} — ${table.label || table.name}`, `  ${facts.join(' · ')}`]
    const {access} = table
    const may = (['read', 'create', 'update', 'delete'] as const).filter(key => access[key] === true)
    const mayNot = (['read', 'create', 'update', 'delete'] as const).filter(key => access[key] === false)
    // Only worth a line when something is restricted: every table open to every scope is the common case.
    if (access.accessibleFrom === 'package_private' || mayNot.length > 0 || access.webServices === false) {
      lines.push(`  From other application scopes: ${access.accessibleFrom === 'package_private' ? 'not accessible' : `may ${may.join(', ') || 'do nothing'}${mayNot.length > 0 ? `; may not ${mayNot.join(', ')}` : ''}`}${access.webServices === false ? ' · not reachable through web services (the Table API included)' : ''}`)
    }

    return lines
  }

  private index(profile: TableProfileResult): string[] {
    const table = profile.table.name
    const line = (facet: TableFacet, indent: string): string => {
      const title = pad(`${indent}${facet.title}`, 24)
      if (facet.status === 'unavailable') return `${title}${'?'.padStart(4)}   could not be read: ${facet.reason ?? 'unknown reason'}`
      const split = facet.byTable.filter(entry => entry.count > 0).map(entry => `${entry.count} ${entry.table === table ? `on ${table}` : entry.table === 'global' ? 'global' : `from ${entry.table}`}`)
      const s = facet.summary ?? {}
      const extra = facet.id === 'columns' ? [`${s.mandatory} mandatory`, `${s.reference} reference`, `${s.withChoices} with choices`]
        : facet.id === 'acls' ? [`${s.tableLevel} table-level`, `${s.fieldLevel} field-level`, ...(Number(s.shadowed) > 0 ? [`${s.shadowed} not consulted`] : [])]
          : facet.id === 'form' ? [`${s.view}`, `${s.fields} fields`, ...((s.otherViews as string[] | undefined)?.length ? [`other views: ${(s.otherViews as string[]).join(', ')}`] : [])]
            : []
      const count = `${facet.total ?? 0}${facet.atLeast ? '+' : ''}`.padStart(4)
      const detail = [split.join(', '), extra.join(', ')].filter(Boolean).join(' · ')
      return `${title}${count}   ${detail}${facet.status === 'partial' && facet.reason ? `   (incomplete: ${facet.reason})` : ''}`.trimEnd()
    }

    const group = (runs: TableFacet['runs']): TableFacet[] => profile.facets.filter(facet => facet.runs === runs)
    const lines = ['WHAT EXISTS (active items; an inherited item applies to this table\'s records too)']
    for (const facet of group('n/a').filter(candidate => candidate.id === 'columns')) lines.push(line(facet, '  '))
    if (group('server').length > 0) lines.push('  On the server: met by API calls and imports as well as forms', ...group('server').map(facet => line(facet, '    ')))
    if (group('form').length > 0) lines.push('  In a form only: an API call or an import does not meet these', ...group('form').map(facet => line(facet, '    ')))
    for (const facet of group('n/a').filter(candidate => candidate.id !== 'columns')) lines.push(line(facet, '  '))
    for (const warning of profile.warnings.filter(candidate => !profile.facets.some(facet => facet.reason?.includes(candidate.message)))) lines.push(`  Note: ${warning.message}`)
    return lines
  }

  private more(profile: TableProfileResult, options: TableDisplayOptions): string[] {
    const next = this.next(profile, options)
    const width = Math.min(Math.max(...next.map(entry => entry.command.length)) + 3, 78)
    return ['MORE', ...next.map(entry => `  ${pad(entry.command, width)}${entry.what}`)]
  }
}
