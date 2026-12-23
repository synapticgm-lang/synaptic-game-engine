/**
 * Multi-seed simulation runner. Each run starts a real New Game and walks
 * `resolveTurnHeadless` with the dry-run writer (zero OpenRouter spend).
 */
import { resolveTurnHeadless } from '../../src/game/resolveTurn';
import { mulberry32 } from '../../src/game/seededRng';
import type { GameState, Rarity } from '../../src/game/types';
import { runEngineSims } from './engineSims';
import {
  finiteOrNaN,
  isScenePad,
  labSettings,
  offeredLabels,
  pickAction,
  scenePadWant,
  startLabGame,
} from './host';
import {
  LAB_MODES,
  type BatchResult,
  type CurvePoint,
  type LabConfig,
  type LabMode,
  type ModeSummary,
  type RunResult,
  type TurnSnapshot,
} from './types';

export const DEFAULT_CONFIG: LabConfig = {
  runs: 8,
  turns: 12,
  engineSims: 300,
  seed: 1000,
  modes: [...LAB_MODES],
  outDir: 'tools/balance-lab/out',
};

function questCounts(state: GameState): { active: number; completed: number; failed: number } {
  const quests = state.quests ?? [];
  return {
    active: quests.filter((q) => q.status === 'active').length,
    completed: quests.filter((q) => q.status === 'completed').length,
    failed: quests.filter((q) => q.status === 'failed').length,
  };
}

function snapshotOf(
  state: GameState,
  picked: string,
  setup: boolean,
  padCount: number,
  padWant: number,
): TurnSnapshot {
  const q = questCounts(state);
  return {
    turn: state.turn ?? 0,
    picked,
    setup,
    padCount,
    padWant,
    hp: finiteOrNaN(state.character?.hp),
    maxHp: finiteOrNaN(state.character?.maxHp),
    mp: finiteOrNaN(state.character?.mp),
    maxMp: finiteOrNaN(state.character?.maxMp),
    xp: finiteOrNaN(state.character?.xp),
    level: finiteOrNaN(state.character?.level),
    gold: finiteOrNaN(state.gold),
    playPhase: state.playPhase ?? 'live',
    questsActive: q.active,
    questsCompleted: q.completed,
    questsFailed: q.failed,
    inventoryCount: (state.inventory ?? []).length,
  };
}

function rarityFromInventory(before: GameState, after: GameState): Partial<Record<Rarity, number>> {
  const prev = new Map((before.inventory ?? []).map((i) => [i.id, i]));
  const out: Partial<Record<Rarity, number>> = {};
  for (const item of after.inventory ?? []) {
    if (prev.has(item.id)) continue;
    out[item.rarity] = (out[item.rarity] ?? 0) + 1;
  }
  return out;
}

function mergeRarity(into: Partial<Record<Rarity, number>>, add: Partial<Record<Rarity, number>>): void {
  for (const [k, v] of Object.entries(add)) {
    const key = k as Rarity;
    into[key] = (into[key] ?? 0) + (v ?? 0);
  }
}

export async function runOne(mode: LabMode, seed: number, turns: number): Promise<RunResult> {
  const settings = labSettings();
  const rng = mulberry32(seed ^ 0x56a11);
  let state = startLabGame(mode, seed);
  const startGold = state.gold ?? 0;
  const startXp = state.character.xp ?? 0;
  const startLevel = state.character.level ?? 1;
  const startQuestIds = new Set((state.quests ?? []).filter((q) => q.status === 'active').map((q) => q.id));
  const snapshots: TurnSnapshot[] = [];
  const rarityDrops: Partial<Record<Rarity, number>> = {};
  let padViolations = 0;
  let goldSpent = 0;
  let goldGained = 0;
  let firstLevelUpTurn: number | null = null;
  let error: string | undefined;
  const questActiveSince = new Map<string, number>();
  for (const q of state.quests ?? []) {
    if (q.status === 'active') questActiveSince.set(q.id, state.turn ?? 1);
  }

  const opening = offeredLabels(state);
  snapshots.push(snapshotOf(state, '(opening)', opening.setup, opening.labels.length, scenePadWant(mode)));

  for (let t = 1; t <= turns; t++) {
    if (state.playPhase === 'ended' || state.playPhase === 'down') break;
    const pick = pickAction(state, rng);
    const want = scenePadWant(mode);
    if (isScenePad(state, pick.labels, pick.setup) && pick.labels.length !== want) {
      padViolations += 1;
    }
    const before = state;
    try {
      state = await resolveTurnHeadless(state, settings, pick.input, { dryRun: true });
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      break;
    }
    if ((state.gold ?? 0) > (before.gold ?? 0)) goldGained += (state.gold ?? 0) - (before.gold ?? 0);
    if ((state.gold ?? 0) < (before.gold ?? 0)) goldSpent += (before.gold ?? 0) - (state.gold ?? 0);
    mergeRarity(rarityDrops, rarityFromInventory(before, state));
    if ((state.character.level ?? 1) > startLevel && firstLevelUpTurn == null) {
      firstLevelUpTurn = state.turn ?? t;
    }
    for (const q of state.quests ?? []) {
      if (q.status === 'active' && !questActiveSince.has(q.id)) questActiveSince.set(q.id, state.turn ?? t);
      if (q.status !== 'active') questActiveSince.delete(q.id);
    }
    const afterPad = offeredLabels(state);
    snapshots.push(snapshotOf(state, pick.label, pick.setup, afterPad.labels.length, want));
  }

  const endQuests = state.quests ?? [];
  const accepted = endQuests.filter((q) => q.status === 'active' || q.status === 'completed' || q.status === 'failed');
  const completed = endQuests.filter((q) => q.status === 'completed');
  const failed = endQuests.filter((q) => q.status === 'failed');
  const lastTurn = state.turn ?? turns;
  let stalled = 0;
  for (const [id, since] of questActiveSince) {
    const quest = endQuests.find((q) => q.id === id);
    if (quest?.status === 'active' && lastTurn - since >= 8) stalled += 1;
  }

  return {
    mode,
    seed,
    turnsPlayed: Math.max(0, snapshots.length - 1),
    died: state.playPhase === 'down' || (state.character.hp ?? 0) <= 0,
    ended: state.playPhase === 'ended',
    startGold,
    endGold: state.gold ?? 0,
    goldGained,
    goldSpent,
    startXp,
    endXp: state.character.xp ?? 0,
    startLevel,
    endLevel: state.character.level ?? 1,
    levelUps: Math.max(0, (state.character.level ?? 1) - startLevel),
    firstLevelUpTurn,
    questsAccepted: accepted.filter((q) => !startQuestIds.has(q.id) || q.status !== 'hidden').length,
    questsCompleted: completed.length,
    questsFailed: failed.length,
    questsStalled: stalled,
    padViolations,
    snapshots,
    rarityDrops,
    ...(error ? { error } : {}),
  };
}

