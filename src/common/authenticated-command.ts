 

import { Command, Errors, Flags, Interfaces } from '@oclif/core'
import { logger as sdkLogger } from '@servicenow/sdk-cli/dist/logger/index.js';
import { configureLogging, flushLogs, isPolicyRefusal, Logger, redactValue, resolveSessionCredentials, type RoleElevationError, ServiceNowInstance, ServiceNowSettingsInstance } from '@sonisoft/now-sdk-ext-core';

import { LogFactory } from '../util/log-factory.js';
import {credStoreFlag} from './cred-store-flag.js';
import {credentialAlias, credentialMigration, usesNativeCredentials} from './credential-mode.js';
import { EXIT } from './exit-codes.js';
import { NexCommand } from './nex-command.js';
import { installCliPolicy, type PolicyFlags } from './policy.js';
import { quietOnDeliberateErrors } from './quiet-logger.js'



export type Flags<T extends typeof Command> = Interfaces.InferredFlags<T['flags'] & typeof AuthenticatedCommand['baseFlags']>
export type Args<T extends typeof Command> = Interfaces.InferredArgs<T['args']>

export abstract class AuthenticatedCommand<T extends typeof Command> extends NexCommand {
//   // define flags that can be inherited by any command that extends BaseCommand
  static baseFlags = {
    'auth': Flags.string({char: 'a', description: 'Auth alias of the instance to use. Omit it to use the default alias; nex auth list shows the aliases.', required: false}),
    ...credStoreFlag,
    // Changes are PERMITTED by default; these take permission away.
    //
    // Deliberately deny-direction rather than `--allow-write`. With a permissive
    // default an allow-flag would grant nothing it did not already have, and it could
    // not override NEX_POLICY_DENY either, so it would ship as a no-op. If the default
    // ever flips to deny, the allow flags arrive in that same change.
    //
    // These are agent-reachable, which is fine: an agent can only ever RESTRICT itself
    // with them. The layer an agent cannot reach is NEX_POLICY_DENY, which outranks
    // every flag — that is what makes pointing nex at production meaningful.
    'deny-execute': Flags.boolean({
      description: 'Refuse background scripts, creating or updating scheduled jobs (deleting one needs only write), flow runs and debug runs, ATF runs, and writing code (ACL scripts, metadata script columns, script-sync push and sync) for this invocation.',
      helpGroup: 'GLOBAL',
      required: false,
    }),
    'deny-write': Flags.boolean({
      description: 'Refuse any change to instance data for this invocation.',
      helpGroup: 'GLOBAL',
      required: false,
    }),
    // Elevation is per server session and ends with it, so it is asked for per run: every session this run opens
    // elevates as it logs in. It changes no instance data, so --read-only does not refuse it; what the elevated
    // session then changes is refused or permitted as usual.
    'elevate': Flags.string({
      // Not greedy: `nex exec --elevate security_admin global fix.js` must leave the arguments to the command.
      description: 'Elevate this run\'s ServiceNow sessions to an elevated privilege role (e.g. security_admin), as the '
        + 'Elevate Role dialog does. Repeatable. Lasts only for this run. Changes no data, so --read-only allows it.',
      helpGroup: 'GLOBAL',
      multiple: true,
      multipleNonGreedy: true,
      required: false,
    }),
    'log-dir': Flags.string({
      description: 'Directory to write log files to. Implies --log-file.',
      helpGroup: 'GLOBAL',
      required: false,
    }),
    // Logging to a file is opt-in. It used to be unconditional, writing
    // ./logs/*.log into whatever directory nex happened to be run from — including
    // CI checkouts — with no way to turn it off. See NEX-3.
    'log-file': Flags.boolean({
      description: 'Write logs to a file. Defaults to $XDG_STATE_HOME/now-sdk-ext/logs ' +
        '(~/.local/state/now-sdk-ext/logs). Off by default; without this, nex logs ' +
        'warnings and errors to stderr only.',
      helpGroup: 'GLOBAL',
      required: false,
    }),
    'log-level': Flags.option({
      default: 'info',
      helpGroup: 'GLOBAL',
      options: ['debug', 'warn', 'error', 'info', 'trace'] as const,
      summary: 'Specify level for logging.',

    })(),
    'read-only': Flags.boolean({
      description: 'Refuse every change to the instance — equivalent to ' +
        '--deny-write --deny-execute. Reads are unaffected.',
      helpGroup: 'GLOBAL',
      required: false,
    }),
  }
/** Roles a command always needs elevated (e.g. security_admin to change ACLs), added to --elevate. */
    static elevatedRoles: string[] = []
    // add the --json flag
    static enableJsonFlag = true
protected _logger!: Logger;
    protected args!: Args<T>;
    protected authLogger!:Logger;
    protected flags!: Flags<T>;
protected instance!:ServiceNowInstance;

