/**
 * Plain-English, JSON, and Markdown reports grouped by severity and bug class.
 */
import { CLASS_LABEL, modeLabel, type Finding, type ScanReport, type Severity } from './types';

const SEVERITY_ORDER: Severity[] = ['high', 'medium', 'low'];

export function buildReport(partial: Omit<ScanReport, 'counts'>): ScanReport {
  const counts = { high: 0, medium: 0, low: 0, byClass: {} as Record<string, number> };
  for (const f of partial.findings) {
    counts[f.severity] += 1;
    counts.byClass[f.bugClass] = (counts.byClass[f.bugClass] ?? 0) + 1;
  }
  return { ...partial, counts };
}

function group(findings: Finding[]): Map<Severity, Map<string, Finding[]>> {
  const out = new Map<Severity, Map<string, Finding[]>>();
  for (const sev of SEVERITY_ORDER) out.set(sev, new Map());
  for (const f of findings) {
    const byClass = out.get(f.severity)!;
    const list = byClass.get(f.bugClass) ?? [];
    list.push(f);
    byClass.set(f.bugClass, list);
  }
  return out;
}

export function formatPlainReport(report: ScanReport): string {
  const lines: string[] = [];
  lines.push(`Soak bug scan: ${report.source}`);
  lines.push(`Format: ${report.format} · Mode: ${modeLabel(report.mode)} · Turns: ${report.turnCount}`);
  lines.push(`Findings: ${report.findings.length} (high ${report.counts.high}, medium ${report.counts.medium}, low ${report.counts.low})`);
  if (report.warnings.length) {
    lines.push(`Warnings: ${report.warnings.join('; ')}`);
  }
  if (!report.findings.length) {
    lines.push('No structural bugs flagged.');
    return lines.join('\n');
  }
  const grouped = group(report.findings);
  for (const sev of SEVERITY_ORDER) {
    const byClass = grouped.get(sev)!;
    if (![...byClass.values()].some((list) => list.length)) continue;
    lines.push('');
    lines.push(`${sev.toUpperCase()}`);
    for (const [bugClass, list] of byClass) {
      if (!list.length) continue;
      lines.push(`  ${CLASS_LABEL[bugClass as Finding['bugClass']] ?? bugClass}`);
      for (const f of list) {
        lines.push(`    T${f.turn} [${modeLabel(f.mode)}] ${f.summary}`);
        if (f.excerpt) lines.push(`      ${f.excerpt}`);
      }
    }
  }
  return lines.join('\n');
}

export function formatMarkdownReport(report: ScanReport): string {
  const lines: string[] = [];
  lines.push(`# Soak bug scan`);
  lines.push('');
  lines.push(`- Source: \`${report.source}\``);
  lines.push(`- Format: ${report.format}`);
  lines.push(`- Mode: ${modeLabel(report.mode)}`);
  lines.push(`- Turns: ${report.turnCount}`);
  lines.push(`- Findings: ${report.findings.length} (high ${report.counts.high}, medium ${report.counts.medium}, low ${report.counts.low})`);
  if (report.warnings.length) {
    lines.push(`- Warnings: ${report.warnings.join('; ')}`);
  }
  lines.push('');
  if (!report.findings.length) {
    lines.push('No structural bugs flagged.');
    return lines.join('\n');
  }
  const grouped = group(report.findings);
  for (const sev of SEVERITY_ORDER) {
    const byClass = grouped.get(sev)!;
    if (![...byClass.values()].some((list) => list.length)) continue;
    lines.push(`## ${sev}`);
    lines.push('');
    for (const [bugClass, list] of byClass) {
      if (!list.length) continue;
      lines.push(`### ${CLASS_LABEL[bugClass as Finding['bugClass']] ?? bugClass}`);
      lines.push('');
      for (const f of list) {
        lines.push(`- **T${f.turn}** (${modeLabel(f.mode)}): ${f.summary}`);
        if (f.excerpt) lines.push(`  - ${f.excerpt}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

export function formatJsonReport(report: ScanReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
