import {Args, Flags} from '@oclif/core'
import {type AclUpdateOptions} from '@sonisoft/now-sdk-ext-core'

import {aclFieldFlags, aclTarget, aclTargetFlags, AclWriteCommand, reject, scriptInput, sysIdArg} from '../../common/acl-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {type AclWriteSummary} from '../../services/acl-display.service.js'
import {inputAsUsage} from '../../services/metadata-display.service.js'

const NOTHING_TO_CHANGE = 'Pass at least one change: --active/--no-active, --operation, --condition, --script, --script-file, '
  + '--admin-overrides/--no-admin-overrides, --decision-type or --description. Roles change with nex acl add-role / remove-role.'

export default class AclUpdate extends AclWriteCommand<typeof AclUpdate> {
  static args = {sys_id: Args.string({description: 'The ACL\'s sys_id (32 hexadecimal characters). nex acl list finds it.', required: true})}
  static description = `Changes fields of one sys_security_acl record through its form and returns it before and after.

Pass at least one of --active or --no-active, --operation, --condition, --script or --script-file, --admin-overrides or --no-admin-overrides, --decision-type and --description; only the fields given change. Roles are not changed here: use nex acl add-role and nex acl remove-role. This command cannot change an ACL's name, table, field or type.

Pass exactly one of --scope (a scope name, or global) and --scope-id, and it must be the ACL's own application: nex acl show names it. The run elevates to security_admin on its own. The write is verified by reading back the record and its update set capture. --update-set names an In progress set of that application; without it the capture is expected in your current update set for the application. An installed Store application needs --acknowledge-upgrade-skip and --update-set.

--script turns on advanced. Setting a script or a javascript: condition needs execute as well as write, so --deny-execute refuses it. So does a change that makes existing code on an active ACL run where it did not: activating the ACL, pointing it at another operation, or turning admin overrides off.`
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --scope x_acme_app --condition active=true', description: 'Add a condition'},
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --scope x_acme_app --no-active', description: 'Deactivate'},
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --scope x_acme_app --script-file ./acl-script.js --update-set fedcba9876543210fedcba9876543210 --json',
      description: 'Replace the script from a file, captured in a named update set'},
  ]
  static flags = {
    ...aclTargetFlags,
    ...aclFieldFlags,
    active: Flags.boolean({allowNo: true, description: 'Activate (--active) or deactivate (--no-active).'}),
    operation: Flags.string({description: 'Operation name: read, write, create, delete, execute, …'}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['access control', 'ACL', 'deactivate acl', 'acl condition', 'acl script', 'permissions', 'security_admin'],
    output: '{acl{sysId, name, type, operation, active, roles[{role, roleSysId, sysId}], condition, script, scope, scopeName, ...}, previous{...}, writes[{action, table, sysId, scope{scope, sysId}, capture{updateSetSysId, updateSetName, ...}, messages[]}], removedAutomaticRoles[], warnings[]}',
    seeAlso: ['acl show', 'acl list', 'acl add-role', 'acl remove-role', 'acl delete'],
    useFor: [
      'activating or deactivating an ACL',
      'changing the condition, script or operation of an ACL',
      'turning admin overrides on or off for an ACL',
    ],
    useInstead: [
      {command: 'acl add-role', for: 'adding a role to the ACL; this command does not change roles'},
      {command: 'acl remove-role', for: 'taking a role off the ACL'},
      {command: 'acl show', for: 'reading the ACL and the application it belongs to, which --scope must name'},
      {command: 'acl delete', for: 'removing the ACL; --no-active only switches it off'},
    ],
  }
  static summary = 'Change one access control (ACL): active, operation, condition, script, admin overrides.'
  protected aclAction = 'acl update'

  /** The sys_id's form, the application, and that there is something to change: none needs the instance. */
  protected checkInput(): void {
    inputAsUsage(this, () => {
      const flags = this.flags as Record<string, unknown>
      sysIdArg(this.args.sys_id)
      aclTarget(flags)
      const changes = ['active', 'admin-overrides', 'condition', 'decision-type', 'description', 'operation', 'script', 'script-file']
      if (changes.every(name => flags[name] === undefined)) reject(NOTHING_TO_CHANGE)
    })
  }

  public async run(): Promise<AclWriteSummary> {
    const {flags} = this
    const script = await scriptInput(flags)
    const options: AclUpdateOptions = {
      ...aclTarget(flags),
      ...(flags.active === undefined ? {} : {active: flags.active}),
      ...(flags.operation === undefined ? {} : {operation: flags.operation}),
      ...(flags.condition === undefined ? {} : {condition: flags.condition}),
      ...(script === undefined ? {} : {script}),
      ...(flags['admin-overrides'] === undefined ? {} : {adminOverrides: flags['admin-overrides']}),
      ...(flags['decision-type'] === undefined ? {} : {decisionType: flags['decision-type']}),
      ...(flags.description === undefined ? {} : {description: flags.description}),
    }
    if (Object.keys(options).every(key => ['scope', 'storeCustomization', 'updateSet'].includes(key))) {
      reject(NOTHING_TO_CHANGE)
    }

    return this.report('updated', await this.manager().update(sysIdArg(this.args.sys_id), options))
  }
}
