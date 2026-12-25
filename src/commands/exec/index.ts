/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable perfectionist/sort-objects */
import type { BackgroundScriptExecutionResult } from '@sonisoft/now-sdk-ext-core';

import {Args, Command, Errors, Flags} from '@oclif/core'
import {  BackgroundScriptExecutor , Logger, NowStringUtil , ServiceNowInstance } from '@sonisoft/now-sdk-ext-core';
import fs from 'node:fs';
import path from 'node:path';
import * as readline from 'node:readline';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { getCachedScopes } from '../../common/scope-autocomplete.js'
import { cancelOnInterrupt, finishedAnyway, isScriptStopped, stoppedError, timeoutFlag } from '../../common/script-run.js'
import { isScriptScopeError, scriptScopeSuggestions } from '../../common/script-scope-error.js'
import { ScriptParameterService } from '../../services/script-parameter.service.js'

export class Exec extends AuthenticatedCommand<typeof Exec> {

  static args = {
    scope: Args.string({
      description: 'Scope to execute script in: "global", the scope of an application developed on the instance (sys_app), or a scope sys_id. Installed store apps cannot be used.',
      required: true
    }),
    file: Args.string({description: 'File to execute in scripts background. If omitted, starts REPL mode.', required: false}),
  }
// Autocomplete hook for scope argument
  static autocomplete = {
     
    async scope(ctx: {flags: Record<string, any>}): Promise<string[]> {
      const authFlag = ctx.flags?.auth as string | undefined;
      try {
        const scopes = await getCachedScopes(authFlag);
        return ['global', ...scopes];
      } catch {
        return ['global'];
      }
    }
  }
static description = 'Runs the script in Scripts - Background, in the scope given as the first argument, and prints the output ' +
    'lines the instance returns: what the script printed with gs.print or gs.info, and any lines the platform adds. ' +
    'Prefer a purpose-built command where one exists; this is for what they cannot do.\n\n' +
    'Pass a script file. There is no inline or stdin form: write the script to a file so that it can be reviewed ' +
    'before it runs. With no file an interactive REPL starts, which needs a terminal.\n\n' +
    'Scope: "global", the scope of an application developed on the instance (sys_app), or a scope sys_id. Installed ' +
    'store and repository apps (sys_store_app) cannot be used: run in global and call their APIs fully qualified ' +
    '(for example sn_app.Util). An unusable scope fails before the script is sent.\n\n' +
    'Parameters: --params takes a JSON object. Every {name} in the file is replaced with the value of that key, as ' +
    'plain text, before the script is sent, so put quotes in the script where a string is meant. It applies to a ' +
    'file, not to the REPL.\n\n' +
    'Undo: with --rollback the instance records what the run changes, and nex exec rollback <execution> undoes it. ' +
    'Without it nothing is recorded. The execution id goes to stderr.\n\n' +
    'Cancel: --timeout and Ctrl-C cancel a running script on the instance. What it wrote before that stays. The exit ' +
    'code is 1 when the script fails, does not compile, or is stopped.\n\n' +
    'Warning: the script runs with the rights of the calling user and can read, change and delete whatever that ' +
    'user can. --deny-execute and --read-only refuse it.\n\n' +
    'With a file, stdout carries the output lines of the script and nothing else, so it can be redirected or ' +
    'piped. The progress lines (the file, the scope, and the parameters when --params is given) go to stderr. ' +
    'Output is text: there is no JSON document, and --json only leaves the progress lines out.';
static examples = [
    {
      description: 'Execute a script file in global scope',
      command: '<%= config.bin %> <%= command.id %> global ./scripts/cleanup.js',
    },
    {
      description: 'Execute a script file in a custom application scope',
      command: '<%= config.bin %> <%= command.id %> x_my_custom_app ./scripts/app-config.js',
    },
    {
      description: 'Execute a parameterized script with single parameter',
      command: '<%= config.bin %> <%= command.id %> global ./scripts/query-user.js --params \'{"username":"admin"}\'',
    },
    {
      description: 'Execute a parameterized script with multiple parameters',
      command: '<%= config.bin %> <%= command.id %> global ./scripts/update-record.js --params \'{"table":"incident","field":"priority","value":"1"}\'',
    },
    {
      description: 'Execute and save output to a file',
      command: '<%= config.bin %> <%= command.id %> global ./scripts/report.js > report.txt',
    },
    {
      description: 'Execute and pipe output to grep for filtering',
      command: '<%= config.bin %> <%= command.id %> global ./scripts/list-users.js | grep "admin"',
    },
    {
      description: 'Execute with debug logging to troubleshoot issues',
      command: '<%= config.bin %> <%= command.id %> global ./script.js --log-level debug',
    },
    {
      description: 'Record the run so it can be undone, and cancel it on the instance after a minute',
      command: '<%= config.bin %> <%= command.id %> global ./scripts/cleanup.js --rollback --timeout 60',
    },
    {
      description: 'Execute with parameters for template replacement',
      command: '<%= config.bin %> <%= command.id %> global ./script.js --params \'{"token":"abc123","env":"dev"}\'',
    },
    {
      description: 'Start REPL in global scope (needs a terminal)',
      command: '<%= config.bin %> <%= command.id %> global',
    },
    {
      description: 'Start REPL in custom application scope (needs a terminal)',
      command: '<%= config.bin %> <%= command.id %> x_my_custom_app',
    },
  ]
static flags = {
    params: Flags.string({
      char: 'p',
      description: 'JSON object of parameters to replace in script file. Use {paramName} syntax in your script. Values are inserted as plain text.',
      required: false
    }),
    'quota-managed': Flags.boolean({description: 'Run under the managed transaction quota, which ends a runaway script.'}),
    rollback: Flags.boolean({description: 'Record the run for rollback, so nex exec rollback can undo it.'}),
    sandbox: Flags.boolean({description: 'Evaluate one expression in the sandbox, which cannot write or print.'}),
    scriptlet: Flags.boolean({description: 'Run as a scriptlet.'}),
    timeout: timeoutFlag('Cancel the script on the instance after this many seconds. File mode and REPL.'),
  }
static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['background script', 'scripts - background', 'run a script', 'javascript', 'GlideRecord', 'gs', 'server-side code'],
    seeAlso: ['exec rollback', 'exec fix-script', 'query', 'bulk update', 'policy status'],
    useFor: [
      'server-side logic that no other command covers, such as calling a script include or a platform API',
      'a one-off data fix that needs conditions or logic for each record',
      'trying a piece of server-side JavaScript in a given application scope',
    ],
    useInstead: [
      {command: 'query', for: 'reading records; no script to write and review, and --json output'},
      {command: 'schema', for: 'the columns of a table'},
      {command: 'aggregate count', for: 'counting records'},
      {command: 'behavior', for: 'business rules and policies on a table'},
      {command: 'bulk update', for: 'changing many records to the same values; it has a dry run'},
      {command: 'exec fix-script', for: 'a fix script that is stored on the instance: it runs in its own scope, as Run Fix Script does'},
      {command: 'record undelete', for: 'bringing back a deleted record; a script would create a new one with another sys_id'},
    ],
  }
