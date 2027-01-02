import {jest} from '@jest/globals'
import {captureOutput} from '@oclif/test'
import {ServiceNowInstance} from '@sonisoft/now-sdk-ext-core'

import {AuthenticatedCommand} from '../../src/common/authenticated-command.js'

/** Real oclif parsing and --json output; only login, logging and policy set-up are replaced. */
export async function cli(Class: {run(argv: string[], opts: string): Promise<unknown>}, argv: string[]) {
  jest.spyOn(AuthenticatedCommand.prototype as never, 'init' as never).mockImplementation((async function (this: {
    _logger: unknown; args: unknown; ctor: typeof AuthenticatedCommand; flags: unknown; instance: ServiceNowInstance; parse(options: object): Promise<{args: unknown; flags: unknown}>
  }) {
    const {args, flags} = await this.parse({args: this.ctor.args, baseFlags: AuthenticatedCommand.baseFlags, enableJsonFlag: this.ctor.enableJsonFlag, flags: this.ctor.flags, strict: this.ctor.strict})
    Object.assign(this, {_logger: {debug() {}, error() {}, info() {}, warn() {}}, args, flags, instance: new ServiceNowInstance({alias: 'unit-test'})})
  }) as never)
  for (const [method, stream] of [['log', process.stdout], ['error', process.stderr], ['warn', process.stderr]] as const) {
    jest.spyOn(console, method).mockImplementation((...parts: unknown[]) => { stream.write(parts.map(String).join(' ') + '\n') })
  }

  return captureOutput(async () => Class.run(argv, process.cwd()), {stripAnsi: true})
}
