import * as core from '@sonisoft/now-sdk-ext-core'
import * as credstore from '@sonisoft/sn-credstore'

const nativeMode = Symbol.for('@sonisoft/now-sdk-ext-core.native-credentials')
const updateNex = 'Update nex with npm install -g @sonisoft/now-sdk-ext-cli@latest.'
const coreWithNativeAuth = core as typeof core & {enableNativeCredentials?: () => void}
const credstoreWithNativeAuth = credstore as typeof credstore & {
  getClientCredentialAlias?: () => credstore.AliasInfo | undefined
  resolveDefaultAlias?: () => Promise<string | undefined>
}

export function usesNativeCredentials(): boolean {
  return (globalThis as Record<symbol, unknown>)[nativeMode] === true
}

export function supportsNativeCredentials(): boolean {
  return typeof coreWithNativeAuth.enableNativeCredentials === 'function'
    && typeof credstoreWithNativeAuth.resolveDefaultAlias === 'function'
}

export function activateCredentialMode(): void {
  if (!usesNativeCredentials()) return
  if (!supportsNativeCredentials()) {
    throw Object.assign(new Error(`The bundled dependencies lack native credential support. ${updateNex}`), {
      code: 'NEX_AUTH_NATIVE_UNAVAILABLE',
    })
  }

  coreWithNativeAuth.enableNativeCredentials?.()
}

export function credentialMigration(error: unknown) {
  if (!usesNativeCredentials() || !error || typeof error !== 'object' || !('code' in error)) return
  const {code} = error
  if (code !== 'NEX_AUTH_ALIAS_NOT_FOUND' && code !== 'NEX_AUTH_STORE_UNAVAILABLE') return

  const guidance = [
    'Nex now uses the bundled store by default.',
    'On hosts without systemd-creds, set SN_CRED_STORE=file or clear that override and run ' +
      '"nex auth backend --set file" to select the unencrypted owner-only file backend.',
  ]
  if (code === 'NEX_AUTH_ALIAS_NOT_FOUND') {
    guidance.push('Import SDK aliases with "nex auth import --from now-sdk" (use "--from keyring" for SDK 4.13 or earlier).')
  }

  guidance.push('Set SN_CRED_STORE_DISABLE=1 to keep using the SDK store.')
  return {advice: guidance.join(' '), code}
}

export async function credentialAlias(explicitAlias: string | undefined): Promise<string> {
  activateCredentialMode()
  if (explicitAlias) return explicitAlias
  if (!usesNativeCredentials()) return 'fluent-default'

  // Pin the alias for the lifetime of the command, including OAuth renewals.
  const alias = await credstoreWithNativeAuth.resolveDefaultAlias?.().catch(error => {
    throw core.classifyCredentialLookupFailure('<default>', error)
  })
  if (!alias) {
    throw Object.assign(new Error('No default credential is configured. Run "nex auth use <alias>" or "nex auth add <instance>".'), {
      code: 'NEX_AUTH_ALIAS_NOT_FOUND',
    })
  }

  return alias
}

export function clientCredentialStatus(): {clientAlias?: credstore.AliasInfo; clientError?: string} {
  try {
    const clientAlias = credstoreWithNativeAuth.getClientCredentialAlias?.()
    return clientAlias ? {clientAlias} : {}
  } catch (error) {
    const {remediation} = error as {remediation?: string}
    return {clientError: remediation ?? 'Check the SN_CRED_STORE_CLIENT_ALIAS and OAuth client environment settings.'}
  }
}
