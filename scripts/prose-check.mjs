#!/usr/bin/env node
/**
 * npm run prose:check — offline structural + fact flags on tapes only.
 *
 * Wraps scripts/factCheck.mjs (same engineFactPatterns import). Does not copy
 * patterns, does not edit engineFactGate / engineFactPatterns, never starts a
 * live game or calls OpenRouter (HISTORY H9/H10: offline tapes, no live scrub).
 *
 * Usage:
 *   node scripts/prose-check.mjs [run-folder-with-turns.jsonl]
 *   node scripts/prose-check.mjs --live-checks [dir]
 *
 * If no turns.jsonl run is given / found, scans recorded live-check markdown
 * under C:\\Users\\littl\\synapticgm-live-checks (flag-only).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeTurnRow } from './factCheck.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_LIVE = 'C:\\Users\\littl\\synapticgm-live-checks';
const AI_RUNS = join(ROOT, 'scripts/ai-player-browser/runs');

const SKIPPED = [];

function parseArgs(argv) {
  const a = { run: '', liveChecks: '', out: '' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--live-checks') a.liveChecks = argv[i + 1] && !argv[i + 1].startsWith('-') ? argv[++i] : DEFAULT_LIVE;
    else if (argv[i] === '--out') a.out = argv[++i];
    else if (!a.run) a.run = argv[i];
  }
  return a;
}

function findTurnsJsonl(dir) {
  const direct = join(dir, 'turns.jsonl');
  if (existsSync(direct)) return direct;
  if (!existsSync(dir)) return '';
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    if (!name.isDirectory()) continue;
    const nested = join(dir, name.name, 'turns.jsonl');
    if (existsSync(nested)) return nested;
  }
  return '';
}

function latestRunWithTurns() {
  if (!existsSync(AI_RUNS)) return '';
  const dirs = readdirSync(AI_RUNS, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .reverse();
  for (const name of dirs) {
    const dir = join(AI_RUNS, name);
    if (findTurnsJsonl(dir)) return dir;
  }
  return '';
}

function runFactCheck(runDir, outDir) {
  const args = [join(ROOT, 'scripts/factCheck.mjs'), runDir];
  if (outDir) args.push('--out', outDir);
  const r = spawnSync(process.execPath, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    status: r.status ?? 1,
    stdout: r.stdout || '',
    stderr: r.stderr || '',
  };
}

/** Structural detectors on one turn page (flag, never rewrite). */
export function structuralFlagsForTurn(turn, modeHint = '') {
  const flags = [];
  const prose = String(turn.gmProse ?? turn.gmText ?? '').trim();
  const pick = String(turn.pick ?? turn.playerInput ?? '').trim();
  const options = Array.isArray(turn.options) ? turn.options : [];
  const optionCount = turn.optionCount ?? options.length;
  const mode = String(turn.mode ?? modeHint ?? '').toLowerCase();

  const expectChips = mode.includes('table') ? 3 : mode.includes('rpg') || mode.includes('litrpg') || mode.includes('lit') ? 4 : 0;
  if (expectChips && optionCount && optionCount !== expectChips) {
    // Setup / origin rows often have other counts; only flag scene-looking 4/4/3 misses when count is 1..8 and not Try again-only
    if (!(optionCount === 1 && options[0] === 'Try again') && optionCount <= 8) {
      flags.push({ kind: 'chip-count', quote: `Options (${optionCount})`, missing: `expected ${expectChips} for ${mode || 'mode'}` });
    }
  }

  if (pick && prose && !prose.toLowerCase().includes(pick.toLowerCase().slice(0, Math.min(24, pick.length)))) {
    // Chosen action's line on its page: prefer option label present in options list as presence check on the pad page;
    // for GM page, require pick not to be the only signal — flag if options listed and pick not among them
    if (options.length && !options.some((o) => o === pick || o.toLowerCase() === pick.toLowerCase())) {
      flags.push({ kind: 'pick-not-on-pad', quote: pick, missing: 'chosen action not in Options list' });
    }
  }

  if (/@@|@t\d*\b|<system>/i.test(prose)) {
    flags.push({ kind: 'raw-token', quote: prose.slice(0, 80), missing: 'raw @@ / @t / <system>' });
  }

  const proseLines = prose.split(/\n/).map((l) => l.trim()).filter(Boolean);
  if (!prose) flags.push({ kind: 'empty-page', quote: '', missing: 'empty GM prose' });
  else if (proseLines.length <= 1 && prose.length < 80) {
    flags.push({ kind: 'one-line-page', quote: prose.slice(0, 80), missing: 'empty or one-line page' });
  }

  if (/,\./.test(prose)) flags.push({ kind: 'residue', quote: ',.', missing: 'comma-period residue' });
  if (/\.\s+and\b/i.test(prose) && /\.\s+and\s+[a-z]/.test(prose)) {
    // ". and" mid-sentence residue (lowercase after)
    flags.push({ kind: 'residue', quote: '. and', missing: '. and residue' });
  }

  // nothing-changed when outcome changed — needs packet fields
  if (turn.outcomeChanged === true && /\bnothing changed\b/i.test(prose)) {
    flags.push({ kind: 'nothing-changed', quote: 'nothing changed', missing: 'packet outcome changed' });
  } else if (turn.outcomeChanged == null && turn.engineResult == null) {
    if (!SKIPPED.includes('nothing-changed-without-packet')) {
      SKIPPED.push('nothing-changed-without-packet');
    }
  }

  // Nested speech-tag quotes: "Sefa said, 'If you want..."
  if (/["“][^"”]{0,40}\b(?:said|says|asked|asks|replied|replies)\s*,\s*['‘]/i.test(prose)) {
    flags.push({ kind: 'nested-speech-tag', quote: prose.slice(0, 80), missing: 'speech attribution inside quotation marks' });
  }

  // Place name glued onto an NPC name: "Greyhollow Inn Sefa Sallow stopped"
  if (/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3}\s+(?:Inn|Gate|Close|Hall|Wall|Road|Camp|Market))\s+([A-Z][a-z]+\s+[A-Z][a-z]+)\b/.test(prose)) {
    flags.push({ kind: 'place-npc-splice', quote: prose.slice(0, 80), missing: 'place name concatenated with a person name' });
  }

  // Location used as an actor: "Greyhollow Inn crouched..."
  const placeNames = [
    turn.placeAfter,
    turn.placeBefore,
    turn.place,
    turn.location,
    turn.origin,
    turn.destination,
    ...(Array.isArray(turn.places) ? turn.places : []),
    ...(Array.isArray(turn.nearbyPlaces) ? turn.nearbyPlaces : []),
  ].map((p) => String(p ?? '').trim()).filter((p, i, arr) => p.length >= 3 && arr.indexOf(p) === i);
  for (const placeName of placeNames) {
    if (new RegExp(`\\b${placeName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(?:crouched|walked|ran|stood|looked|said|says)\\b`).test(prose)) {
      flags.push({ kind: 'location-as-actor', quote: prose.slice(0, 80), missing: 'place name used as the actor' });
      break;
    }
  }

  // Item used as a body: "foot of the Worn Iron Shortsword"
  if (/\b(?:foot|feet|hand|hands|eyes|fingers)\s+of\s+the\s+[A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*){0,4}\b/.test(prose)) {
    flags.push({ kind: 'item-as-anatomy', quote: prose.slice(0, 80), missing: 'item token used as a body part' });
  }

  // Present-tense third-person drift outside quotes
  const unquoted = prose.replace(/["“][^"”]*["”]/g, ' ');
  if (/\b(?:Jax|He|She|They)\s+(?:keeps|stands|walks|looks|waits|turns)\b/.test(unquoted)) {
    flags.push({ kind: 'present-tense-drift', quote: unquoted.slice(0, 80), missing: 'present-tense narration' });
  }

  // Mid-quote stranded
  const quotes = prose.match(/["“]/g) || [];
  if (quotes.length % 2 === 1) {
    flags.push({ kind: 'stranded-quote', quote: prose.slice(0, 60), missing: 'odd quote count' });
  }

  // Wait line not readable English
  if (/^wait\b/i.test(pick) || /\bwait\b/i.test(pick)) {
    const waitLine = proseLines.find((l) => /\bwait\b/i.test(l)) || '';
    if (waitLine && !/[a-zA-Z]{3,}/.test(waitLine.replace(/\bwait\b/ig, ''))) {
      flags.push({ kind: 'wait-unreadable', quote: waitLine.slice(0, 80), missing: 'Wait line not readable English' });
    }
  }

  // Second place left on same page after repair — needs place fields
  if (turn.placeBefore && turn.placeAfter && turn.placeBefore !== turn.placeAfter && prose) {
    const a = String(turn.placeBefore);
    const b = String(turn.placeAfter);
    if (prose.includes(a) && prose.includes(b)) {
      flags.push({ kind: 'two-places', quote: `${a} / ${b}`, missing: 'both places on same page after move' });
    }
  } else if (!SKIPPED.includes('two-places-without-place-fields')) {
    SKIPPED.push('two-places-without-place-fields');
  }

  return flags;
}

/** Map Saturday / brief-75 heading labels onto chip-count modes (dnd → tabletop = 3). */
function modeFromHeadingLabel(label) {
  const raw = String(label || '').toLowerCase().trim();
  if (!raw) return '';
  if (raw === 'dnd' || raw.includes('table')) return 'tabletop';
  return raw;
}

/**
 * Parse recorded live-check markdown (brief live reports) and Saturday / brief-75 walks.
 * Live-check: `## Turn N` + `**Options (N):**` / `**Pick:**` / `**GM prose:**`.
 * Saturday: `## litrpg|rpg|dnd turn N` + `Picked:` / `Chips:` + prose until `<details` or next `##`.
 */
export function parseLiveCheckMarkdown(text, file) {
  const fileMode = (text.match(/\*\*Mode:\*\*\s*(\S+)/i) || [])[1] || '';
  const turns = [];

  // Canonical live-check blocks
  const liveBlocks = text.split(/\n## Turn\s+/i).slice(1);
  for (const block of liveBlocks) {
    const turnNum = Number((block.match(/^(\d+)/) || [])[1] || 0);
    const optLine = (block.match(/\*\*Options\s*\((\d+)\):\*\*\s*([^\n]*)/) || []);
    const optionCount = Number(optLine[1] || 0);
    const options = (optLine[2] || '').split('|').map((s) => s.trim()).filter(Boolean);
    const pick = ((block.match(/\*\*Pick:\*\*\s*([^\n]+)/) || [])[1] || '').trim();
    const proseMatch = block.match(/\*\*GM prose:\*\*\s*\n+([\s\S]*?)(?=\n\(|\n## |\n\*\*|$)/);
    const gmProse = (proseMatch?.[1] || '').trim();
    const place = ((block.match(/Place after pick:\s*([^.\n]+)/i) || [])[1] || '').trim();
    turns.push({
      turn: turnNum,
      mode: fileMode,
      options,
      optionCount,
      pick,
      gmProse,
      placeAfter: place,
      file,
    });
  }

  // Saturday / brief-75 walks (only when no canonical Turn blocks matched)
  if (!turns.length) {
    const walkRe = /(?:^|\n)##\s+(litrpg|rpg|dnd|tabletop)\s+turn\s+(\d+)\b/gi;
    const matches = [...text.matchAll(walkRe)];
    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      const start = m.index + m[0].length;
      const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
      const block = text.slice(start, end);
      const turnNum = Number(m[2] || 0);
      const mode = modeFromHeadingLabel(m[1]) || fileMode;
      const pick = ((block.match(/^Picked:\s*([^\n]+)/m) || [])[1] || '').trim();
      const chipsLine = ((block.match(/^Chips:\s*([^\n]+)/m) || [])[1] || '').trim();
      const options = chipsLine.split('|').map((s) => s.trim()).filter(Boolean);
      const afterChips = block.replace(/^[\s\S]*?^Chips:\s*[^\n]*\n+/m, '');
      const gmProse = afterChips.split(/<details\b/i)[0].replace(/\n##[\s\S]*$/, '').trim();
      turns.push({
        turn: turnNum,
        mode,
        options,
        optionCount: options.length,
        pick,
        gmProse,
        placeAfter: '',
        file,
      });
    }
  }

  const mode = fileMode || turns[0]?.mode || '';
  return { mode, turns };
}

function checkLiveChecksDir(dir) {
  const files = readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  const reports = [];
  for (const f of files) {
    const text = readFileSync(join(dir, f), 'utf8');
    const { mode, turns } = parseLiveCheckMarkdown(text, f);
    const perTurn = turns.map((t) => ({
      turn: t.turn,
      pick: t.pick,
      flags: structuralFlagsForTurn(t, mode),
    }));
    reports.push({
      file: f,
      mode,
      turns: turns.length,
      flags: perTurn.reduce((n, t) => n + t.flags.length, 0),
      perTurn: perTurn.filter((t) => t.flags.length),
    });
  }
  return reports;
}

function structuralFromTurnsJsonl(runDir) {
  const tj = findTurnsJsonl(runDir);
  if (!tj) return null;
  const bibleDir = dirname(tj);
  const rows = readFileSync(tj, 'utf8').trim().split('\n').filter(Boolean).map((l) => normalizeTurnRow(JSON.parse(l)));
  const mode = '';
  const perTurn = [];
  for (const row of rows) {
    const options = row.choices || row.options || [];
    const turn = {
      gmText: row.gmText,
      pick: row.playerInput,
      playerInput: row.playerInput,
      options,
      optionCount: options.length,
      mode,
      outcomeChanged: row.outcomeChanged,
      engineResult: row.engineResult,
      placeBefore: row.locationBefore || row.prevLocation,
      placeAfter: row.location,
    };
    perTurn.push({ turn: row.turn, pick: row.playerInput, flags: structuralFlagsForTurn(turn, mode) });
  }
  return { run: basename(runDir), bible: basename(bibleDir), perTurn, flags: perTurn.reduce((n, t) => n + t.flags.length, 0) };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  SKIPPED.length = 0;
  const outDir = args.out ? resolve(args.out) : '';
  if (outDir) mkdirSync(outDir, { recursive: true });

  const summary = { factCheck: null, structural: null, liveChecks: null, skipped: [] };

  let runDir = args.run ? resolve(args.run) : '';
  if (!runDir) runDir = latestRunWithTurns();

  if (runDir && findTurnsJsonl(runDir)) {
    console.log(`prose:check factCheck on ${runDir}`);
    const fcOut = outDir || join(runDir, 'prose-check-out');
    mkdirSync(fcOut, { recursive: true });
    // factCheck expects the folder that contains turns.jsonl
    const tj = findTurnsJsonl(runDir);
    const factDir = dirname(tj);
    const fc = runFactCheck(factDir, fcOut);
    summary.factCheck = { dir: factDir, status: fc.status, stdout: fc.stdout.trim(), stderr: fc.stderr.trim() };
    console.log(fc.stdout.trim() || fc.stderr.trim());

    summary.structural = structuralFromTurnsJsonl(runDir);
    if (summary.structural) {
      console.log(`structural flags on turns.jsonl: ${summary.structural.flags}`);
    }
  } else {
    console.log('prose:check: no turns.jsonl run resolved; skipping factCheck');
    if (!SKIPPED.includes('factCheck-no-turns-jsonl')) SKIPPED.push('factCheck-no-turns-jsonl');
  }

  const liveDir = args.liveChecks || (!runDir || !findTurnsJsonl(runDir) ? DEFAULT_LIVE : '');
  if (liveDir && existsSync(liveDir)) {
    console.log(`prose:check live-checks ${liveDir}`);
    summary.liveChecks = checkLiveChecksDir(liveDir);
    const totalFlags = summary.liveChecks.reduce((n, r) => n + r.flags, 0);
    console.log(`live-checks files=${summary.liveChecks.length} flags=${totalFlags}`);
  } else if (!existsSync(DEFAULT_LIVE)) {
    SKIPPED.push('live-checks-dir-missing');
  }

  // Detectors that need a live game / richer tape
  for (const name of ['repair-second-place-live-only']) {
    /* reserved */
  }
  summary.skipped = [...new Set(SKIPPED)];
  if (summary.skipped.length) {
    console.log(`skipped detectors: ${summary.skipped.join(', ')}`);
  }

  if (outDir) {
    writeFileSync(join(outDir, 'prose-check.json'), JSON.stringify(summary, null, 2));
  }

  const hardError = summary.factCheck && summary.factCheck.status !== 0 && summary.factCheck.status !== null;
  // factCheck exits 0 normally; treat spawn failure as error
  if (hardError && summary.factCheck.status > 1) process.exit(summary.factCheck.status);
  console.log('prose:check done (flag-only)');
  process.exit(0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