    public get logger(): Logger {
        return this._logger;
    }

    public set logger(logger: Logger) {
        this._logger = logger;
    }

  protected async catch(err: Error & {exitCode?: number}): Promise<any> {
    // A refusal is a decision, not a crash. Render it as the CLI's own error with
    // remediation, rather than letting a stack trace reach the user for something they
    // asked for by passing a flag. Handled first, before the generic path below.
    if (isRoleElevationError(err)) {
      const {elevation, message} = projectElevation(err)
      this.authLogger?.warn('Role elevation failed.', {code: elevation.code, roles: elevation.roles})
      await flushLogs()
      const failure = new Errors.CLIError(message, {code: elevation.code, exit: 1, suggestions: elevationRemedy(err)})
      Object.assign(failure, {elevation})
      return super.catch(failure);
    }

    if (isPolicyRefusal(err)) {
      // At info, for the log file: the error below is what the caller reads.
      this.authLogger?.info("Refused by policy.", {message: err.message});
      await flushLogs();
      // As a CLIError through the shared catch, like the elevation failure above: that is what writes the --json
      // error document. It used to be re-thrown from here, which printed text on stderr even with --json.
      const refusal = new Errors.CLIError(err.message, {
        code: 'policy_refused',
        exit: EXIT.REFUSED,
        suggestions: [
          'Reads are unaffected — only changes to the instance were refused.',
          'Run `nex policy status` to see what is permitted and which layer decided.',
        ],
      });
      return super.catch(refusal);
    }

    // authLogger is assigned partway through init(), so anything that throws
    // before that point — a missing required flag, for instance — arrived here
    // with it still undefined and produced "Cannot read properties of undefined
    // (reading 'error')", hiding the actual usage error behind a TypeError.
    //
    // An error the CLI raised on purpose (a usage error, a missing credential, a command's own this.error(message))
    // is about to be printed by oclif with its code and suggestions. Logging it at error as well put the same
    // failure on stderr two or three times, and ahead of the readable one. It stays in the log file at info.
    // The same holds for an error a command handed to this.error(error): oclif marks it (oclif.exit) and prints it.
    const raised = err instanceof Errors.CLIError || (err as {oclif?: {exit?: unknown}}).oclif?.exit !== undefined;
    if (raised) this.authLogger?.info("Command failed.", {code: (err as {code?: string}).code, message: err.message});
    else this.authLogger?.error("Globally caught exception occurred.", err);

    // Flush HERE, not only in finally(). super.catch() routes into oclif's error
    // handler, which can terminate the process — so finally() is not guaranteed to
    // run, and the record that just got logged is precisely the one worth keeping.
    // Winston buffers, so without this the failure line is lost intermittently.
    await flushLogs()

    return super.catch(err)
  }

  /**
   * Whether this invocation talks to an instance. Commands that can also work from a
   * file override this (reading `this.flags`), so they run without credentials there.
   */
  /**
   * Checks of the command line that the parser cannot make: flags that exclude each other, a value from a list.
   * Throw usageError(...) here. Runs after parsing and before a credential is resolved or an instance contacted.
   */
  protected checkInput(): void {}

  protected async finally(_: Error | undefined): Promise<any> {
    // called after run and catch regardless of whether or not the command errored.
    // Covers the success path; the failure path already flushed in catch().
    await flushLogs()
    return super.finally(_)
  }

