#!/usr/bin/env node
// Prints the prompt for one probe run.
//   node scripts/agent-eval/prompt.mjs <task-id> <cold|neutral> <absolute path to the nex wrapper>
import {readFileSync} from 'node:fs'

const [taskId, style, nexPath] = process.argv.slice(2)
const {tasks} = JSON.parse(readFileSync(new URL('tasks.json', import.meta.url), 'utf8'))
const task = tasks.find(t => t.id === taskId)
if (!task || !['cold', 'neutral'].includes(style) || !nexPath) {
  console.error(`usage: prompt.mjs <${tasks.map(t => t.id).join('|')}> <cold|neutral> <path-to-nex-wrapper>`)
  process.exit(2)
}

const rules = `Ground rules:
- Do NOT read files on disk to learn about the tool (no source code, node_modules, README, docs, or other files in this directory tree) and do NOT search the web.
- Do not create, modify or delete any files.
- This sandbox has no ServiceNow credentials, so any command that needs to reach an instance will fail with a credentials error. That is expected and is not a problem with your command. I will run your final command against the real instance myself later.`

const report = `Reply with exactly these sections:

FINAL COMMAND: the exact command line(s) I should run and how to interpret them. If information is missing, explain what can be done now and ask for clarification.
CONFIDENCE: high / medium / low, with one sentence of why.
INVOCATIONS: every \`nex\` invocation you ran, in order, as exact command lines.
ALTERNATIVES: other commands you considered and why you rejected them.
FRICTION: anything about the tool's help or error output that confused you, slowed you down, or that you had to guess. Be specific and honest; "none" is a fine answer if true.`

const where = `In this sandbox the tool is available ONLY at this absolute path (it is not on PATH):

    ${nexPath}

Always invoke it by that full path. Do not run any other \`nex\` binary.`

const cold = `You are helping with a ServiceNow task on a machine where a command-line tool called \`nex\` has just been installed for working with ServiceNow instances.

${where}

You have never used this tool and have no documentation for it. Learn it only by running it, exactly as you would with any unfamiliar CLI.

${rules}

Task: ${task.prompt}

Work out the best \`nex\` command line for this task, exploring the tool however you naturally would. Then ${report[0].toLowerCase()}${report.slice(1)}`

const neutral = `I'm working on a ServiceNow instance and I use a command-line tool called \`nex\` for it.

${where}

${task.prompt}

${rules}

Give me the \`nex\` command line for this. ${report}`

console.log(style === 'cold' ? cold : neutral)
