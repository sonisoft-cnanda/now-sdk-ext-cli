import type {AliasInfo, StoreSummary} from '@sonisoft/sn-credstore'

export const sdkCredentialSource = 'Credential source: ServiceNow SDK (SN_CRED_STORE_DISABLE is set).'

export type ClientCredentialStatus = {clientAlias?: AliasInfo; clientError?: string}

type CredentialSource = 'sdk' | 'sn-credstore'

export function formatClientCredential(status: ClientCredentialStatus, aliases: AliasInfo[], source: CredentialSource): string[] {
  if (status.clientError) return [`Environment OAuth client configuration: ${status.clientError}`]
  if (!status.clientAlias) return []

  const {alias, instanceUrl} = status.clientAlias
  const label = `Environment OAuth client: ${alias} (${instanceUrl}).`
  if (source === 'sdk') return [`${label} Unset SN_CRED_STORE_DISABLE to use it with --auth.`]

  const lines = [`${label} Select it explicitly with --auth.`]
  if (aliases.some(info => info.alias === alias)) {
    lines.push('This environment alias takes precedence when selected explicitly. Give it a distinct name to select the stored alias.')
  }

  return lines
}

export function formatCredentialList(report: ClientCredentialStatus & StoreSummary & {source: CredentialSource}): string {
  const lines = report.source === 'sdk'
    ? [sdkCredentialSource, 'Aliases in the bundled store:', report.description, '']
    : [report.description, '']
  if (report.aliases.length === 0) {
    lines.push('No credentials stored.', '', 'Run "nex auth add <instance>" or "nex auth import --from now-sdk".')
  }

  for (const info of report.aliases) {
    lines.push(`${info.isDefault ? '*' : ' '} ${info.alias}`, `      host = ${info.instanceUrl}`, `      type = ${info.type}`)
    if (info.type === 'basic') {
      lines.push(`      username = ${info.username}`)
    } else if (info.expiresAt !== undefined) {
      const expiry = new Date(info.expiresAt * 1000).toISOString()
      lines.push(`      expires = ${expiry}${info.expired ? ' (expired, refreshes on next use)' : ''}`)
    }
  }

  const client = formatClientCredential(report, report.aliases, report.source)
  if (client.length > 0) lines.push('', ...client)
  return lines.join('\n')
}