  public async init(): Promise<void> {
    await super.init();
    await this.positionalsToFlags();
    const {args, flags} = await this.parse({
      args: this.ctor.args,
      baseFlags: (super.ctor as typeof AuthenticatedCommand).baseFlags,
      enableJsonFlag: this.ctor.enableJsonFlag,
      flags: this.ctor.flags,
      strict: this.ctor.strict,
    })
   
    this.flags = flags as Flags<T>
    this.args = args as Args<T>
    // What is wrong with the command line is said before a credential is looked for: a caller with a typo and
    // no credential is told about the typo.
    this.checkInput()

    // The flag is declared as 'log-level' in baseFlags, so oclif keys the parsed
    // value under that exact name. Reading `flags.logLevel` always yielded
    // undefined, silently pinning every command to 'info'.
    const logLevel = (this.flags['log-level'] as string | undefined) || 'info';
    const logDir = this.flags['log-dir'] as string | undefined;

    // Configure BEFORE creating any logger. Core's loggers are field initializers on
    // ~43 manager classes and take no arguments, so this process-wide call is the only
    // thing that reaches them — a per-logger level never did.
    configureLogging({
      // --log-dir implies --log-file; requiring both would make `--log-dir ./x` alone
      // silently produce nothing, which reads as a broken flag.
      dir: logDir,
      file: Boolean(this.flags['log-file']) || Boolean(logDir),
      level: logLevel,
      // --json puts machine-readable output on stdout. Warnings on stderr do not
      // corrupt it, but they do land in a terminal the caller is likely piping, so
      // stay quiet unless the level was asked for explicitly.
      ...(this.jsonEnabled() && !this.argvHasLogLevel() ? {consoleLevel: 'error'} : {}),
    });

    this.logger = quietOnDeliberateErrors(LogFactory.createLogger(this.ctor.name));
    this.authLogger = LogFactory.createLogger("AuthenticatedCommand");
    if (this.jsonEnabled()) {
      const sdkLog = LogFactory.createLogger('ServiceNow SDK')
      sdkLogger.setLevel('silent')
      for (const level of ['info', 'warn', 'error', 'debug'] as const) {
        sdkLogger[level] = (...args: unknown[]): void => {
          const message = args.map(arg => {
            if (typeof arg === 'string') return arg
            try { return JSON.stringify(redactValue(arg)) ?? String(arg) }
            catch { return '[unserializable]' }
          }).join(' ')
          sdkLog[level](message || 'ServiceNow SDK')
        }
      }
    }

    // Install the permission ladder before anything can issue a request. Core's gate
    // is inert until this runs, so ordering matters: after logging (so a malformed
    // NEX_POLICY_DENY has somewhere to warn) and before the first credential fetch.
    //
    // Note there is no per-command classification. The gate sits at the HTTP layer and
    // decides per REQUEST, so `update-set current` reading or writing depending on
    // --set, and `script-sync sync` going both ways, need no special handling here.
    installCliPolicy(this.flags as PolicyFlags, (message) => this.authLogger.warn(message));

    // A command working offline (from a file) must not demand credentials it will not use.
    if (!this.needsInstance()) return;

    let alias = flags.auth || (usesNativeCredentials() ? '<default>' : 'fluent-default');
    let credential;
    try {
      alias = await credentialAlias(flags.auth);
      credential = await resolveSessionCredentials(alias);
    } catch (error) {
      this.failAuth(alias, error);
    }

    // Never log `credential` or any object containing it (e.g. snSettings) — it
    // holds the ServiceNow password/token, and these lines run at --log-level
    // debug, which would write it to the terminal and to CI logs.
    this.authLogger.debug("Credential lookup complete.", {alias, found: Boolean(credential)});

    if (!credential) {
      // Previously this only logged, leaving this.instance undefined so the
      // command failed later with an unrelated TypeError. An unusable command
      // must not start.
      this.failAuth(alias);
    }

    this.instance = new ServiceNowInstance(this.instanceSettings(alias, credential));
  }

  /** The instance this run talks to: the alias's credential, and the roles every session elevates to. */
  protected instanceSettings(alias: string, credential: unknown): ServiceNowSettingsInstance {
    const elevatedRoles = [...new Set([...((this.ctor as unknown as typeof AuthenticatedCommand).elevatedRoles ?? []),
      ...((this.flags.elevate as string[] | undefined) ?? [])])]
    return {
      alias: usesNativeCredentials() ? alias : this.flags.auth as string | undefined,
      credential,
      credentialProvider: () => resolveSessionCredentials(alias),
      ...(elevatedRoles.length > 0 ? {elevatedRoles} : {}),
    }
  }

  protected needsInstance(): boolean {
    return true;
  }

