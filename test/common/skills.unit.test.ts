import {describe, expect, it} from '@jest/globals'
import {Command, type Config, Flags, Parser} from '@oclif/core'
import {readFileSync} from 'node:fs'

import Skills from '../../src/commands/skills.js'
import {guideOf} from '../../src/common/command-guide.js'
import {relatedWorkflows, workflows, workflowSearch} from '../../src/help/workflows.js'
import {renderSkill, renderSkills} from '../../src/services/skills-display.service.js'
import {validate} from '../help/schema-check.js'

const schema = JSON.parse(readFileSync('schemas/skills.schema.json', 'utf8'))
const config = {bin: 'nex', runHook: async () => ({successes: []}), version: '1.2.3'} as unknown as Config

describe('skill registry', () => {
  it('has stable, unique public names in index order', () => {
    expect(workflows.map(skill => skill.name)).toEqual(['diagnose-field', 'preflight-payload', 'diagnose-access', 'investigate-automation', 'investigate-history', 'verify-create-access', 'preflight-import'])
    expect(Object.keys(workflowSearch).sort()).toEqual(workflows.map(skill => skill.name).sort())
    const phrases = Object.values(workflowSearch).flat()
    expect(new Set(phrases).size).toBe(phrases.length)
    for (const skill of workflows) {
      expect(workflowSearch[skill.name]).toContain(skill.name.replaceAll('-', ' '))
      expect(skill.name).toMatch(new RegExp(schema.$defs.name.pattern))
      expect(skill.description).not.toMatch(/\n/)
      expect(skill.steps.length).toBeGreaterThan(0)
      expect(skill.stopWhen.length).toBeGreaterThan(0)
    }
  })

  it('distinguishes dictionary booleans from tri-state results and preserves ambiguous findings', () => {
    const [definition, policy] = workflows[0].steps
    expect(definition.check).toContain('dictionary booleans')
    expect(policy.check).toContain('mandatory.onForm === "yes" and mandatory.onServer === "no"')
    expect(policy.check).toContain('reverse means server-only')
    expect(policy.check).toContain('Never treat "unknown" as "no"')
    expect(workflows[1].steps[0].check).toMatch(/confirms a correction.*separately/)
  })

  it('looks up related workflows by spaced or colon command id', () => {
    expect(relatedWorkflows('schema:field')).toEqual(workflows.slice(0, 2))
    expect(relatedWorkflows('schema field')).toEqual(workflows.slice(0, 2))
    expect(relatedWorkflows('behavior:field')).toEqual([workflows[0]])
    expect(relatedWorkflows('behavior check-fields')).toEqual([workflows[1]])
    expect(relatedWorkflows('schema')).toEqual([])
  })

  // Resolve against first-party source paths, not a plugin, an alias or a potentially stale dist/.
  // Only parse the static examples; never initialize or run the referenced commands.
  it.each(workflows.flatMap(skill => skill.steps))('parses a visible read command: $example', async ({command, example}) => {
    expect(command).toMatch(/^[a-z-]+( [a-z-]+)*$/)
    const path = ['behavior', 'schema', 'query'].includes(command) ? `${command}/index` : command.replaceAll(' ', '/')
    const exports = await import(`../../src/commands/${path}.js`)
    const target = Object.values(exports).find((value): value is Command.Class => typeof value === 'function' && value.prototype instanceof Command)
    if (!target) throw new Error(`Missing command: ${command}`)
    expect(target.hidden).not.toBe(true)
    expect(guideOf(target)?.effect).toBe('read')
    const prefix = `nex ${command} `
    expect(example.startsWith(prefix)).toBe(true)
    const line = example.slice(prefix.length)
    // The only quoted token in these examples is a single-quoted JSON object.
    const words = line.match(/'[^']*'|[^\s'";&|<>`$]+/g) ?? []
    expect(words.join(' ')).toBe(line)
    const flags = {...target.baseFlags, ...target.flags}
    if (target.enableJsonFlag && !flags.json) flags.json = Flags.boolean()
    const parsed = await Parser.parse(words.map(word => word.replace(/^'(.*)'$/, '$1')), {args: target.args, flags, strict: true})
    expect(parsed.flags).toMatchObject({auth: 'dev', json: true, 'read-only': true})
    if (command === 'behavior check-fields') expect(JSON.parse(String(parsed.flags.data))).toEqual({short_descripton: 'Printer offline', state: '2'})
  })
})

describe('skills output', () => {
  it('keeps the text and JSON index under 1 KiB', async () => {
    const text = renderSkills(workflows, 'nex')
    expect(text).toContain('nex skills diagnose-field')
    expect(Buffer.byteLength(text + '\n')).toBeLessThan(1024)
    const cmd = new Skills(['-j'], config)
    expect(cmd.jsonEnabled()).toBe(true)
    const index = await cmd.run()
    expect(index).toEqual({cliVersion: config.version, kind: 'skills', schemaVersion: 1, skills: workflows.map(({name, description}) => ({name, description}))})
    expect(validate(index, schema)).toEqual([])
    expect(Buffer.byteLength(JSON.stringify(index, null, 2) + '\n')).toBeLessThan(1024)
  })

  it.each(workflows)('shows the complete $name workflow', async skill => {
    const text = renderSkill(skill)
    expect(Buffer.byteLength(text + '\n')).toBeLessThan(3072)
    for (const [index, step] of skill.steps.entries()) {
      expect(text).toContain(`${index + 1}. ${step.when}`)
      expect(text).toContain(step.example)
      expect(text).toContain(step.check)
    }
    for (const reason of skill.stopWhen) expect(text).toContain(reason)
    const result = await new Skills([skill.name, '--json'], config).run()
    expect(result).toEqual({cliVersion: config.version, kind: 'skill', schemaVersion: 1, skill})
    expect(validate(result, schema)).toEqual([])
    expect(validate({...result, kind: 'skills'}, schema)).not.toEqual([])
  })

  it.each([['../diagnose-field'], ['DIAGNOSE-FIELD'], ['diagnose-field', 'extra'], ['--unknown-format']])('rejects %s', async (...args) => {
    await expect(new Skills([...args, '-j'], config).run()).rejects.toHaveProperty('parse')
  })
})
