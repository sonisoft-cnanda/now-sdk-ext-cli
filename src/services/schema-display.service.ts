 

/** Pads to a column width, and keeps one space when the value is as wide as the column or wider. */
const fit = (value: string, width: number): string => (value.length >= width ? `${value} ` : value.padEnd(width))

export class SchemaDisplayService {
  /**
   * Format catalog validation result for display.
   * Returns lines for console output, or JSON string if jsonOutput is true.
   */
  formatCatalogValidation(result: any, jsonOutput: boolean): string[] {
    if (jsonOutput) {
      return [JSON.stringify(result, null, 2)];
    }

    const lines: string[] = [];

    lines.push(`\nCatalog Validation Result`);
    lines.push("  " + "\u2500".repeat(50));
    lines.push(`  Valid:      ${result.valid ? "Yes" : "No"}`);
    lines.push(`  Warnings:   ${result.warnings ?? 0}`);
    lines.push(`  Errors:     ${result.errors ?? 0}`);

    if (result.issues && result.issues.length > 0) {
      lines.push(`\n  Issues (${result.issues.length}):`);
      // An issue is {severity, component, sys_id, issue, fix}. It was interpolated whole, as [object Object].
      for (const [index, issue] of result.issues.entries()) {
        if (issue === null || typeof issue !== 'object') {
          lines.push(`    ${index + 1}. ${String(issue)}`);
          continue;
        }

        const where = [issue.component, issue.sys_id].filter(Boolean).join(' ');
        lines.push(`    ${index + 1}. ${issue.severity ?? 'issue'}: ${issue.issue ?? ''}${where ? ` (${where})` : ''}`);
        if (issue.fix) lines.push(`       Fix: ${issue.fix}`);
      }
    } else {
      lines.push("\n  No issues found.");
    }

    lines.push("  " + "\u2500".repeat(50));

    return lines;
  }

  /**
   * Format field explanation for display.
   * Returns lines for console output, or JSON string if jsonOutput is true.
   */
  formatFieldExplanation(field: any, jsonOutput: boolean): string[] {
    if (jsonOutput) {
      return [JSON.stringify(field, null, 2)];
    }

    const lines: string[] = [];

    lines.push(`\nField Details: ${field.label || field.field}`);
    lines.push(`  Field:        ${field.field}`);
    lines.push(`  Table:        ${field.table}`);
    if (field.definedOn && field.definedOn !== field.table) lines.push(`  Defined on:   ${field.definedOn} (inherited)`);
    if (field.referenceTable) lines.push(`  References:   ${field.referenceTable}`);
    if (field.label) {
      lines.push(`  Label:        ${field.label}`);
    }

    lines.push(`  Type:         ${field.type || "unknown"}`);
    if (field.maxLength !== undefined) {
      lines.push(`  Max Length:   ${field.maxLength}`);
    }

    lines.push(`  Mandatory:    ${field.mandatory ?? false}`);
    lines.push(`  Read Only:    ${field.readOnly ?? false}`);

    if (field.choices && field.choices.length > 0) {
      lines.push(`\n  Choices (${field.choices.length})${field.choicesFrom && field.choicesFrom !== field.definedOn ? `, ${field.choicesFrom}'s own list` : ''}:`);
      lines.push("  " + "\u2500".repeat(50));
      lines.push("  " + "Label".padEnd(25) + "Value");
      lines.push("  " + "\u2500".repeat(50));

      for (const choice of field.choices) {
        lines.push("  " + (choice.label || "").padEnd(25) + (choice.value || ""));
      }

      lines.push("  " + "\u2500".repeat(50));
    } else if (field.choiceCount > 0) {
      lines.push(`\n  Choices: ${field.choiceCount}, too many to list here. Read them with: nex query sys_choice --query "name=${field.choicesFrom}^element=${field.field}^inactive!=true" --fields label,value,language --all --output choices.csv`);
    }

    for (const warning of field.warnings ?? []) lines.push(`  Incomplete: ${warning}`);
    return lines;
  }

  /**
   * Format table schema for display.
   * Returns lines for console output, or JSON string if jsonOutput is true.
   */
  formatTableSchema(schema: any, jsonOutput: boolean): string[] {
    if (jsonOutput) {
      return [JSON.stringify(schema, null, 2)];
    }

    const lines: string[] = [];

    lines.push(`\nTable Schema: ${schema.label || schema.table}`);
    lines.push(`  Table:        ${schema.table}`);
    if (schema.label) {
      lines.push(`  Label:        ${schema.label}`);
    }

    if (schema.superClass) {
      lines.push(`  Super Class:  ${schema.superClass}`);
    }

    if (schema.search !== undefined) {
      lines.push(`  Search:       "${schema.search}" (${schema.fields?.length ?? 0} of ${schema.totalFields} columns)`);
    }

    if (schema.fields && schema.fields.length > 0) {
      // Where the columns come from: the table's own, then each table it inherits from.
      const owners: string[] = [...new Set<string>(schema.fields.map((field: any) => field.definedOn).filter(Boolean))];
      const split = owners.map(owner => `${schema.fields.filter((field: any) => field.definedOn === owner).length} ${owner === schema.table ? `defined on ${owner}` : `inherited from ${owner}`}`);
      lines.push(`\n  Fields (${schema.fields.length})${split.length > 0 ? `: ${split.join(', ')}` : ''}`);
      lines.push("  " + "\u2500".repeat(owners.length > 0 ? 110 : 90));
      lines.push(
        "  " +
          "Name".padEnd(25) +
          "Label".padEnd(25) +
          "Type".padEnd(15) +
          "Max Length".padEnd(12) +
          "Mandatory".padEnd(12) +
          "Read Only".padEnd(owners.length > 0 ? 12 : 0) +
          (owners.length > 0 ? "Defined on" : "")
      );
      lines.push("  " + "\u2500".repeat(owners.length > 0 ? 110 : 90));

      for (const field of schema.fields) {
        lines.push(
          ("  " +
            fit(field.name || "", 25) +
            fit(field.label || "", 25) +
            fit(field.internalType || field.type || "", 15) +
            String(field.maxLength ?? "").padEnd(12) +
            String(field.mandatory ?? false).padEnd(12) +
            String(field.readOnly ?? false).padEnd(owners.length > 0 ? 12 : 0) +
            (field.definedOn ?? "")).trimEnd()
        );
      }

      lines.push("  " + "\u2500".repeat(owners.length > 0 ? 110 : 90));
    } else {
      lines.push(schema.search === undefined ? "\n  No fields found." : `\n  No column of ${schema.table} has "${schema.search}" in its name or label.`);
    }

    // A read that was cut short or failed: the list above is then not the whole story.
    for (const warning of schema.warnings ?? []) lines.push(`  Incomplete: ${warning.message}`);

    return lines;
  }
}
