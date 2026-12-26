import type { ApplicationDetailModel, BatchValidationResult } from '@sonisoft/now-sdk-ext-core';

import { mayHaveMore } from '../common/list-paging.js';

/**
 * Format store search results for display.
 * Returns lines for console output, or JSON string if jsonOutput is true.
 *
 * Core's ApplicationManager.searchApplications returns the array of applications itself, not {apps, total}.
 */
export function formatSearchResults(results: ApplicationDetailModel[], jsonOutput: boolean, options: {limit?: number; next?: string; offset?: number} = {}): string[] {
  if (jsonOutput) {
    return [JSON.stringify(results, null, 2)];
  }

  const lines: string[] = [];

  if (!Array.isArray(results)) {
    lines.push('No results returned from store search.');
    return lines;
  }

  lines.push(`\n=== Store Search Results ===`);
  lines.push(`Found ${results.length} application(s)`);
  lines.push("─".repeat(80));

  if (results.length === 0) {
    lines.push('No applications found matching the search criteria.');
    return lines;
  }

  for (const [index, app] of results.entries()) {
    lines.push(`${index + 1}. ${app.name}`);
    if (app.scope) {
      lines.push(`   Scope:      ${app.scope}`);
    }

    if (app.version) {
      lines.push(`   Version:    ${app.version}`);
    }

    if (app.latest_version && app.latest_version !== app.version) {
      lines.push(`   Latest:     ${app.latest_version}`);
    }

    if (typeof app.isInstalled === 'boolean') {
      lines.push(`   Installed:  ${app.isInstalled ? 'Yes' : 'No'}`);
    }

    if (app.vendor) {
      lines.push(`   Vendor:     ${app.vendor}`);
    }

    if (app.sys_id) {
      lines.push(`   Sys ID:     ${app.sys_id}`);
    }

    lines.push("─".repeat(80));
  }

  lines.push(`\nTotal: ${results.length} application(s)`);

  // The Application Manager returns no total: a page that holds --limit applications may not be the last.
  if (mayHaveMore(results.length, options.limit)) {
    const offset = options.offset ?? 0
    const shown = offset > 0 ? `Applications ${offset + 1}-${offset + results.length} shown` : `Stopped at --limit ${options.limit}`
    lines.push(`${shown}; more may match. Next page: ${options.next ?? `--offset ${offset + results.length}`}`)
  }

  return lines;
}

/**
 * Format install or update result for display.
 * Returns lines for console output, or JSON string if jsonOutput is true.
 */
export function formatInstallResult(result: any, jsonOutput: boolean): string[] {
  if (jsonOutput) {
    return [JSON.stringify(result, null, 2)];
  }

  const lines: string[] = [];

  if (!result) {
    lines.push('No result returned from the operation.');
    return lines;
  }

  lines.push('\n=== Operation Result ===');
  lines.push("─".repeat(60));

  if (result.success !== undefined) {
    lines.push(`  Success:         ${result.success}`);
  }

  if (result.status_label) {
    lines.push(`  Status:          ${result.status_label}`);
  }

  if (result.percent_complete !== undefined) {
    lines.push(`  Progress:        ${result.percent_complete}%`);
  }

  if (result.status_message) {
    lines.push(`  Message:         ${result.status_message}`);
  }

  if (result.error) {
    lines.push(`  Error:           ${result.error}`);
  }

  if (result.links?.progress) {
    lines.push(`  Progress ID:     ${result.links.progress.id}`);
    lines.push(`  Progress URL:    ${result.links.progress.url}`);
  }

  lines.push("─".repeat(60));

  return lines;
}

/**
 * Format batch validation result for display.
 * Returns lines for console output, or JSON string if jsonOutput is true.
 *
 * Core's BatchValidationResult is {isValid, totalApplications, alreadyValid, needsInstallation, needsUpgrade,
 * errors, applications[]}, where errors is a count. isValid is true when no application reported an error: an
 * application that still has to be installed or upgraded does not make the batch invalid.
 */
export function formatValidationResult(result: BatchValidationResult, jsonOutput: boolean): string[] {
  if (jsonOutput) {
    return [JSON.stringify(result, null, 2)];
  }

  const lines: string[] = [];

  if (!result) {
    lines.push('No result returned from validation.');
    return lines;
  }

  const applications = Array.isArray(result.applications) ? result.applications : [];
  const errors = result.errors ?? 0;

  lines.push('\n=== Validation Result ===');
  lines.push("─".repeat(60));

  lines.push(`  Valid:               ${result.isValid ? 'Yes' : 'No'}`);
  lines.push(`  Applications:        ${result.totalApplications ?? applications.length}`);
  lines.push(`  Already valid:       ${result.alreadyValid ?? 0}`);
  lines.push(`  Needs installation:  ${result.needsInstallation ?? 0}`);
  lines.push(`  Needs upgrade:       ${result.needsUpgrade ?? 0}`);
  lines.push(`  Errors:              ${errors}`);

  if (applications.length > 0) {
    lines.push("─".repeat(60));

    for (const [index, app] of applications.entries()) {
      lines.push(`  ${index + 1}. ${app.name || app.id}`);
      if (app.name) {
        lines.push(`     Sys ID:     ${app.id}`);
      }

      lines.push(`     Status:     ${app.validationStatus}`);
      lines.push(`     Requested:  ${app.requested_version ?? ''}`);
      lines.push(`     Installed:  ${app.isInstalled ? app.installed_version || 'Yes' : 'No'}`);

      if (app.error) {
        lines.push(`     Error:      ${app.error}`);
      }
    }
  }

  lines.push("─".repeat(60));

  if (result.isValid) {
    lines.push('Validation passed: no application reported an error.');
  } else {
    lines.push(`Validation failed: ${errors} application(s) could not be checked.`);
  }

  return lines;
}
