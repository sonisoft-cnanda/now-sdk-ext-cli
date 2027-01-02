import type {Check, Maps, Runs, SetStatus} from '../common/import-set.js'

// Strip terminal control characters from instance data before joining lines.
function lines(output: string[]): string {
  return output.map(line => line.replaceAll(/\p{Cc}/gu, ' ')).join('\n')
}

export function renderMaps({maps, matchedBy}: Maps): string {
  return lines([`${maps.length} visible transform maps by ${matchedBy}`, ...maps.flatMap(map => [
    `${map.name} (${map.sys_id})  ${map.source_table} -> ${map.target_table}  active=${map.active} order=${map.order}`,
    ...map.entries.map(entry => `  ${entry.source_field || '-'} -> ${entry.target_field}  coalesce=${entry.coalesce} date_format=${entry.date_format || '-'} source_script=${entry.use_source_script}`),
    ...map.scripts.map(script => `  ${script.when} script  active=${script.active} order=${script.order}`),
  ])])
}

export function renderRuns({errorRows, hasMore, runs, target}: Runs): string {
  const output = [`${target.type} ${target.name}: ${runs.length} visible runs${hasMore ? ' (more available)' : ''}`,
    ...runs.map(run => `${run.sys_created_on}  ${run.number}  ${run.setNumber || run.set}  ${run.state}  processed=${run.processed} inserts=${run.inserts} updates=${run.updates} errors=${run.errors}`)]
  if (errorRows) {
    output.push(`Errors for set ${errorRows.set} (not just the latest run)${errorRows.hasMore ? ' (more available)' : ''}: ${errorRows.rows.length}`)
    for (const row of errorRows.rows) output.push(`  Row ${row.sys_import_row}: ${row.detail ? `${row.detail.code} ${row.detail.message}` : row.sys_row_error || 'detail unavailable'}`)
  }

  return lines(output)
}

export function renderSet({hasMore, rows, set}: SetStatus): string {
  return lines([`${set.number} (${set.sys_id})  ${set.table_name}  ${set.state}  ${set.mode}  ${set.sys_created_on}`,
    `${rows.length} visible rows${hasMore ? ' (more available)' : ''}`,
    ...rows.map(row => `  Row ${row.sys_import_row}: ${row.sys_import_state}  ${row.sys_target_table} ${row.sys_target_sys_id}${row.sys_row_error ? `  error=${row.sys_row_error}` : ''}`)])
}

export function renderCheck({mapping, maps}: Check): string {
  return lines(['CSV headers -> staging columns (values not checked)',
    ...Object.entries(mapping).map(([header, column]) => `  ${header} -> ${column}`),
    'Visible active maps:', ...maps.map(map => `  ${map.name} (${map.sys_id}) -> ${map.target_table}`)])
}
