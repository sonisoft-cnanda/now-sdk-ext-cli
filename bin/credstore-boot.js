// Set the credential mode in this process before oclif loads a command. The
// process-local mark cannot be inherited by a child the way a shim env var can.
const disabled = process.env.SN_CRED_STORE_DISABLE
globalThis[Symbol.for('@sonisoft/now-sdk-ext-core.native-credentials')] =
  (!disabled || disabled === '0' || disabled.toLowerCase() === 'false')