static summary = 'Run a JavaScript file on the instance in Scripts - Background. The escape hatch.'

  // private _logger:Logger = new Logger("ExecCommand");

  /**
   * The REPL cannot start without a terminal, and run() refuses it. That refusal needs no credential, so it is
   * not hidden behind a credential error.
   */
  protected needsInstance(): boolean {
    const file = (this.args as undefined | {file?: string})?.file
    return Boolean(file) || (Boolean(process.stdin.isTTY) && Boolean(process.stdout.isTTY))
  }

  async run(): Promise<void> {
    const {args, flags} = await this.parse(Exec);

    if (args.scope === 'rollback' || args.scope === 'fix-script') {
      // oclif reads a flag placed before the subcommand as the end of the command name.
      throw usageError(`Put the flags after the subcommand: nex exec ${args.scope} ${args.file ?? '<id or name>'} --auth <alias>. Nothing was sent.`);
    }

    if (NowStringUtil.isStringEmpty(args.scope)) {
      this.error("Scope is required.");
    } else if (!NowStringUtil.isStringEmpty(args.file) && args.file) {
      // File mode - execute script from file
      await this.executeFromFile(args.file, args.scope, flags.params);
    } else {
      // REPL mode - interactive script execution. It needs a terminal at both ends: an agent, a pipe or a CI job
      // would get a banner and a prompt that waits on input which never comes.
      //
      // Deliberately no inline or stdin form for the script. Writing it to a file is the step where it can be
      // read and checked before it runs with the caller's rights.
      if (!process.stdin.isTTY || !process.stdout.isTTY) {
        throw usageError('nex exec needs a script file when it is not run in a terminal.', [
          'Write the script to a file, review it, then run: nex exec <scope> <file>',
          'With no file, nex exec starts an interactive REPL, which only works in a terminal.',
        ]);
      }

      await this.startREPL(args.scope);
    }
  }

  private applyParameters(script: string, paramsJson: string): string {
    try {
      const paramService = new ScriptParameterService(this._logger);
      return paramService.applyParameters(script, paramsJson);
    } catch (error) {
      this.error((error as Error).message);
      return script;
    }
  }

  /** The flags that pick this connection, for repeating on a suggested command. */
  private connectionArgs(): string {
    return [
      this.flags.auth ? `--auth ${this.flags.auth}` : '',
      this.flags['cred-store'] ? '--cred-store' : '',
    ].filter(Boolean).join(' ');
  }

  private connectionSuffix(): string {
    const args = this.connectionArgs();
    return args ? ` ${args}` : '';
  }

  private async executeFromFile(filePath: string, scope: string, params?: string): Promise<void> {
    // Progress goes to stderr: stdout is the output of the script, which callers redirect and pipe. These lines
    // used to be on stdout ahead of it, with "Params: undefined" when there were none.
    this.logToStderr(`Executing script from file: ${filePath}`);
    this.logToStderr(`Scope: ${scope}`);
    if (params !== undefined) {
      this.logToStderr(`Params: ${params}`);
    }

    try {
      const resolvedPath: string = path.resolve(filePath);
      let script: string = fs.readFileSync(resolvedPath).toString('utf8');
      
      // Apply parameter replacement if params provided
      if (params) {
        script = this.applyParameters(script, params);
      }
      
      await this.executeScript(script, scope);
    } catch (error) {
      this._logger.error("Error occurred when executing background script from file.", error as Error);
      // The message already says what is wrong and what to do; the suggestions turn
      // that into commands. The script was never sent to the instance.
      if (isScriptScopeError(error)) {
        throw usageError(error.message, scriptScopeSuggestions(error, this.connectionArgs()));
      }

      // Keeps its own exit code and suggestions.
      if (error instanceof Errors.CLIError) throw error;
      this.error(error as Error);
    }
  }

  private async executeScript(script: string, scope: string, repl = false): Promise<void> {
    // No progress line here: both callers have said what is being run and in which scope, and with a file
    // stdout is for the output of the script alone.
    try {
      const executor: BackgroundScriptExecutor = new BackgroundScriptExecutor(this.instance, scope);
      const {flags} = this;
      const options = {
        ...(flags.rollback ? {recordForRollback: true} : {}), ...(flags['quota-managed'] ? {quotaManagedTransaction: true} : {}),
        ...(flags.sandbox ? {sandbox: true} : {}), ...(flags.scriptlet ? {scriptlet: true} : {}), ...(flags.timeout ? {timeoutMs: flags.timeout * 1000} : {}),
      };
      // The REPL has its own Ctrl-C.
      const result = repl
        ? await executor.executeScript(script, scope, this.instance, options)
        : await cancelOnInterrupt(line => this.note(line), signal => executor.executeScript(script, scope, this.instance, {...options, signal}));
      
      this._logger.debug("Ran background script", result);
      
      this.reportResult(result, repl);
    } catch (error) {
      this._logger.error("Error occurred when executing background script.", error as Error);
      const finished = finishedAnyway(error, line => this.note(line));
      if (finished) {
        this.reportResult(finished, repl);
        return;
      }

      throw isScriptStopped(error) ? stoppedError(error, this.connectionSuffix()) : error;
    }
  }

  /** To stderr, also with --json, which silences logToStderr: the execution id is what undoes a recorded run. */
  private note(line: string): void {
    console.error(line);
  }

  /** Output on stdout; the execution id and how to undo it on stderr, so piped output stays the script's. */
  private reportResult(result: BackgroundScriptExecutionResult, repl: boolean): void {
    if (!result || !Array.isArray(result.output)) {
      throw new Error("Response from script execution was null or undefined. Please review logs to identify the problem.");
    }

    for (const line of result.output) {
      console.log(line);
      this._logger.debug(line);
    }

    if (result.executionHistoryId) {
      this.note(`Execution: ${result.executionHistoryId}`);
      if (result.rollbackRequested) this.note(`Undo: nex exec rollback ${result.executionHistoryId}${this.connectionSuffix()}`);
    }

    if (result.platformError || result.cancelledByPlatform) {
      const problem = result.platformError ? 'The script failed; what it wrote before that stays.' : 'The platform ended the script before it finished; what it wrote before that stays.';
      if (repl) throw new Error(problem);
      this.note(problem);
      process.exitCode = 1;
    }
  }

  private async startREPL(scope: string): Promise<void> {
    this.log(`\n╔═══════════════════════════════════════════════════════════════╗`);
    this.log(`║  ServiceNow Script Executor REPL                              ║`);
    this.log(`╚═══════════════════════════════════════════════════════════════╝`);
    this.log(`  Scope: ${scope}`);
    this.log(`  Instance: ${this.instance.getHost()}`);
    this.log(`\n  Commands:`);
    this.log(`    .exec    - Execute the current script`);
    this.log(`    .clear   - Clear the current input`);
    this.log(`    .exit    - Exit REPL`);
    this.log(`    Ctrl+D   - Execute the current script`);
    this.log(`    Ctrl+C   - Cancel current input or exit (press twice)`);
    this.log(`\n  Type your script below (press Enter for new lines):\n`);

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: 'sn> ',
      terminal: true
    });

    let scriptBuffer: string[] = [];
    let lineCount = 0;

    const executeBufferedScript = async () => {
      if (scriptBuffer.length === 0) {
        this.log('  (No script to execute)\n');
        rl.prompt();
        return;
      }

      const script = scriptBuffer.join('\n');
      this.log(`\n  Executing script (${scriptBuffer.length} lines)...\n`);
      this.log(`  ${'─'.repeat(63)}\n`);

      try {
        await this.executeScript(script, scope, true);
        this.log(`\n  ${'─'.repeat(63)}`);
        this.log(`  ✓ Script executed successfully\n`);
      } catch (error) {
        this.log(`\n  ${'─'.repeat(63)}`);
        this.log(`  ✗ Script execution failed`);
        this.log(`  Error: ${(error as Error).message}\n`);
        if (isScriptScopeError(error)) {
          for (const suggestion of scriptScopeSuggestions(error, this.connectionArgs())) {
            this.log(`  • ${suggestion}`);
          }

          this.log(`  (Exit and restart the REPL with a different scope.)\n`);
        }
      }

      scriptBuffer = [];
      lineCount = 0;
      rl.setPrompt('sn> ');
      rl.prompt();
    };

    const clearBuffer = () => {
      scriptBuffer = [];
      lineCount = 0;
      this.log('  (Input cleared)\n');
      rl.setPrompt('sn> ');
      rl.prompt();
    };

    rl.on('line', async (line: string) => {
      const trimmedLine = line.trim();

      // Handle REPL commands
      if (trimmedLine === '.exec') {
        await executeBufferedScript();
        return;
      }

      if (trimmedLine === '.clear') {
        clearBuffer();
        return;
      }

      if (trimmedLine === '.exit') {
        this.log('\n  Goodbye! 👋\n');
        rl.close();
        return;
      }

      // Add line to buffer
      scriptBuffer.push(line);
      lineCount++;
      
      // Update prompt to show continuation
      rl.setPrompt(`... `);
      rl.prompt();
    });

    rl.on('close', async () => {
      // Execute on Ctrl+D
      if (scriptBuffer.length > 0) {
        this.log('\n');
        await executeBufferedScript();
      }

      this.exit(0);
    });

    // Handle Ctrl+C
    let ctrlCCount = 0;
    rl.on('SIGINT', () => {
      ctrlCCount++;
      if (ctrlCCount === 1) {
        if (scriptBuffer.length > 0) {
          // First Ctrl+C: clear buffer
          this.log('\n  (Input cancelled. Press Ctrl+C again to exit)\n');
          clearBuffer();
          ctrlCCount = 0;
        } else {
          this.log('\n  (Press Ctrl+C again to exit)\n');
          rl.prompt();
        }
      } else {
        // Second Ctrl+C: exit
        this.log('\n  Goodbye! 👋\n');
        rl.close();
        this.exit(0);
      }
    });

    rl.prompt();
  }
}
