import type { InstanceOverviewResult } from '@sonisoft/now-sdk-ext-core'

/** What this run may do on the instance, and what decided it. Reads are never gated. */
export interface Permitted {
  execute: {allowed: boolean; decidedBy: string}
  write: {allowed: boolean; decidedBy: string}
}

export interface InstanceNext { command: string; what: string }

/** How many role names the text output lists. --json has all of them. */
const ROLE_LIMIT = 30
const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`

/** Renders `nex instance`: where the caller is, what it is working in, and what this run may change. */
export class InstanceDisplayService {
  /** Commands that follow from what the overview shows. */
  next(overview: InstanceOverviewResult, permitted: Permitted, bin = 'nex'): InstanceNext[] {
    const next: InstanceNext[] = [{command: `${bin} table <table>`, what: 'everything configured on a table: columns, rules, policies, access controls, form'}]
    if (overview.updateSet?.isDefault && permitted.write.allowed) {
      next.push({command: `${bin} update-set create --name <name>`, what: 'a named update set; then nex update-set use <sys_id>, so that changes are captured where they can be moved'})
    }

    next.push({command: `${bin} scope --list`, what: 'every application on the instance; nex scope set changes the current one'})
    if (!permitted.write.allowed || !permitted.execute.allowed) next.push({command: `${bin} policy status`, what: 'why changes are refused, and which layer decided'})
    return next
  }

  render(overview: InstanceOverviewResult, permitted: Permitted, bin = 'nex'): string[] {
    const {application, customApplications, instance, updateSet, user, version} = overview
    const lines: string[] = []
    lines.push([instance.alias, instance.url].filter(Boolean).join(' — ') || 'ServiceNow instance')
    if (version) lines.push(`  Release      ${[version.family, version.buildTag ?? version.build].filter(Boolean).join(' · ')}`)
    if (user) lines.push(`  Signed in    ${user.userName}${user.name && user.name !== user.userName ? ` (${user.name})` : ''}`)
    if (user?.roles) {
      const {roles} = user
      const shown = roles.slice(0, ROLE_LIMIT)
      lines.push(`  Roles        ${roles.length === 0 ? 'none' : `${roles.length}${roles.includes('admin') ? ', including admin' : ''}: ${shown.join(', ')}${roles.length > shown.length ? `, and ${roles.length - shown.length} more (--json has all)` : ''}`}`)
      // security_admin is held like any role but does nothing until the session is elevated.
      if (roles.includes('security_admin')) lines.push(`               security_admin takes effect only when elevated: add --elevate security_admin`)
    }

    lines.push('', 'WORKING IN')
    lines.push(`  Application  ${application ? `${application.name}${application.scope ? ` (${application.scope})` : ''}` : 'could not be read'}`)
    if (updateSet) {
      const state = updateSet.state ? ` [${updateSet.state}]` : ''
      lines.push(`  Update set   ${updateSet.name}${state}`)
      if (updateSet.isDefault) lines.push('               This is a Default update set: changes captured in it are not meant to be moved to another instance.')
      if (updateSet.state && updateSet.state !== 'in progress') lines.push(`               It is ${updateSet.state}, so it captures nothing new.`)
    } else {
      lines.push('  Update set   could not be read')
    }

    lines.push('', 'THIS RUN MAY')
    lines.push('  read         yes')
    for (const verb of ['write', 'execute'] as const) {
      const entry = permitted[verb]
      const what = verb === 'write' ? 'change records and configuration' : 'run scripts on the instance'
      lines.push(`  ${verb.padEnd(12)} ${entry.allowed ? `yes   ${what}` : `no    refused by ${entry.decidedBy}`}`)
    }

    if (customApplications) {
      const {count, listed, truncated} = customApplications
      lines.push('', `APPLICATIONS DEVELOPED HERE (${truncated ? `the first ${count}; there are more` : count})`)
      if (listed.length === 0) lines.push('  none')
      const width = Math.max(...listed.map(app => app.scope.length), 5) + 2
      for (const app of listed) lines.push(`  ${app.scope.padEnd(width)}${app.name}${app.version ? `   ${app.version}` : ''}`)
    }

    if (overview.warnings.length > 0) {
      lines.push('', `INCOMPLETE (${plural(overview.warnings.length, 'part')} could not be read; what is shown above is still right)`)
      for (const warning of overview.warnings) lines.push(`  ${warning.message}`)
    }

    const next = this.next(overview, permitted, bin)
    const width = Math.max(...next.map(entry => entry.command.length)) + 3
    lines.push('', 'NEXT', ...next.map(entry => `  ${entry.command.padEnd(width)}${entry.what}`))
    return lines
  }
}
