import type {AccessReport, CatalogItemVisibility, CriteriaMatch, EvaluatedAcl, FieldNameCheck, OperationAccess, RoleChangePlan} from '@sonisoft/now-sdk-ext-core'

import {clean} from '../common/record-command.js'

const quote = (arg: string): string => /^[a-z0-9_./@=-]+$/i.test(arg) ? arg : `'${clean(arg).replaceAll("'", String.raw`'\''`)}'`

export function rerun(action: 'grant' | 'revoke' | 'unlock', argv: string[], count?: number): string {
  const args = [...argv]
  const end = args.indexOf('--')
  args.splice(end === -1 ? args.length : end, 0, '--yes', ...(action === 'revoke' ? ['--expect-count', String(count)] : []))
  return `nex access ${action} ${args.map(arg => quote(arg)).join(' ')}`
}

export function analyzerHelp(url: string | undefined, options: {auth?: string; table?: string; user?: string}): string[] {
  let origin = 'https://<instance>.service-now.com'
  if (url && URL.canParse(url) && new URL(url).protocol === 'https:') origin = new URL(url).origin
  const table = options.table ?? 'TABLE'
  const auth = options.auth ? ` --auth ${quote(options.auth)}` : ''
  return [
    `Find Access Analyzer in App Manager: ${origin}/now/app-manager/home/app/id/21d5e77677171110638cfe21fe5a993c/`,
    `nex access roles ${quote(options.user ?? 'USER')} --why${auth}`,
    `nex query --table sys_security_acl --query ${quote(`name=${table}^ORnameSTARTSWITH${table}.^active=true`)}${auth}`,
    `nex query --table sys_script --query ${quote(`collection=${table}^active=true`)}${auth}`,
  ]
}

const REASONS = {already_granted: 'has it already', inherited_only: 'has it only through a group or another role', not_granted: 'does not have it'} as const

export function planLines({action, changes, kind, reaches, role, skipped}: RoleChangePlan): string[] {
  return [
    `${action === 'grant' ? 'Grant' : 'Revoke'} ${clean(role.name)} (${role.sysId})`,
    ...changes.map(entry => `  ${action === 'grant' ? 'to' : 'from'} ${kind} ${clean(entry.name)} (${entry.sysId})`),
    ...skipped.map(entry => `  not ${kind} ${clean(entry.name)}: ${REASONS[entry.reason]}`),
    ...(kind === 'user' || changes.length === 0 ? [] : [`It reaches ${reaches ?? 'an unknown number of'} active user(s).`]),
  ]
}

const DECISIONS = {allowed: 'allowed', depends_on_record: 'depends on the record', not_evaluated: 'NOT EVALUATED', refused: 'REFUSED'} as const
const needs = (acl: EvaluatedAcl): string => `${acl.sysId}  ${acl.roles.length > 0 ? `roles ${acl.roles.map(role => clean(role)).join(', ')}` : 'no roles'}; failed: ${acl.failedChecks.join(', ') || '-'}`

/** Each operation, and for a refusal which rules have to pass. */
const operationLines = (operations: OperationAccess[]): string[] => operations.flatMap(({blocks, decision, operation}) => [
  `${operation}: ${DECISIONS[decision]}`,
  ...blocks.flatMap(block => [`  ${clean(block.path)}: ${block.reason === 'deny_unless' ? 'every one of these rules has to pass' : 'one of these rules has to pass'}`, ...block.acls.map(acl => `    ${needs(acl)}`)]),
])

export function fieldWarnings(result: FieldNameCheck): string[] {
  return [
    ...result.unknown.map(entry => `${clean(entry.name)}: ${clean(result.table)} has no such field${entry.suggestions.length > 0 ? `; did you mean ${clean(entry.suggestions.join(', '))}?` : ''}`),
    ...result.displayConditions.map(name => `${clean(name)}: this is the text of a condition, not an encoded query`),
  ]
}

const READS = {not_checked: 'NOT CHECKED', not_returned: 'did not come back', refused: 'was refused', returned: 'came back'} as const

export function reportLines(report: AccessReport, read: boolean): string[] {
  return [
    `${clean(report.user.userName)} on ${report.table}${report.field ? `.${report.field}` : ''}${report.record ? ` ${report.record}` : ''}`, ...operationLines(report.operations),
    ...(report.readAsUser && read ? [`Read as the user: the record ${READS[report.readAsUser.result]}${report.readAsUser.fieldReturned === false ? ', without the field' : ''}${report.readAsUser.reason ? ` (${clean(report.readAsUser.reason)})` : ''}`] : []),
    ...(report.queryRules.some(rule => rule.ran) ? ['Business rules that filter rows and ran for the user:', ...report.queryRules.filter(rule => rule.ran).map(rule => `  ${rule.sysId}  ${clean(rule.name)} (${clean(rule.table)})`)] : []),
    ...(report.role ? [`Role ${clean(report.role.name)} by itself (${report.role.heldByUser ? 'the user has it' : 'the user does not have it'}):`, ...operationLines(report.role.operations).map(line => `  ${line}`)] : []),
    ...report.notes.map(note => `Note: ${clean(note)}`), ...(report.savedAs ? [`Saved as ${report.savedAs}`] : []),
    ...(report.queryRulesTruncated ? ['Business rule list truncated.'] : []),
  ]
}

export const list = (title: string, criteria: CriteriaMatch[]): string[] =>
  criteria.length === 0 ? [] : [`${title}:`, ...criteria.map(entry => `  ${entry.matches === null ? 'FAILED ' : entry.matches ? 'met    ' : 'not met'}  ${clean(entry.name)} (${entry.sysId})`)]

export function itemLines(result: CatalogItemVisibility): string[] {
  return [`${clean(result.user.userName)} ${result.visible ? 'sees' : 'does NOT see'} ${clean(result.item.name)}`, ...list('Available for', result.availableFor), ...list('Not available for', result.notAvailableFor), ...result.notes.map(note => `Note: ${clean(note)}`)]
}
