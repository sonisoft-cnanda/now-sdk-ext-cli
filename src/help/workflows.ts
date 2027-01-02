import {engineeringWorkflows} from './engineering-workflows.js'

export interface Workflow {
  description: string
  keywords: string[]
  name: string
  steps: Array<{
    check: string
    command: string
    example: string
    when: string
  }>
  stopWhen: string[]
}

const choiceCheck = 'Use the target table’s active English choices. Compare choices[].value (stored), not label. Check choicesFrom and choiceCount. Suggestion lists may allow free text. For dependencies, match dependentValue to the parent with nex metadata choice get TABLE FIELD --auth ALIAS --read-only --json. If status is partial, read warnings; missing or incomplete choices cannot rule out a value.'

export const workflows: Workflow[] = [
  {
    description: 'Compare a field’s dictionary settings with form and API behavior on a record.',
    keywords: ['choices', 'mandatory', 'read-only', 'hidden', 'dictionary override', 'UI policy', 'data policy'],
    name: 'diagnose-field',
    steps: [
      {
        check: `Read the dictionary booleans mandatory and readOnly. Check definedOn, inherited and overriddenOn for parent definitions and overrides. ${choiceCheck} For a choice list alone, stop here.`,
        command: 'schema field',
        example: 'nex schema field --table incident --field hold_reason --auth dev --read-only --json',
        when: 'Start with the table and field. Replace dev with the supplied, authorized alias.',
      },
      {
        check: 'For mandatory and readOnly, compare onForm (default view) and onServer (API) as strings, not booleans. For example, mandatory.onForm === "yes" and mandatory.onServer === "no" means form-only under these rules. The reverse means server-only. Never treat "unknown" as "no". Inspect effects[].where and notes for view or layout limits. Follow effects in order from dictionary overrides through applicable data and UI policies. Report hidden and form-only effects separately. Client scripts are listed, not run. Keep unknown conditions unknown.',
        command: 'behavior field',
        example: 'nex behavior field incident.hold_reason --sys-id 0123456789abcdef0123456789abcdef --auth dev --read-only --json',
        when: 'For a specific record, replace the example sys_id with the one supplied. If missing, ask for it before continuing.',
      },
    ],
    stopWhen: [
      'Without authorization, do not run the examples. Without a record ID, report dictionary facts only.',
      'For user permissions, ask which user and operation. Neither dictionary settings nor policy results prove ACL access.',
    ],
  },
  {
    description: 'Check proposed record data for unknown keys, condition text and choice values before writing.',
    keywords: ['JSON', 'field names', 'typo', 'encoded query', 'state', 'choices'],
    name: 'preflight-payload',
    steps: [
      {
        check: 'Exit 1 with findings is a result: report unknown[].name and suggestions as candidates, not corrections. For example, ask whether short_descripton means short_description. If the caller confirms a correction, check the revised non-sensitive input separately. For displayConditions, request an encoded query instead of display text. An error without findings is not a validation result.',
        command: 'behavior check-fields',
        example: `nex behavior check-fields incident --data '{"short_descripton":"Printer offline","state":"2"}' --auth dev --read-only --json`,
        when: 'For sensitive data, stop and request a sanitized example: arguments may appear in history or process lists. Use the authorized alias instead of dev and the proposed table. Pass non-sensitive JSON unchanged as one argument, never as shell code.',
      },
      {
        check: `For state, look for the stored value "2" rather than assuming its meaning. ${choiceCheck}`,
        command: 'schema field',
        example: 'nex schema field --table incident --field state --auth dev --read-only --json',
        when: 'For each proposed choice, check the field on the target table, even if other keys have findings.',
      },
    ],
    stopWhen: [
      'Without authorization, do not run the examples. Stop for unknown keys, display conditions, missing or ambiguous choices. Ask for clarification; never silently fix a key.',
      'Stop after reporting findings. Passing these checks does not validate every value, establish write permission, authorize a state transition or guarantee a successful write.',
    ],
  },
  ...engineeringWorkflows,
]

// Exact intent phrases, not generic field names or individual lookup keywords.
export const workflowSearch: Record<string, string[]> = {
  'diagnose-access': ['diagnose access', 'access denied', 'field access', 'permission denied'],
  'diagnose-field': ['diagnose field', 'field diagnosis', 'mandatory field', 'required field', 'form vs server', 'field requirements'],
  'investigate-automation': ['investigate automation', 'unexpected update', 'change on save', 'what ran'],
  'investigate-history': ['investigate history', 'who changed', 'field change history', 'audit trail'],
  'preflight-import': ['preflight import', 'import preflight', 'staging table', 'import headers', 'import dates'],
  'preflight-payload': ['preflight payload', 'payload preflight', 'invalid keys', 'proposed data', 'validate payload', 'record creation', 'unknown keys', 'check payload'],
  'verify-create-access': ['verify create access', 'create access', 'insert permission', 'can create'],
}

export function relatedWorkflows(commandId: string): Workflow[] {
  const name = commandId.replaceAll(':', ' ')
  // Generic table lookups should not promote a specialized import investigation.
  if (name === 'schema' || name === 'query') return []
  return workflows.filter(workflow => workflow.steps.some(step => step.command === name))
}
