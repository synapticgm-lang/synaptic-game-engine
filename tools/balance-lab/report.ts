/**
 * Self-contained HTML dashboard (inline SVG, no CDN) plus a UK English summary.
 */
import type { Anomaly, BatchResult, CurvePoint, ModeSummary } from './types';
import { MODE_LABEL } from './types';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function polyline(points: CurvePoint[], key: keyof CurvePoint, width: number, height: number, maxY: number): string {
  if (!points.length) return '';
  const maxX = Math.max(1, points.length - 1);
  return points
    .map((p, i) => {
      const x = (i / maxX) * width;
      const y = height - (Math.max(0, Number(p[key]) || 0) / Math.max(1, maxY)) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function lineChart(title: string, series: Array<{ label: string; color: string; points: CurvePoint[]; key: keyof CurvePoint }>): string {
  const width = 520;
  const height = 160;
  const maxY = Math.max(
    1,
    ...series.flatMap((s) => s.points.map((p) => Number(p[s.key]) || 0)),
  );
  const paths = series
    .map((s) => `<polyline fill="none" stroke="${s.color}" stroke-width="2" points="${polyline(s.points, s.key, width, height, maxY)}" />`)
    .join('');
  const legend = series.map((s) => `<span style="color:${s.color}">${esc(s.label)}</span>`).join(' · ');
  return `<figure class="chart"><figcaption>${esc(title)} <small>${legend}</small></figcaption>
<svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="${esc(title)}">${paths}</svg>
</figure>`;
}

function barChart(title: string, rows: Array<{ label: string; value: number }>): string {
  const width = 520;
  const height = 160;
  const max = Math.max(1, ...rows.map((r) => r.value));
  const bw = rows.length ? width / rows.length : width;
  const bars = rows
    .map((r, i) => {
      const h = (r.value / max) * (height - 20);
      const x = i * bw + 8;
      const y = height - h;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(4, bw - 16).toFixed(1)}" height="${h.toFixed(1)}" fill="#3b6ea5" />
<text x="${(x + (bw - 16) / 2).toFixed(1)}" y="${height - 2}" font-size="10" text-anchor="middle">${esc(r.label)}</text>`;
    })
    .join('');
  return `<figure class="chart"><figcaption>${esc(title)}</figcaption>
<svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="${esc(title)}">${bars}</svg>
</figure>`;
}

function modeBlock(summary: ModeSummary, batch: BatchResult): string {
  const combat = batch.engine.combat.find((c) => c.mode === summary.mode);
  const economy = batch.engine.economy.find((c) => c.mode === summary.mode);
  const rarityRows = Object.entries({ ...summary.rarity, ...(combat?.rarity ?? {}) }).map(([label, value]) => ({
    label,
    value: Number(value) || 0,
  }));
  return `<section>
<h2>${esc(MODE_LABEL[summary.mode])}</h2>
<p>${summary.runs} runs · death rate ${(summary.deathRate * 100).toFixed(1)}% · mean end HP ${summary.meanEndHp.toFixed(1)} · mean XP ${summary.meanEndXp.toFixed(1)} · mean gold ${summary.meanEndGold.toFixed(1)} · mean level-ups ${summary.meanLevelUps.toFixed(2)}</p>
<p>Quest accept ${(summary.questAcceptRate * 100).toFixed(0)}% · complete ${(summary.questCompleteRate * 100).toFixed(0)}% · stall ${(summary.questStallRate * 100).toFixed(0)}% · mean pad violations ${summary.meanPadViolations.toFixed(2)}</p>
${combat ? `<p>Engine fights: win rate ${(combat.winRate * 100).toFixed(1)}% · mean rounds ${combat.meanRounds.toFixed(1)} · mean damage taken ${combat.meanDamageTaken.toFixed(1)}</p>` : ''}
${economy ? `<p>Shop trials: start gold ${economy.meanStartGold.toFixed(1)} → end ${economy.meanEndGold.toFixed(1)} · buys ${economy.buys} · sells ${economy.sells} · failed buys ${economy.failedBuys}</p>` : ''}
${lineChart('HP / XP / gold by turn', [
    { label: 'HP', color: '#b23a48', points: summary.curves, key: 'meanHp' },
    { label: 'XP', color: '#2a9d8f', points: summary.curves, key: 'meanXp' },
    { label: 'Gold', color: '#c9a227', points: summary.curves, key: 'meanGold' },
  ])}
${lineChart('Survival share', [{ label: 'Survival', color: '#264653', points: summary.curves, key: 'survival' }])}
${barChart('Rarity histogram', rarityRows.length ? rarityRows : [{ label: 'none', value: 0 }])}
</section>`;
}

export function renderHtmlReport(batch: BatchResult, anomalies: Anomaly[]): string {
  const rows = anomalies
    .map((a) => `<tr><td>${esc(a.severity)}</td><td>${esc(a.kind)}</td><td>${esc(String(a.mode))}</td><td>${a.seed ?? ''}</td><td>${a.turn ?? ''}</td><td>${esc(a.message)}</td></tr>`)
    .join('');
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8" />
<title>SynapticGM balance report</title>
<style>
body { font-family: Georgia, serif; margin: 24px; color: #1b1b1b; background: #f7f4ee; }
h1,h2 { font-family: Palatino, Georgia, serif; }
.chart { background: #fff; border: 1px solid #ddd; padding: 8px 12px; margin: 12px 0; }
table { border-collapse: collapse; width: 100%; background: #fff; }
th, td { border: 1px solid #ccc; padding: 6px 8px; text-align: left; font-size: 14px; }
small { color: #555; font-weight: normal; }
</style>
</head>
<body>
<h1>SynapticGM Monte Carlo balance report</h1>
<p>Offline engine run. ${batch.config.runs} seeds × ${batch.config.turns} turns × ${batch.config.modes.length} modes, plus ${batch.config.engineSims} engine sims per mode. OpenRouter spend: £0.00.</p>
<p>Started ${esc(batch.startedAt)} · finished ${esc(batch.finishedAt)} · base seed ${batch.config.seed}</p>
${batch.modes.map((m) => modeBlock(m, batch)).join('\n')}
<h2>Anomalies</h2>
${anomalies.length ? `<table><thead><tr><th>Severity</th><th>Kind</th><th>Mode</th><th>Seed</th><th>Turn</th><th>Detail</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>No anomalies flagged on this batch.</p>'}
</body>
</html>`;
}

function pct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

export function renderMarkdownSummary(batch: BatchResult, anomalies: Anomaly[]): string {
  const lines: string[] = [
    '# SynapticGM balance summary',
    '',
    `This offline lab ran ${batch.config.runs} seeded games per mode for ${batch.config.turns} turns, plus ${batch.config.engineSims} engine-level fight and shop trials per mode. No OpenRouter calls were made.`,
    '',
    '## Mode findings',
    '',
  ];
  for (const mode of batch.modes) {
    const combat = batch.engine.combat.find((c) => c.mode === mode.mode);
    const economy = batch.engine.economy.find((c) => c.mode === mode.mode);
    lines.push(`### ${MODE_LABEL[mode.mode]}`);
    lines.push('');
    lines.push(`- Death rate ${pct(mode.deathRate)} across ${mode.runs} runs.`);
    lines.push(`- Mean end HP ${mode.meanEndHp.toFixed(1)}, mean XP ${mode.meanEndXp.toFixed(1)}, mean gold ${mode.meanEndGold.toFixed(1)}, mean level-ups ${mode.meanLevelUps.toFixed(2)}.`);
    lines.push(`- Quests: accept ${pct(mode.questAcceptRate)}, complete ${pct(mode.questCompleteRate)}, stall ${pct(mode.questStallRate)}.`);
    lines.push(`- Mean pad-count violations per run: ${mode.meanPadViolations.toFixed(2)}.`);
    if (combat) {
      lines.push(`- Early engine fights: win rate ${pct(combat.winRate)}, mean rounds ${combat.meanRounds.toFixed(1)}, mean damage taken ${combat.meanDamageTaken.toFixed(1)}.`);
    }
    if (economy) {
      lines.push(`- Shop loop: mean gold ${economy.meanStartGold.toFixed(1)} → ${economy.meanEndGold.toFixed(1)}; ${economy.buys} buys, ${economy.sells} sells, ${economy.failedBuys} failed buys.`);
    }
    lines.push('');
  }
  lines.push('## Anomalies');
  lines.push('');
  if (!anomalies.length) {
    lines.push('No anomalies were flagged on this batch.');
  } else {
    const high = anomalies.filter((a) => a.severity === 'high').length;
    lines.push(`${anomalies.length} warnings (${high} high). Replay a row with the named seed and mode.`);
    lines.push('');
    for (const a of anomalies.slice(0, 40)) {
      lines.push(`- **${a.kind}** (${a.severity}) · ${a.mode} · seed ${a.seed ?? '—'} · turn ${a.turn ?? '—'}: ${a.message}`);
    }
    if (anomalies.length > 40) lines.push(`- …and ${anomalies.length - 40} more in the HTML table.`);
  }
  lines.push('');
  lines.push('These counts are a sanity check on the engine maths. They are not a substitute for a person reading a live game.');
  lines.push('');
  return lines.join('\n');
}
