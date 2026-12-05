/**
 * Brief 96 — free dryRun stub walk (no OpenRouter, no commitOfferedTurn workaround).
 *
 * Usage:
 *   node ./node_modules/vite-node/vite-node.mjs --config vite.config.ts scripts/stub-walk.ts -- \
 *     --mode litrpg --seed 56000 --picks "Travel toward Cathedral Close"
 *
 * Play-review seeds: LitRPG 56000 summoned-pact, RPG 56001 salt-road-heist, tabletop 56002 cursed-keep.
 * After a Travel pick, pad counts must be 4 / 4 / 3 and match the new HERE. Exit non-zero if stale or wrong count.
 */
import { sceneOptionCount } from '../src/game/finalOptions';
import { ORIGIN_QUICK_START_CHIP } from '../src/game/rules/rpgOrigin';
import { resolveTurnHeadless } from '../src/game/resolveTurn';
import type { EngineMode, GameState } from '../src/game/types';
import {
  baseSettings,
  installNodeShims,
  newLitrpg56000,
  newRpg56001,
  newWalkGame,
} from '../src/__tests__/replayBank/rpg56001Walk83v';

function usage(): never {
  console.error(
    'Usage: stub-walk --mode litrpg|rpg|dnd --seed <n> --picks "Pick A" ["Pick B" ...]\n'
      + '  Example: --mode litrpg --seed 56000 --picks "Travel toward Cathedral Close"',
  );
  process.exit(2);
}

function parseArgs(argv: string[]): { mode: EngineMode; seed: number; picks: string[] } {
  let mode: EngineMode | undefined;
  let seed: number | undefined;
  const picks: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--mode') {
      const v = argv[++i];
      if (v === 'litrpg' || v === 'rpg' || v === 'dnd' || v === 'pyoa') mode = v;
      else usage();
    } else if (a === '--seed') {
      seed = Number(argv[++i]);
      if (!Number.isFinite(seed)) usage();
    } else if (a === '--picks') {
      while (argv[i + 1] && !argv[i + 1]!.startsWith('--')) picks.push(argv[++i]!);
    } else if (a === '--help' || a === '-h') usage();
    else usage();
  }
  if (!mode || seed == null || !picks.length) usage();
  return { mode, seed, picks };
}

function bibleFor(mode: EngineMode, seed: number): { bibleId: string; engineMode: EngineMode } {
  if (mode === 'litrpg' && seed === 56000) return { bibleId: 'summoned-pact', engineMode: 'litrpg' };
  if (mode === 'rpg' && seed === 56001) return { bibleId: 'salt-road-heist', engineMode: 'rpg' };
  if (mode === 'dnd' && seed === 56002) return { bibleId: 'cursed-keep', engineMode: 'dnd' };
  if (mode === 'litrpg') return { bibleId: 'summoned-pact', engineMode: 'litrpg' };
  if (mode === 'rpg') return { bibleId: 'salt-road-heist', engineMode: 'rpg' };
  return { bibleId: 'cursed-keep', engineMode: 'dnd' };
}

function newGame(mode: EngineMode, seed: number): GameState {
  if (mode === 'litrpg' && seed === 56000) return newLitrpg56000();
  if (mode === 'rpg' && seed === 56001) return newRpg56001();
  const { bibleId, engineMode } = bibleFor(mode, seed);
  return newWalkGame(bibleId, seed, engineMode);
}

function resolvePick(state: GameState, want: string): string {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  const wantN = norm(want);
  const chips = state.offeredPad?.chips ?? [];
  const hit = chips.find((c) => norm(c.label) === wantN);
  if (hit) return hit.label;
  if (wantN === norm(ORIGIN_QUICK_START_CHIP)) return ORIGIN_QUICK_START_CHIP;
  const labels = chips.map((c) => c.label);
  throw new Error(`pick not on pad: ${JSON.stringify(want)}; have ${JSON.stringify(labels)}`);
}

function isTravelPick(label: string): boolean {
  return /^travel\b/i.test(label.trim()) || /:travel$/i.test(label.trim());
}

function padSummary(state: GameState): { here: string; turn: number; padTurn: number | null; labels: string[]; count: number } {
  const chips = state.offeredPad?.chips ?? [];
  return {
    here: (state.currentLocation ?? '').trim() || '(none)',
    turn: state.turn ?? 0,
    padTurn: state.offeredPad?.turn ?? null,
    labels: chips.map((c) => c.label),
    count: chips.length,
  };
}

async function main(): Promise<void> {
  installNodeShims();
  const { mode, seed, picks } = parseArgs(process.argv.slice(2));
  const settings = baseSettings();
  const wantCount = sceneOptionCount(mode);
  let state = newGame(mode, seed);
  let exit = 0;

  console.log(`stub-walk mode=${mode} seed=${seed} wantPad=${wantCount}`);
  {
    const open = padSummary(state);
    console.log(`T${open.turn} HERE=${open.here} padTurn=${open.padTurn} count=${open.count} [${open.labels.join(' | ')}]`);
  }

  for (const raw of picks) {
    const before = state;
    const beforeLoc = (before.currentLocation ?? '').trim();
    const beforeChipIds = (before.offeredPad?.chips ?? []).map((c) => c.actionId).slice().sort().join('|');
    const pick = resolvePick(before, raw);
    state = await resolveTurnHeadless(before, settings, pick, { dryRun: true });
    const after = padSummary(state);
    console.log(
      `pick=${JSON.stringify(pick)} → T${after.turn} HERE=${after.here} padTurn=${after.padTurn} count=${after.count} [${after.labels.join(' | ')}]`,
    );

    if (after.padTurn !== after.turn) {
      console.error(`FAIL: offeredPad.turn ${after.padTurn} !== state.turn ${after.turn} (commit skipped?)`);
      exit = 1;
    }

    if (isTravelPick(pick)) {
      const moved = after.here !== beforeLoc;
      if (!moved) {
        console.error(`FAIL: Travel did not change HERE (still ${after.here})`);
        exit = 1;
      }
      if (after.count !== wantCount) {
        console.error(`FAIL: after Travel pad count ${after.count} want ${wantCount}`);
        exit = 1;
      }
      const afterChipIds = (state.offeredPad?.chips ?? []).map((c) => c.actionId).slice().sort().join('|');
      if (moved && afterChipIds === beforeChipIds) {
        console.error('FAIL: Travel moved HERE but pad action-ids are stale (same set as before)');
        exit = 1;
      }
    }
  }

  process.exit(exit);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