  /**
   * Whether --log-level was given on the command line rather than defaulted.
   *
   * oclif reports its own default as a parsed value, so `flags['log-level']` cannot
   * distinguish "the user asked for info" from "nobody said anything".
   */
  private argvHasLogLevel(): boolean {
    return this.argv.some((a) => a === '--log-level' || a.startsWith('--log-level='))
  }

  /** Keep credential errors coded and show the remediation returned by the store. */
  private failAuth(alias: string, cause?: unknown): never {
    const suggestions = [
      'Run "nex auth list" to see credentials in the bundled store.',
      'Run "nex auth doctor" to check credential storage.',
    ];

    if (!usesNativeCredentials()) {
      suggestions.unshift(
        'SN_CRED_STORE_DISABLE selects ServiceNow SDK credentials. To use the bundled store, unset it. ' +
        'Copy existing aliases with "nex auth import --from now-sdk" or use "--from keyring" for SDK 4.13 and older.',
      );
    }

    // sn-credstore errors carry actionable remediation; a bare message loses it.
    // Core's SessionAuthError uses its remediation as its message: print it once.
    const {code, remediation} = (cause ?? {}) as {code?: string; remediation?: string};
    const detail = remediation ?? (cause instanceof Error ? cause.message : `No credentials found for alias "${alias}".`);

    // info, not warn: the error raised below says the same thing with its code and suggestions.
    this.authLogger.info('Credential lookup failed.', {alias, code: typeof code === 'string' ? code : undefined});
    // Keep core's code (NEX_AUTH_STORE_UNAVAILABLE, NEX_AUTH_ALIAS_NOT_FOUND, ...):
    // it is what a --json caller branches on, and the message alone cannot carry it.
    // Keep this advice in the message too, since JSON clients may only read error.message.
    const migration = credentialMigration(cause);
    this.error(migration ? `${detail} ${migration.advice}` : detail, {code: typeof code === 'string' ? code : undefined, suggestions});
  }
}

/**
 * A failed elevation, recognised by name: commands' unit tests mock core with a fixed export list, so the base command
 * imports no value it does not need.
 */
export function isRoleElevationError(error: unknown): error is RoleElevationError {
  return error instanceof Error && error.name === 'RoleElevationError' && typeof (error as {code?: unknown}).code === 'string'
}

function roleNames(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(item => typeof item === 'string' && /^[\w.-]{1,80}$/.test(item)) : []
}

/** Recognised by name across core versions. Never echo a raw API error or response body. */
export function projectElevation(error: RoleElevationError) {
  const code = ['api_unavailable', 'invalid_role', 'not_applied', 'not_elevatable', 'request_failed'].includes(error.code) ? error.code : 'elevation_failed'
  const roles = roleNames(error.roles)
  const status = Number.isInteger(error.status) && error.status! >= 100 && error.status! <= 599 ? error.status : undefined
  const message = `Role elevation failed: ${code}${roles.length > 0 ? ` (${roles.join(', ')})` : ''}${status ? `, HTTP ${status}` : ''}`
  return {elevation: {available: roleNames(error.available), code, roles, ...(status === undefined ? {} : {status})}, message}
}

/** What to do about a failed elevation, by its code. */
export function elevationRemedy(error: RoleElevationError): string[] {
  switch (error.code) {
    case 'api_unavailable': {
      return ['The elevation endpoint (UI Impersonate API) is unavailable or access was denied. Ask the instance administrator to verify API and UI permissions for this account. This is not an impersonated record read.']
    }

    case 'invalid_role': {
      return ['Pass a role name, e.g. --elevate security_admin.']
    }

    case 'not_applied': {
      return ['The instance accepted the request but the role was not active on read-back. Each run has a separate session. Ask an administrator to review session policy (glide.security.strict_elevate_privilege).']
    }

    case 'not_elevatable': {
      const available = roleNames(error.available)
      const unknown = !Array.isArray(error.available) || (available.length === 0 && error.available.length > 0)
      const empty = unknown ? 'Available roles could not be confirmed.' : 'This user may not elevate to any role.'
      return [available.length > 0 ? `This user may elevate to: ${available.join(', ')}.` : empty,
        'Run nex elevation with the same --auth to check eligibility. Neither --scope nor --elevate grants a role. Ask an authorized administrator to review the request.']
    }

    default: {
      return ['Check connectivity and retry. Run nex elevation to read the elevation state.']
    }
  }
}