function mean(nums: number[]): number {
  if (!nums.length) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function summariseMode(mode: LabMode, runs: RunResult[]): ModeSummary {
  const mine = runs.filter((r) => r.mode === mode);
  const maxTurn = Math.max(0, ...mine.map((r) => r.snapshots.length - 1));
  const curves: CurvePoint[] = [];
  for (let t = 0; t <= maxTurn; t++) {
    const rows = mine.map((r) => r.snapshots[Math.min(t, r.snapshots.length - 1)]).filter(Boolean);
    const alive = rows.filter((s) => s.hp > 0 && s.playPhase !== 'down' && s.playPhase !== 'ended');
    curves.push({
      turn: t,
      meanHp: mean(rows.map((s) => s.hp)),
      meanMp: mean(rows.map((s) => s.mp)),
      meanXp: mean(rows.map((s) => s.xp)),
      meanGold: mean(rows.map((s) => s.gold)),
      survival: rows.length ? alive.length / rows.length : 0,
    });
  }
  const rarity: Record<string, number> = {};
  for (const run of mine) {
    for (const [k, v] of Object.entries(run.rarityDrops)) {
      rarity[k] = (rarity[k] ?? 0) + (v ?? 0);
    }
  }
  const deaths = mine.filter((r) => r.died).length;
  return {
    mode,
    runs: mine.length,
    deaths,
    deathRate: mine.length ? deaths / mine.length : 0,
    meanEndHp: mean(mine.map((r) => r.snapshots.at(-1)?.hp ?? 0)),
    meanEndXp: mean(mine.map((r) => r.endXp)),
    meanEndGold: mean(mine.map((r) => r.endGold)),
    meanLevelUps: mean(mine.map((r) => r.levelUps)),
    meanPadViolations: mean(mine.map((r) => r.padViolations)),
    questAcceptRate: mine.length ? mine.filter((r) => r.questsAccepted > 0).length / mine.length : 0,
    questCompleteRate: mine.length ? mine.filter((r) => r.questsCompleted > 0).length / mine.length : 0,
    questStallRate: mine.length ? mine.filter((r) => r.questsStalled > 0).length / mine.length : 0,
    curves,
    rarity,
  };
}

export async function runBatch(partial: Partial<LabConfig> = {}): Promise<BatchResult> {
  const config: LabConfig = { ...DEFAULT_CONFIG, ...partial, modes: partial.modes ?? DEFAULT_CONFIG.modes };
  const startedAt = new Date().toISOString();
  const runs: RunResult[] = [];
  for (const mode of config.modes) {
    for (let i = 0; i < config.runs; i++) {
      const seed = (config.seed + i) >>> 0;
      const run = await runOne(mode, seed, config.turns);
      runs.push(run);
      console.log(
        `${mode} seed ${seed}: turns ${run.turnsPlayed} xp ${run.endXp} gold ${run.endGold} padViol ${run.padViolations}${run.error ? ` error ${run.error}` : ''}`,
      );
    }
  }
  const engine = runEngineSims({ sims: config.engineSims, seed: config.seed, modes: config.modes });
  return {
    config,
    startedAt,
    finishedAt: new Date().toISOString(),
    runs,
    modes: config.modes.map((mode) => summariseMode(mode, runs)),
    engine,
  };
}

/** Fingerprint used by the determinism test: same seed must reprint the same metrics. */
export function runFingerprint(run: RunResult): string {
  return JSON.stringify({
    mode: run.mode,
    seed: run.seed,
    turnsPlayed: run.turnsPlayed,
    died: run.died,
    endGold: run.endGold,
    endXp: run.endXp,
    endLevel: run.endLevel,
    padViolations: run.padViolations,
    picks: run.snapshots.map((s) => s.picked),
    hp: run.snapshots.map((s) => s.hp),
    xp: run.snapshots.map((s) => s.xp),
    gold: run.snapshots.map((s) => s.gold),
    pads: run.snapshots.map((s) => s.padCount),
  });
}
