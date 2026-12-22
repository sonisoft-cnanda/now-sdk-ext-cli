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
