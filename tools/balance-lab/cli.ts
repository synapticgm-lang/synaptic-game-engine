/**
 * npm run balance:lab -- [--runs 8] [--turns 12] [--engine-sims 300] [--seed 1000] [--mode litrpg]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { detectAnomalies } from './anomalies';
import { installNodeShims } from './host';
import { renderHtmlReport, renderMarkdownSummary } from './report';
import { DEFAULT_CONFIG, runBatch } from './runner';
import { LAB_MODES, type LabMode } from './types';

function parseArgs(argv: string[]) {
  const cfg = { ...DEFAULT_CONFIG, modes: [...DEFAULT_CONFIG.modes] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const next = () => argv[++i];
    if (a === '--runs') cfg.runs = Math.max(1, Number(next()) || cfg.runs);
    else if (a === '--turns') cfg.turns = Math.max(1, Number(next()) || cfg.turns);
    else if (a === '--engine-sims') cfg.engineSims = Math.max(1, Number(next()) || cfg.engineSims);
    else if (a === '--seed') cfg.seed = Number(next()) || cfg.seed;
    else if (a === '--out') cfg.outDir = next() || cfg.outDir;
    else if (a === '--mode') {
      const m = next() as LabMode;
      if (!LAB_MODES.includes(m)) throw new Error(`unknown mode ${m}`);
      cfg.modes = [m];
    } else if (a === '--help' || a === '-h') {
      console.log('balance:lab --runs N --turns N --engine-sims N --seed N --mode litrpg|rpg|dnd --out DIR');
      process.exit(0);
    }
  }
  return cfg;
}

const cfg = parseArgs(process.argv.slice(2));
installNodeShims();
const batch = await runBatch(cfg);
const anomalies = detectAnomalies(batch);
const outDir = resolve(cfg.outDir);
mkdirSync(outDir, { recursive: true });
const htmlPath = resolve(outDir, 'balance-report.html');
const mdPath = resolve(outDir, 'balance-summary.md');
const jsonPath = resolve(outDir, 'balance-batch.json');
writeFileSync(htmlPath, renderHtmlReport(batch, anomalies));
writeFileSync(mdPath, renderMarkdownSummary(batch, anomalies));
writeFileSync(jsonPath, JSON.stringify({ batch, anomalies }, null, 2));
console.log(`Wrote ${htmlPath}`);
console.log(`Wrote ${mdPath}`);
console.log(`Runs ${batch.runs.length} · anomalies ${anomalies.length} · OpenRouter £0.00`);
for (const mode of batch.modes) {
  const combat = batch.engine.combat.find((c) => c.mode === mode.mode);
  console.log(
    `${mode.mode}: death ${mode.deathRate.toFixed(2)} xp ${mode.meanEndXp.toFixed(1)} gold ${mode.meanEndGold.toFixed(1)} padViol ${mode.meanPadViolations.toFixed(2)} fightWin ${combat ? combat.winRate.toFixed(2) : 'n/a'}`,
  );
}
