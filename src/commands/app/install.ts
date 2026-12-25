import {Flags} from '@oclif/core'
import { ApplicationManager } from '@sonisoft/now-sdk-ext-core';
import fs from 'node:fs';
import path from 'node:path';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { AppDisplayService, type BatchInstallDocument, type BatchPackage } from '../../services/app-display.service.js';

/** The batch definition file, read and checked: where it is, and what it asks for. */
interface BatchFile {
  /** The file as it was read and checked: what is sent. */
  definition: object;
  name: null | string;
  packages: BatchPackage[];
  path: string;
}

export class Install extends AuthenticatedCommand<typeof Install> {

  static args = {
  }
  static description = 'Sends the JSON file at --definitionPath to the CI/CD batch install API of the instance and waits for the ' +
    'batch, polling every 5 seconds for up to 30 minutes. On success it lists the packages of the batch as ' +
    'the file requested them; --json returns them as one document. The output does not say which packages ' +
    'were newly installed and which were upgraded. A failed or timed-out batch is an error.\n\n' +
    'The file is sent as it is. It holds a name and a packages array, and each package has id (the ' +
    'application sys_id), type, requested_version and, optionally, requested_customization_version, ' +
    'load_demo_data and notes. Check the file against the instance first with nex store validate, which ' +
    'reports which applications are already at the requested version.\n\n' +
    'The file is read before anything is sent. A file that is missing, cannot be read, is not JSON, or has ' +
    'no packages array in which every entry has an id, is a usage error that names the path. --batch is ' +
    'accepted and has no effect.'
  static enableJsonFlag = true
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --definitionPath ./apps-to-install.json',
      description: 'Install applications from a batch definition file',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --definitionPath ./apps-to-install.json --json',
      description: 'The same, with the packages of the batch as one JSON document',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --definitionPath ./apps-to-install.json --log-level debug',
      description: 'Install with debug logging to troubleshoot issues',
    },
  ]
  static flags = {
    batch: Flags.boolean({
      char: 'b', 
      description: 'Has no effect: the batch install runs without it. Accepted so that existing command lines keep working.', 
      required: false
    }),
    definitionPath: Flags.string({
      char: 'd', 
      description: 'Path to the JSON batch definition file: {name, packages[{id, type, requested_version, ...}]}', 
      required: true
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['batch install', 'ci/cd', 'sn_cicd', 'packages', 'environment setup'],
    output: '{success, definitionPath, name, packages[{id, type, requested_version, requested_customization_version, load_demo_data, notes}]}',
    seeAlso: ['store validate', 'store install', 'app repo-install'],
    useFor: [
      'installing a list of applications in one run from a file',
      'bringing an instance up to a set of application versions',
    ],
    useInstead: [
      {command: 'store validate', for: 'checking the batch file against the instance without installing anything'},
      {command: 'store install', for: 'one application from the ServiceNow Store, by sys_id and version'},
      {command: 'app repo-install', for: 'one application from the company repository, by scope'},
      {command: 'store update', for: 'updating one installed Store application'},
    ],
  }
static summary = 'Install or upgrade several applications listed in a batch definition file.'
/** Set by checkInput(), before a credential is looked for. */
  private batchFile?: BatchFile;

  /** A definition file that cannot be installed is a usage error, said before a credential is looked for. */
  protected checkInput(): void {
    this.batchFile = this.readBatchFile(this.flags.definitionPath as string | undefined);
  }

  async run(): Promise<BatchInstallDocument> {
    const {flags} = await this.parse(Install);
    
    this.log("App Install Command Executed.");

    const batchFile = this.batchFile ?? this.readBatchFile(flags.definitionPath);
    
    try{
      this.log("Installing app");

      const appManager = new ApplicationManager(this.instance);
      // Resolves when the instance has finished the batch; a failed or timed-out batch throws.
      // The definition that was checked, not the file again: it may have changed, or be a pipe.
      await appManager.installBatchDefinition(batchFile.definition);

      const document: BatchInstallDocument = {
        definitionPath: batchFile.path,
        name: batchFile.name,
        packages: batchFile.packages,
        success: true,
      };

      for (const line of new AppDisplayService().formatBatchInstallResult(document)) {
        this.log(line);
      }

      return document;
    }catch(error){
      this._logger.error("Error occurred.", error as Error);
      this.error(error as Error);
    }
  }

  /**
   * Read the batch definition file and check what the instance needs of it: JSON, with a packages array whose
   * entries have an id. Anything else is a usage error that names the path. The command used to print one line
   * and exit 0 when --batch or --definitionPath was missing, having done nothing.
   */
  private readBatchFile(definitionPath: string | undefined): BatchFile {
    const example = `Example: ${this.config.bin} app install --definitionPath ./apps-to-install.json`;
    const format = 'The file holds {"name": "...", "packages": [{"id": "<application sys_id>", "type": "application", "requested_version": "1.2.0"}]}';

    if (!definitionPath || definitionPath.trim() === '') {
      throw usageError('--definitionPath is empty: pass the path to a JSON batch definition file.', [example, format]);
    }

    const resolved = path.resolve(definitionPath);
    let content: string;
    try {
      content = fs.readFileSync(resolved, 'utf8');
    } catch (error) {
      const {code} = error as NodeJS.ErrnoException;
      const reason = code === 'ENOENT' ? 'does not exist' : code === 'EISDIR' ? 'is a directory, not a file' : `cannot be read (${code ?? (error as Error).message})`;
      throw usageError(`The batch definition file ${resolved} ${reason}.`, [example]);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch (error) {
      throw usageError(`The batch definition file ${resolved} is not valid JSON: ${(error as Error).message}`, [format]);
    }

    const packages = (parsed as null | {packages?: unknown})?.packages;
    if (!Array.isArray(packages) || packages.length === 0) {
      throw usageError(`The batch definition file ${resolved} has no packages to install: it needs a packages array with at least one entry.`, [format]);
    }

    const withoutId = packages.findIndex(pkg => typeof (pkg as null | {id?: unknown})?.id !== 'string' || (pkg as {id: string}).id.trim() === '');
    if (withoutId !== -1) {
      throw usageError(`The batch definition file ${resolved} has no id on package ${withoutId + 1} of ${packages.length}.`, [format]);
    }

    const {name} = parsed as {name?: unknown};
    return {
      definition: parsed as object,
      name: typeof name === 'string' && name !== '' ? name : null,
      packages: (packages as Array<Record<string, unknown>>).map(pkg => batchPackage(pkg)),
      path: resolved,
    };
  }
}

/** A non-empty string, or undefined. */
function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** The fields of a package that the batch install API reads, as they are in the file. */
function batchPackage(pkg: Record<string, unknown>): BatchPackage {
  const entry: BatchPackage = {id: pkg.id as string};
  const type = text(pkg.type);
  const version = text(pkg.requested_version);
  const customization = text(pkg.requested_customization_version);
  const notes = text(pkg.notes);
  if (type) entry.type = type;
  if (version) entry.requested_version = version;
  if (customization) entry.requested_customization_version = customization;
  if (typeof pkg.load_demo_data === 'boolean') entry.load_demo_data = pkg.load_demo_data;
  if (notes) entry.notes = notes;
  return entry;
}
