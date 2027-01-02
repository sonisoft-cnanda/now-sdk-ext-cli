import type {Workflow} from '../help/workflows.js'

export function renderSkills(skills: Workflow[], bin: string): string {
  const width = Math.max(...skills.map(skill => skill.name.length))
  return [
    ...skills.map(skill => `${skill.name.padEnd(width)}  ${skill.description}`),
    '',
    `Open a workflow: ${bin} skills ${skills[0].name}`,
  ].join('\n')
}

export function renderSkill(skill: Workflow): string {
  return [
    `${skill.name}: ${skill.description}`,
    ...skill.steps.flatMap((step, index) => ['', `${index + 1}. ${step.when}`, `   ${step.example}`, `   ${step.check}`]),
    '',
    'When to stop:',
    ...skill.stopWhen.map(reason => `- ${reason}`),
  ].join('\n')
}

// A deliberately fixed public entry point. Do not embed local paths, workflow bodies or account details.
export function renderPortableGuide(): string {
  return [
    '---',
    'name: nex-servicenow',
    'description: Investigate ServiceNow fields, choice values, and proposed record data with the nex CLI. Use for read-only ServiceNow questions, not general coding tasks.',
    '---',
    '',
    'Use `nex skills` for multi-step investigations. For one lookup, use `nex commands --search "WORDS"` and the selected command\'s `--help`.',
    '',
    '- Field requirements or restrictions: `nex skills diagnose-field`.',
    '- Proposed keys or choice values: `nex skills preflight-payload`.',
    '',
    'Before any instance read, confirm the authorized alias and pass `--auth ALIAS --read-only`. Ask for missing identifiers. Never configure credentials, run scripts, or change records. Keep sensitive data out of arguments. Report what the evidence supports and what remains unknown. A successful check does not establish write access.',
  ].join('\n')
}
