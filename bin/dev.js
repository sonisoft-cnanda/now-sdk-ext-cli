#!/usr/bin/env -S node --loader ts-node/esm --disable-warning=ExperimentalWarning

// FIRST, deliberately: refuse to run if a secret was passed in argv, before
// anything can read, store, or log it. See bin/argv-guard.js.
// eslint-disable-next-line n/shebang
import './argv-guard.js'

// THEN: select the credential source for this process before loading commands.
import './credstore-boot.js'

import {execute} from '@oclif/core'

await execute({development: true, dir: import.meta.url})
