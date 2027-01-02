import * as core from '@sonisoft/now-sdk-ext-core'

import {usageError} from './exit-codes.js'

// Keep help and unrelated commands loadable on releases predating ImportSetManager.
// Only describe the fields consumed by text output; JSON returns core's full result.
interface MapRef {name: string; sys_id: string; target_table: string}
export interface Maps {
  maps: Array<MapRef & {
    active: string; entries: Array<{coalesce: string; date_format: string; source_field: string; target_field: string; use_source_script: string}>; order: string;
    scripts: Array<{active: string; order: string; when: string}>
    source_table: string
  }>
  matchedBy: string
}
export interface Runs {
  errorRows: null | {hasMore: boolean; rows: Array<{detail: null | {code: string; message: string}; sys_import_row: string; sys_row_error: string}>; set: string}
  hasMore: boolean
  runs: Array<{errors: string; inserts: string; number: string; processed: string; set: string; setNumber: string; state: string; sys_created_on: string; updates: string}>
  target: {name: string; type: string}
}
export interface SetStatus {
  hasMore: boolean
  rows: Array<{sys_import_row: string; sys_import_state: string; sys_row_error: string; sys_target_sys_id: string; sys_target_table: string}>
  set: {mode: string; number: string; state: string; sys_created_on: string; sys_id: string; table_name: string}
}
export interface Check {mapping: Record<string, string>; maps: MapRef[]}
export type Rows = Array<Record<string, string>>
interface Reader {
  checkRows(table: string, rows: Rows): Promise<Check>
  listMaps(target: string): Promise<Maps>
  listRuns(target: string, options: {errorLimit: number; limit: number}): Promise<Runs>
  readImportSet(target: string, limit: number): Promise<SetStatus>
}

export function importReader(instance: core.ServiceNowInstance, method: keyof Reader): Reader {
  const {ImportSetManager} = core as {ImportSetManager?: new (instance: core.ServiceNowInstance) => Reader}
  if (typeof ImportSetManager !== 'function' || typeof ImportSetManager.prototype[method] !== 'function') {
    throw new TypeError(`Upgrade @sonisoft/now-sdk-ext-core to a release with ImportSetManager.${method} to use this command.`)
  }

  return new ImportSetManager(instance)
}

export function checkTarget(target: string): void {
  if (!target.trim() || target.length > 160 || /[\p{Cc}^]/u.test(target) || /javascript:|^\s*dynamic:/i.test(target)) {
    throw usageError('Expected a name or identifier (1–160 characters), not a query or script.')
  }
}
