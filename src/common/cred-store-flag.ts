import {Flags} from '@oclif/core'

export const credStoreFlag = {
  'cred-store': Flags.boolean({
    description: 'Use the bundled credential store (the default). Retained for compatibility.',
    helpGroup: 'GLOBAL',
    required: false,
  }),
}
