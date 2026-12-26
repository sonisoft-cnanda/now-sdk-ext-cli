export interface AppInfo {
  can_install_or_upgrade: boolean;
  dependencies: null | string;
  isInstalled: boolean;
  latest_version: string;
  name: string;
  scope: string;
  short_description: string;
  sys_id: string;
  vendor: string;
  version: null | string;
  versions: Array<{ publish_date_display: string; version: string; }>;
}

export interface AppFilterOptions {
  installable?: boolean;
  installed?: boolean;
}

/** One application of the company repository, as nex app repo-list --json returns it. */
export interface AppListEntry {
  available_versions: number;
  can_install_or_upgrade: boolean;
  current_version: null | string;
  dependencies: null | string;
  isInstalled: boolean;
  latest_version: string;
  name: string;
  scope: string;
  short_description: string;
  sys_id: string;
  vendor: string;
}

/** The --json document of nex app repo-list. */
export interface AppListDocument {
  applications: AppListEntry[];
  processingTime?: number;
  total: number;
}

/**
 * One package of a batch definition file, as the CI/CD batch install API takes it. Core's model is
 * BatchDefinition: {id, type, requested_version, requested_customization_version, load_demo_data, notes}.
 */
export interface BatchPackage {
  id: string;
  load_demo_data?: boolean;
  notes?: string;
  requested_customization_version?: string;
  requested_version?: string;
  type?: string;
}

/** The --json document of nex app install: the batch that was sent, after the instance finished it. */
export interface BatchInstallDocument {
  definitionPath: string;
  name: null | string;
  packages: BatchPackage[];
  success: true;
}

export class AppDisplayService {
  /**
   * The application list as one document: what nex app repo-list --json prints.
   */
  appListDocument(apps: AppInfo[], processingTime?: number): AppListDocument {
    return {
      applications: apps.map(app => ({
        available_versions: app.versions.length,
        can_install_or_upgrade: app.can_install_or_upgrade,
        current_version: app.version || null,
        dependencies: app.dependencies || null,
        isInstalled: app.isInstalled,
        latest_version: app.latest_version,
        name: app.name,
        scope: app.scope,
        short_description: app.short_description,
        sys_id: app.sys_id,
        vendor: app.vendor,
      })),
      processingTime,
      total: apps.length,
    };
  }

  /**
   * Filter applications based on installed/installable criteria.
   */
  filterApps(apps: AppInfo[], options: AppFilterOptions): AppInfo[] {
    if (options.installed) {
      return apps.filter(app => app.isInstalled);
    }

    if (options.installable) {
      return apps.filter(app => !app.isInstalled && app.can_install_or_upgrade);
    }

    return apps;
  }

  /**
   * Format application list for display.
   * Returns lines for console output, or JSON string if jsonOutput is true.
   */
  formatAppList(apps: AppInfo[], jsonOutput: boolean, processingTime?: number): string[] {
    if (jsonOutput) {
      return [JSON.stringify(this.appListDocument(apps, processingTime), null, 2)];
    }

    const lines: string[] = [];

    lines.push(`Found ${apps.length} application(s)`);
    if (processingTime !== undefined) {
      lines.push(`Processing Time: ${processingTime}ms\n`);
    }

    if (apps.length === 0) {
      lines.push("No applications found matching the specified criteria.");
      return lines;
    }

    lines.push("─".repeat(100));

    for (const [index, app] of apps.entries()) {
      lines.push(`${index + 1}. ${app.name}`);
      lines.push(`   Scope:           ${app.scope}`);
      lines.push(`   Sys ID:          ${app.sys_id}`);
      lines.push(`   Vendor:          ${app.vendor}`);
      lines.push(`   Latest Version:  ${app.latest_version}`);
      lines.push(`   Installed:       ${app.isInstalled ? 'Yes (v' + app.version + ')' : 'No'}`);
      lines.push(`   Can Install:     ${app.can_install_or_upgrade ? 'Yes' : 'No'}`);

      if (app.dependencies) {
        lines.push(`   Dependencies:    ${app.dependencies}`);
      }

      if (app.short_description) {
        lines.push(`   Description:     ${app.short_description}`);
      }

      lines.push(`   Available Versions: ${app.versions.length}`);

      if (app.versions.length > 0) {
        const recentVersions = app.versions.slice(-3).reverse();
        lines.push(`   Recent Versions:`);
        for (const v of recentVersions) {
          lines.push(`     - v${v.version} (${v.publish_date_display})`);
        }
      }

      lines.push("─".repeat(100));
    }

    lines.push(`\nTotal: ${apps.length} application(s)`);

    const installedCount = apps.filter(a => a.isInstalled).length;
    const installableCount = apps.filter(a => !a.isInstalled && a.can_install_or_upgrade).length;

    lines.push("\nSummary:");
    lines.push(`  Installed:   ${installedCount}`);
    lines.push(`  Installable: ${installableCount}`);
    lines.push(`  Other:       ${apps.length - installedCount - installableCount}`);

    return lines;
  }

  /**
   * Format a finished batch install for display: the packages the instance was asked to install, one per line.
   * Core reports only that the batch finished, so a package is not said to be installed rather than upgraded.
   */
  formatBatchInstallResult(document: BatchInstallDocument): string[] {
    const lines: string[] = [];

    lines.push(`✓ Batch install completed: ${document.packages.length} package(s) installed or upgraded`);
    if (document.name) {
      lines.push(`  Batch:       ${document.name}`);
    }

    lines.push(`  Definition:  ${document.definitionPath}`);
    lines.push('  Packages:');

    for (const [index, pkg] of document.packages.entries()) {
      const parts: string[] = [pkg.id];
      if (pkg.type) {
        parts.push(pkg.type);
      }

      if (pkg.requested_version) {
        parts.push(`version ${pkg.requested_version}`);
      }

      if (pkg.requested_customization_version) {
        parts.push(`customization version ${pkg.requested_customization_version}`);
      }

      if (pkg.load_demo_data) {
        parts.push('with demo data');
      }

      lines.push(`    ${index + 1}. ${parts.join('  ')}`);
    }

    return lines;
  }

  /**
   * Format the install result for display.
   */
  formatInstallResult(appName: string, appScope: string, targetVersion: string, success: boolean, statusLabel: string, error?: string): string[] {
    const lines: string[] = [];

    if (success) {
      lines.push('\n✓ Installation completed successfully!');
      lines.push(`  Application:     ${appName}`);
      lines.push(`  Scope:           ${appScope}`);
      lines.push(`  Version:         ${targetVersion}`);
      lines.push(`  Final Status:    ${statusLabel}`);
    } else {
      lines.push('\n✗ Installation failed');
      lines.push(`  Status:          ${statusLabel}`);
      lines.push(`  Error:           ${error || statusLabel}`);
    }

    return lines;
  }
}
