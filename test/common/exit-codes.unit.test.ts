import {afterEach, describe, expect, it, jest} from '@jest/globals'
import {Errors, Flags} from '@oclif/core'

import {applyExitCode, EXIT, exitCodeFor, usageError} from '../../src/common/exit-codes.js'
import {NexCommand} from '../../src/common/nex-command.js'

const withCode = (code: string, exit?: number): Error => new Errors.CLIError('failed', {code, ...(exit === undefined ? {} : {exit})})
/** Shaped like oclif's parse errors, whose classes are not exported. */
const parseError = (): Error => Object.assign(new Errors.CLIError('Nonexistent flag: --x'), {parse: {}})
/** Branded the way core brands a policy refusal (src/policy/PolicyRefusal.ts): by symbol, never by class. */
const refusal = (): Error => Object.assign(new Error('Refused: write'), {[Symbol.for('now-sdk-ext.policy-refusal')]: true})

describe('exit codes', () => {
  afterEach(() => {
    // applyExitCode sets process.exitCode in --json mode; a leftover value would fail the jest run.
    process.exitCode = undefined
  })

  it('has one number for each kind of failure', () => {
    expect(EXIT).toEqual({CREDENTIALS: 3, FAILED: 1, REFUSED: 4, USAGE: 2})
  })

  it('a failure the command raised exits 1, whatever oclif defaulted it to', () => {
    // oclif gives an error without an explicit code exit 2, so nearly every failure used to exit 2.
    const raised = new Errors.CLIError("Table 'x_nope' not found")
    expect((raised as unknown as {oclif: {exit: number}}).oclif.exit).toBe(2)
    expect(exitCodeFor(raised)).toBe(EXIT.FAILED)
    expect(exitCodeFor(new Error('socket hang up'))).toBe(EXIT.FAILED)
    expect(exitCodeFor(withCode('not_confirmed', 1))).toBe(EXIT.FAILED)
  })

  it('a wrong command line exits 2: a parse error, or a usageError', () => {
    expect(exitCodeFor(parseError())).toBe(EXIT.USAGE)
    const refused = usageError('nex exec needs a script file', ['Write the script to a file'])
    expect(exitCodeFor(refused)).toBe(EXIT.USAGE)
    expect((refused as unknown as {suggestions: string[]}).suggestions).toEqual(['Write the script to a file'])
  })

  it('a missing or unreadable credential exits 3', () => {
    expect(exitCodeFor(withCode('NEX_AUTH_ALIAS_NOT_FOUND'))).toBe(EXIT.CREDENTIALS)
    expect(exitCodeFor(withCode('NEX_AUTH_REAUTH_REQUIRED'))).toBe(EXIT.CREDENTIALS)
    expect(exitCodeFor(Object.assign(new Error('not an envelope'), {code: 'STORE_DECRYPT_FAILED'}))).toBe(EXIT.CREDENTIALS)
  })

  it('a policy refusal exits 4, as core raised it or as a command projected it', () => {
    expect(exitCodeFor(withCode('policy_refused', 1))).toBe(EXIT.REFUSED)
    expect(exitCodeFor(refusal())).toBe(EXIT.REFUSED)
  })

  it('this.exit(n) keeps the code the command chose', () => {
    expect(exitCodeFor(Object.assign(new Error('EEXIT: 0'), {code: 'EEXIT', oclif: {exit: 0}}))).toBe(0)
    expect(exitCodeFor(Object.assign(new Error('EEXIT: 1'), {code: 'EEXIT', oclif: {exit: 1}}))).toBe(1)
  })

  it('writes the code where oclif reads it in text mode, and leaves process.exitCode alone', () => {
    const error = withCode('NEX_AUTH_ALIAS_NOT_FOUND')
    expect(applyExitCode(error, false)).toBe(3)
    expect((error as unknown as {oclif: {exit: number}}).oclif.exit).toBe(3)
    expect(process.exitCode).toBeUndefined()
  })

  it('also sets process.exitCode in --json mode, so the document and the exit code agree', () => {
    const error = new Errors.CLIError('failed')
    applyExitCode(error, true)
    expect(process.exitCode).toBe(1)
    expect((error as unknown as {oclif: {exit: number}}).oclif.exit).toBe(1)
  })

  it('gives a plain Error its code too, and survives a non-object', () => {
    const plain = new Error('boom')
    applyExitCode(plain, false)
    expect((plain as unknown as {oclif: {exit: number}}).oclif.exit).toBe(1)
    expect(applyExitCode(undefined, false)).toBe(1)
  })

  describe('this.exit(n) under --json', () => {
    class Ends extends NexCommand {
      static enableJsonFlag = true
      async run(): Promise<{success: boolean}> {
        this.exit(1)
        return {success: false}
      }
    }

    it('prints no second document: the command has already printed its result', async () => {
      // Seen on a real instance: a failed nex script-sync push --json printed its result and then
      // {"error": {"code": "EEXIT"}}, and stdout no longer parsed.
      const logJson = jest.spyOn(Ends.prototype, 'logJson').mockImplementation(() => {})
      const before = process.exitCode
      try {
        await expect(Ends.run(['--json'])).rejects.toMatchObject({code: 'EEXIT', oclif: {exit: 1}})
        expect(logJson).not.toHaveBeenCalled()
        expect(process.exitCode).toBe(1)
      } finally {
        process.exitCode = before
        logJson.mockRestore()
      }
    })

    it('still ends with the code in text mode', async () => {
      await expect(Ends.run([])).rejects.toMatchObject({code: 'EEXIT', oclif: {exit: 1}})
    })
  })

  describe('a flag value its parser refuses, through the command', () => {
    class Limited extends NexCommand {
      static flags = {limit: Flags.integer({max: 100, min: 1})}
      async run(): Promise<void> {
        await this.parse(Limited)
      }
    }

    it.each([['abc', 'Expected an integer but received: abc'], ['500', 'Expected an integer less than or equal to 100 but received: 500']])(
      'exits 2 for --limit %s, with the message in one sentence', async (value, reason) => {
        // The message is rewritten before the exit code is worked out; the code used to come out as 1.
        await expect(Limited.run(['--limit', value])).rejects.toMatchObject({
          message: `The value of --limit was not accepted. ${reason}`, oclif: {exit: 2},
        })
      })
  })
})
