import type { ValidationReport } from './types';

export function formatMarkdownReport(report: ValidationReport): string {
  const lines: string[] = [
    '# SynapticGM Story Studio validation',
    '',
    `Generated: ${report.generatedAt}`,
    '',
    '## Catalogue counts',
    '',
  ];
  for (const [key, value] of Object.entries(report.catalogCounts)) {
    lines.push(`- ${key}: ${value}`);
  }
  lines.push('', '## Summary', '');
  lines.push(`- Errors: ${report.errorCount}`);
  lines.push(`- Warnings: ${report.warningCount}`);
  lines.push(`- Notes: ${report.infoCount}`);
  lines.push('');

  const groups: Array<ValidationReport['issues'][number]['severity']> = ['error', 'warning', 'info'];
  for (const severity of groups) {
    const rows = report.issues.filter((issue) => issue.severity === severity);
    lines.push(`## ${severity === 'error' ? 'Errors' : severity === 'warning' ? 'Warnings' : 'Notes'}`, '');
    if (!rows.length) {
      lines.push('None.', '');
      continue;
    }
    for (const row of rows) {
      const ids = row.ids.length ? ` (${row.ids.join(', ')})` : '';
      lines.push(`- **${row.rule}**: ${row.message}${ids}`);
    }
    lines.push('');
  }
  lines.push('Authored files under `src/` and `content/` were read only. This report does not change them.');
  lines.push('');
  return lines.join('\n');
}

export function formatJsonReport(report: ValidationReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
