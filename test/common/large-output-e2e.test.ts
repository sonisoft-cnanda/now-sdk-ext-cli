/** A command that prints its result and then fails: the whole result has to arrive, also through a pipe. */
import {describe, expect, it} from '@jest/globals'
import {spawn} from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {pathToFileURL} from 'node:url'

const REPO = process.cwd()
const BASE = path.join(REPO, 'dist', 'common', 'nex-command.js')
const COUNT = 12_000

const run = (ending: string): Promise<{bytes: string; code: null | number}> => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-large-'))
  const file = path.join(dir, 'run.mjs')
  fs.writeFileSync(file, `import {NexCommand} from ${JSON.stringify(pathToFileURL(BASE).href)}
import {handle} from ${JSON.stringify(pathToFileURL(path.join(REPO, 'node_modules', '@oclif', 'core', 'lib', 'index.js')).href)}
class Large extends NexCommand {
  async run() {
    console.log(JSON.stringify(Array.from({length: ${COUNT}}, (_, index) => ({error: 'x'.repeat(60), index}))))
    ${ending}
  }
}
await Large.run([], ${JSON.stringify(REPO)}).catch(handle)`)
  return new Promise(resolve => {
    const child = spawn(process.execPath, [file], {stdio: ['ignore', 'pipe', 'ignore']})
    let bytes = ''
    // A reader that is slow to start, as jq behind a pipe can be: what the pipe does not hold waits in the command.
    child.stdout.pause()
    setTimeout(() => child.stdout.on('data', chunk => { bytes += String(chunk) }).resume(), 700)
    child.on('close', code => { fs.rmSync(dir, {force: true, recursive: true}); resolve({bytes, code}) })
  })
}

const suite = fs.existsSync(BASE) ? describe : describe.skip
suite('a large result before a failure', () => {
  it.each(['this.exit(1)', "this.error('it failed')"])('is printed whole before %s', async ending => {
    const {bytes, code} = await run(ending)
    expect(code).toBe(1)
    expect(JSON.parse(bytes)).toHaveLength(COUNT)
  }, 30_000)
})
