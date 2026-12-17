/**
 * Brief 56 — no-model random-walk engine invariants.
 * Drives resolveTurnHeadless (same resolveTurn as live) with the existing writerQueue double.
 * Default: 100 walks × 30 turns per mode. Env: SGM_RANDOM_WALK_COUNT, SGM_RANDOM_WALK_TURNS.
 *
 * Brief 75 — opt-in real writer: SGM_WALK_REAL_WRITER=1 uses the live aiService.direct seam via
 * getAutoplayWriterOverride (DeepSeek FREE_WRITER_OPENROUTER_MODEL only). Default stays the double.
 * Real mode is never a CI default; it writes 75-real-prose-walk.md for a person to read.
 * Brief 76 — SGM_WALK_PROSE_OUT overrides that path; each turn also lists the model's raw reply bodies
 * and the packet's REF ENUM rows next to the rendered bubble.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
import { finalSceneOptions, sceneOptionCount, isSetupOption } from '../../game/finalOptions';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { ORIGIN_QUICK_START_CHIP, originPad } from '../../game/rules/rpgOrigin';
import { CLASS_QUICK_START_CHIP, classOfferPad } from '../../game/rules/characterClass';
import { currentVisitKey } from '../../game/npcMemory';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { pinDice } from '../../game/seededRng';
import { isStorytellerRetryPage } from '../../game/openingWriterNotes';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import {
  clearAutoplayWriterOverride,
  OPENROUTER_BASE,
  setAutoplayWriterOverride,
} from '../../game/autoplayWriter';
import { FREE_WRITER_OPENROUTER_MODEL } from '../../game/openRouterChat';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { BACKGROUNDS } from '../../game/tabletop/characterBuild';
import { creationChips, tabletopCreationPending } from '../../game/tabletop/creationFlow';
import {
  checkWalkInvariants,
  emptySlotFailures,
  formatWalkFailure,
  isSearchAction,
  packetKey,
  xpLootInProseBoundFields,
  type WalkTurnSnapshot,
} from './randomWalkInvariants';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const WALKS = Math.max(1, Number(process.env.SGM_RANDOM_WALK_COUNT ?? 100) || 100);
const TURNS = Math.max(1, Number(process.env.SGM_RANDOM_WALK_TURNS ?? 30) || 30);
const REAL_WRITER = process.env.SGM_WALK_REAL_WRITER === '1';
const REAL_PROSE_PATH =
  process.env.SGM_WALK_PROSE_OUT || 'C:\\Users\\littl\\synapticgm-run-logs\\75-real-prose-walk.md';
const RUN_KEY_FILE = 'C:\\Users\\littl\\synapticgm-run-logs\\.openrouter-run';

type RealCallLog = {
  turn: number;
  url: string;
  tokensIn: number | null;
  tokensOut: number | null;
  cost: number | null;
  /** Brief 76 — the model's own reply body (choices[0].message.content), before any game step. */
  rawBody: string | null;
};

type RealProseTurn = {
  mode: EngineMode;
  turn: number;
  picked: string;
  chips: string[];
  prose: string;
  /** Brief 76 — REF ENUM rows (`tN id kind "display"`) of the writer packet this turn. */
  refEnum: string[];
};

function refEnumRows(payload: string): string[] {
  return payload.split('\n').filter((l) => /^t\d+\s+\S+\s+\S+\s+"/.test(l));
}

const realCallLogs: RealCallLog[] = [];
const realProseTurns: RealProseTurn[] = [];

function readRunOpenRouterKey(): { present: boolean; length: number; key: string } {
  const fromEnv = (process.env.OPENROUTER_API_KEY_SYNAPTICGM_RUN ?? '').trim();
  if (fromEnv) return { present: true, length: fromEnv.length, key: fromEnv };
  const raw = readFileSync(RUN_KEY_FILE, 'utf8').trim();
  return { present: raw.length > 0, length: raw.length, key: raw };
}

async function openRouterBalanceUsd(apiKey: string): Promise<number | null> {
  const res = await fetch('https://openrouter.ai/api/v1/credits', {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    data?: { total_credits?: number; total_usage?: number };
  };
  const credits = data?.data?.total_credits;
  const usage = data?.data?.total_usage;
  if (typeof credits !== 'number' || typeof usage !== 'number') return null;
  return credits - usage;
}

function installRealWriterOverride(apiKey: string): void {
  setAutoplayWriterOverride({
    kind: 'openrouter',
    model: FREE_WRITER_OPENROUTER_MODEL,
    baseUrl: OPENROUTER_BASE,
    apiKey,
    route: 'openrouter-paid',
    note: 'Brief 75 walk real writer — DeepSeek only; no Gemini/Fireworks/Gateway.',
  });
}

/** Brief 77 — test-only SGM_WALK_MODES (comma list, e.g. `rpg`) walks those modes only. */
const WALK_MODES = (process.env.SGM_WALK_MODES ?? '')
  .split(',')
  .map((m) => m.trim().toLowerCase())
  .filter(Boolean);
const MODE_BIBLES: { mode: EngineMode; bibleId: string; tabletopCreation?: boolean }[] = [
  { mode: 'litrpg' as const, bibleId: 'summoned-pact' },
  { mode: 'rpg' as const, bibleId: 'salt-road-heist' },
  { mode: 'dnd' as const, bibleId: 'cursed-keep', tabletopCreation: true },
].filter((m) => !WALK_MODES.length || WALK_MODES.includes(m.mode));

/** Fixed origin/setup paths each mode must cover (brief 56). */
function originPathLabels(mode: EngineMode): string[] {
  if (mode === 'rpg') {
    return [ORIGIN_QUICK_START_CHIP, ...BACKGROUNDS.map((b) => `Origin: ${b.name}`)];
  }
  if (mode === 'litrpg') {
    // Class offer is seed-dependent; always cover Quick start, plus a few Choose-* if present at runtime.
    return [CLASS_QUICK_START_CHIP];
  }
  // Tabletop: Quick start on the inn-book start stage (label from creationFlow).
  return ['Quick start'];
}

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

function baseSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function offeredLabels(state: GameState): string[] {
  // Setup / origin / class / inn-book own their pads (not the 4/4/3 scene count).
  const setup =
    originPad(state) ?? classOfferPad(state) ?? (tabletopCreationPending(state) ? creationChips(state) : null);
  if (setup?.length) return setup;
  const raw = state.offeredPad?.choices?.length
    ? state.offeredPad.choices
    : (state.choices?.length ? state.choices : resolveOfferedChoices(state));
  // Brief 13 — one function owns the scene count the player sees.
  return finalSceneOptions(state, raw);
}

function chipActionIds(state: GameState, labels: string[]): string[] {
  const chips = state.offeredPad?.chips ?? [];
  const byLabel = new Map(chips.map((c) => [c.label.replace(/\s+/g, ' ').trim().toLowerCase(), c.actionId]));
  return labels
    .map((l) => byLabel.get(l.replace(/\s+/g, ' ').trim().toLowerCase()) ?? l)
    .filter(Boolean);
}

function pickLabel(labels: string[], rng: () => number, prefer?: string | null): string {
  if (prefer) {
    const hit = labels.find((l) => l.replace(/\s+/g, ' ').trim().toLowerCase() === prefer.replace(/\s+/g, ' ').trim().toLowerCase());
    if (hit) return hit;
  }
  if (!labels.length) return 'Look around';
  return labels[Math.floor(rng() * labels.length)]!;
}

function stateChanged(before: GameState, after: GameState): boolean {
  return (
    before.currentLocation !== after.currentLocation
    || (before.character?.xp ?? 0) !== (after.character?.xp ?? 0)
    || (before.character?.hp ?? 0) !== (after.character?.hp ?? 0)
    || JSON.stringify(before.quests ?? []) !== JSON.stringify(after.quests ?? [])
    || !!before.activeEncounter !== !!after.activeEncounter
    || (before.sceneFacts?.present ?? []).join('|') !== (after.sceneFacts?.present ?? []).join('|')
    || before.playPhase !== after.playPhase
    || (before.character?.origin ?? '') !== (after.character?.origin ?? '')
    || (before.character?.classId ?? '') !== (after.character?.classId ?? '')
  );
}

/**
 * Brief 68 — one owner for the chip-set-stale pairing.
 * prevChipActionIds = pad the pick was made on; chipActionIds = pad after the commit.
 * Same invariant rule; no two-picks-back compare.
 */
function staleCheckSnapshot(
  base: WalkTurnSnapshot,
  beforeChipIds: string[],
  afterChipIds: string[],
  changed: boolean,
): WalkTurnSnapshot {
  return {
    ...base,
    chipActionIds: afterChipIds,
    prevChipActionIds: beforeChipIds,
    stateChanged: changed,
  };
}

type WalkFinding = {
  mode: EngineMode;
  seed: number;
  turn: number;
  picked: string;
  check: string;
  detail?: string;
  known?: string;
};

const walkFindings: WalkFinding[] = [];

async function runOneWalk(
  modeCfg: (typeof MODE_BIBLES)[number],
  seed: number,
  forcedFirst: string | null,
): Promise<void> {
  resetWriterQueue();
  // Brief 78 D1: the vitest setup pins dice to Math.random, so fights differed run to run; each walk rolls from its seed.
  pinDice(mulberry32(seed ^ 0xd1ce5));
  const settings = baseSettings();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw } = buildNewGameState({
    bibleId: modeCfg.bibleId,
    characterName: 'Jax',
    seed,
    personality: modeCfg.mode === 'dnd' ? 'chilled-gm' : 'cold-system',
    engineMode: modeCfg.mode,
    tabletopCreation: modeCfg.tabletopCreation === true,
  });
  let state = stampOpening(raw);
  const rng = mulberry32(seed ^ 0x56a11);
  // Brief 68: no prevChipIds — chip-set-stale is same-pick (before vs after) via staleCheckSnapshot.
  // Pre-pick / retry snaps pass null (they do not evaluate chip-set-stale: stateChanged false / other fail).
  let prevPacket: string | null = null;

  for (let t = 1; t <= TURNS; t++) {
    if (state.playPhase === 'ended' || state.playPhase === 'down') break;
    const labels = offeredLabels(state);
    const setupTurn = labels.some((l) => isSetupOption(state, l));
    if (!setupTurn && labels.length) {
      const want = sceneOptionCount(modeCfg.mode);
      // Story pad: exact 4/4/3 when the scene pad is showing.
      if (!isSetupOption(state, labels[0]!) && labels.length !== want) {
        // Allow setup-only pads (origin/class) that are not scene-shaped.
        const onlySetup = labels.every((l) => isSetupOption(state, l));
        if (!onlySetup) {
          const fail = {
            check: 'option-count' as const,
            detail: `got ${labels.length} want ${want}`,
          };
          const snap: WalkTurnSnapshot = {
            mode: modeCfg.mode,
            seed,
            turn: t,
            pickedActionId: '',
            pickedLabel: '',
            chipActionIds: chipActionIds(state, labels),
            packet: null,
            writerFacing: '',
            storyText: '',
            systemLog: [],
            state,
            prevChipActionIds: null,
            prevPacketKey: prevPacket,
            stateChanged: false,
          };
          walkFindings.push({
            mode: modeCfg.mode,
            seed,
            turn: t,
            picked: '(before pick)',
            check: fail.check,
            detail: fail.detail,
          });
          throw new Error(formatWalkFailure(snap, fail));
        }
      }
    }

    const prefer = t === 1 ? forcedFirst : null;
    const label = pickLabel(labels, rng, prefer);
    const before = state;
    const beforeChipIds = chipActionIds(before, labels);
    writerQueue.payloads = [];
    writerQueue.text = '';
    state = await resolveTurnHeadless(before, settings, label, { dryRun: false });

    // Brief 55 — a broken packet paints Try again and must not be counted as a 4/4/3 miss.
    if (isStorytellerRetryPage(state) || state.pendingWriterRetry?.act) {
      const fail = { check: 'packet-action' as const, detail: 'storyteller-retry-after-pick' };
      const retryGm = [...(state.log ?? [])].reverse().find((e) => e.role === 'gm');
      if (REAL_WRITER) {
        realProseTurns.push({
          mode: modeCfg.mode,
          turn: t,
          picked: label,
          chips: offeredLabels(state),
          prose: retryGm?.content ?? '(storyteller-retry; no gm bubble)',
          refEnum: refEnumRows(writerQueue.payloads[0] ?? ''),
        });
      }
      const snap: WalkTurnSnapshot = {
        mode: modeCfg.mode,
        seed,
        turn: t,
        pickedActionId: label,
        pickedLabel: label,
        chipActionIds: beforeChipIds,
        packet: state.completedEvent ?? null,
        writerFacing: writerQueue.payloads[writerQueue.payloads.length - 1] ?? '',
        storyText: retryGm?.content ?? '',
        systemLog: [],
        state,
        prevChipActionIds: null,
        prevPacketKey: prevPacket,
        stateChanged: true,
      };
      walkFindings.push({
        mode: modeCfg.mode,
        seed,
        turn: t,
        picked: label,
        check: fail.check,
        detail: fail.detail,
      });
      throw new Error(formatWalkFailure(snap, fail));
    }

    const packet = state.completedEvent ?? null;
    const facing = writerQueue.payloads[writerQueue.payloads.length - 1] ?? '';
    const lastGm = [...(state.log ?? [])].reverse().find((e) => e.role === 'gm');
    const afterLabels = offeredLabels(state);
    const afterChipIds = chipActionIds(state, afterLabels);
    const changed = stateChanged(before, state);
    const baseSnap: WalkTurnSnapshot = {
      mode: modeCfg.mode,
      seed,
      turn: t,
      pickedActionId: packet?.actionId ?? label,
      pickedLabel: label,
      chipActionIds: afterChipIds,
      packet,
      writerFacing: facing,
      storyText: lastGm?.content ?? '',
      systemLog: lastGm?.systemLog ?? [],
      state,
      prevChipActionIds: null,
      prevPacketKey: prevPacket,
      stateChanged: changed,
    };
    // One compare per pick: before-pad vs after-pad when stateChanged (includes turn 1).
    // Dropped two-picks-back snap/staleSnap: pad at T is after of T−1, so before(T) vs before(T−1)
    // was T−1's same-pick check with T's gate. staleSnap fed no other invariant the pre-pick
    // option-count (~labels) and this after snap do not already cover.
    const snap = staleCheckSnapshot(baseSnap, beforeChipIds, afterChipIds, changed);
    if (REAL_WRITER) {
      realProseTurns.push({
        mode: modeCfg.mode,
        turn: t,
        picked: label,
        chips: afterLabels,
        prose: lastGm?.content ?? '(no gm bubble)',
        refEnum: refEnumRows(writerQueue.payloads[0] ?? ''),
      });
    }
    const fail = checkWalkInvariants(snap);
    if (fail) {
      const known =
        fail.check === 'opening-journal-as-main-end'
          ? 'C:\\Users\\littl\\synapticgm-run-logs\\56-walk-findings.md (#98 opening journal as main)'
          : undefined;
      walkFindings.push({
        mode: modeCfg.mode,
        seed,
        turn: t,
        picked: snap.pickedActionId,
        check: fail.check,
        detail: fail.detail,
        known,
      });
      throw new Error(formatWalkFailure(snap, fail));
    }
    // Double mode must never hit OpenRouter; real-writer mode is opt-in and expected to call it.
    if (!REAL_WRITER && writerQueue.openRouterCalls !== 0) {
      throw new Error(`openRouterCalls=${writerQueue.openRouterCalls} (must be 0)`);
    }
    prevPacket = packetKey(packet);
  }
}

describe('replay bank random walk (brief 56)', () => {
  beforeAll(async () => {
    installNodeShims();
    // Count OpenRouter hits: any fetch to openrouter increments the double's counter.
    // Brief 75 real mode also records usage (tokens/cost) from chat completions when present.
    const g = globalThis as unknown as { fetch?: typeof fetch };
    const prev = g.fetch?.bind(globalThis);
    if (prev) {
      g.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url);
        if (/openrouter\.ai/i.test(url)) writerQueue.openRouterCalls += 1;
        const res = await prev(input as never, init);
        if (
          REAL_WRITER
          && /openrouter\.ai\/api\/v1\/chat\/completions/i.test(url)
          && res.ok
        ) {
          const clone = res.clone();
          const data = (await clone.json().catch(() => null)) as {
            usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
            choices?: { message?: { content?: string } }[];
          } | null;
          const u = data?.usage;
          const content = data?.choices?.[0]?.message?.content;
          realCallLogs.push({
            turn: realProseTurns.length + 1,
            url: 'chat/completions',
            tokensIn: typeof u?.prompt_tokens === 'number' ? u.prompt_tokens : null,
            tokensOut: typeof u?.completion_tokens === 'number' ? u.completion_tokens : null,
            cost: typeof u?.cost === 'number' ? u.cost : null,
            rawBody: typeof content === 'string' ? content : null,
          });
        }
        return res;
      }) as typeof fetch;
    }

    if (REAL_WRITER) {
      const keyInfo = readRunOpenRouterKey();
      if (!keyInfo.present) {
        throw new Error(
          `SGM_WALK_REAL_WRITER=1 but OpenRouter key missing (env OPENROUTER_API_KEY_SYNAPTICGM_RUN or ${RUN_KEY_FILE}; checked length only).`,
        );
      }
      const balance = await openRouterBalanceUsd(keyInfo.key);
      if (balance == null) {
        throw new Error('SGM_WALK_REAL_WRITER=1: OpenRouter credits unreadable — STOP (no real walk).');
      }
      if (balance <= 5) {
        throw new Error(
          `SGM_WALK_REAL_WRITER=1: OpenRouter balance $${balance.toFixed(4)} at or under $5.00 — STOP (no real walk).`,
        );
      }
      (globalThis as unknown as { __sgm75BalanceBefore?: number }).__sgm75BalanceBefore = balance;
      installRealWriterOverride(keyInfo.key);
    }
  });

  it('hand-broken states fire each invariant', () => {
    const base = {
      mode: 'rpg' as const,
      seed: 1,
      turn: 1,
      pickedActionId: 'origin:criminal',
      pickedLabel: 'Quick start',
      chipActionIds: ['a', 'b', 'c', 'd'],
      packet: {
        turn: 1,
        actor: 'Jax',
        verb: 'chose',
        outcome: 'unchanged' as never,
        loot: [],
        xp: 0,
        witnesses: [],
        actionId: 'origin:criminal',
        location: 'Ortleholt Road',
      },
      writerFacing: 'ACTION ID: origin:criminal\nOutcome: unchanged.',
      storyText: '',
      systemLog: [],
      state: {
        engineMode: 'rpg',
        turn: 1,
        currentLocation: 'Ortleholt Road',
        character: { name: 'Jax' },
        quests: [],
        playPhase: 'play',
      } as unknown as GameState,
      prevChipActionIds: null,
      prevPacketKey: null,
      stateChanged: true,
    } satisfies WalkTurnSnapshot;

    expect(checkWalkInvariants(base)?.check).toBe('noop-outcome');

    const emptyPkt = {
      ...base.packet!,
      outcome: 'chose' as const,
      location: '',
      actionId: 'origin:criminal',
      verb: 'chose',
    };
    expect(emptySlotFailures(emptyPkt)).toContain('location');
    expect(
      checkWalkInvariants({ ...base, packet: emptyPkt })?.check,
    ).toBe('empty-slot');

    expect(
      xpLootInProseBoundFields(
        { ...base.packet!, outcome: 'chose', location: 'Ortleholt Road' },
        'You gain 25 XP.',
      ),
    ).toContain('writerFacing:you-gain-xp');

    expect(isSearchAction('object:crate:search', 'inspected')).toBe(true);
    expect(
      checkWalkInvariants({
        ...base,
        packet: {
          ...base.packet!,
          outcome: 'inspected',
          actionId: 'object:crate:search',
          verb: 'inspected',
          targetIds: [],
          factSheet: undefined,
        } as WalkTurnSnapshot['packet'],
        state: { ...base.state, currentLocation: 'Ortleholt Road' } as GameState,
      })?.check,
    ).toBe('search-found');

    const journalDone = {
      ...base,
      packet: null,
      chipActionIds: [],
      state: {
        ...base.state,
        playPhase: 'ended',
        quests: [
          {
            id: 'opening-live-journal',
            name: 'Vessa at Varleyholt Road',
            description: '',
            status: 'completed',
            type: 'main',
            revealed: true,
            objectives: [],
          },
        ],
      } as GameState,
    };
    expect(checkWalkInvariants(journalDone)?.check).toBe('opening-journal-as-main-end');

    const stale = checkWalkInvariants({
      ...base,
      packet: { ...base.packet!, outcome: 'chose' as const },
      chipActionIds: ['a', 'b', 'c', 'd'],
      prevChipActionIds: ['d', 'c', 'b', 'a'],
      stateChanged: true,
    });
    expect(stale?.check).toBe('chip-set-stale');

    const repeat = checkWalkInvariants({
      ...base,
      packet: { ...base.packet!, outcome: 'chose' as const, actionId: 'origin:criminal', verb: 'chose' },
      prevPacketKey: packetKey({
        ...base.packet!,
        outcome: 'chose' as const,
        actionId: 'origin:criminal',
        verb: 'chose',
      }),
      stateChanged: false,
      prevChipActionIds: null,
    });
    expect(repeat?.check).toBe('packet-repeat');

    // Brief 105 — a library offer shown beside the exact pad, and an unprompted offer from a class-none person.
    const offerState = {
      ...base.state,
      npcMemories: [
        {
          npcId: 'town-ada-reed',
          npcName: 'Ada Reed',
          location: 'Ortleholt Road',
          roleHint: 'guildmaster',
          disposition: 'neutral',
          facts: [],
          lastSeenTurn: 1,
          cue: { source: 'ambient', blueprintId: 'GLD-01', turn: 1, visit: currentVisitKey(base.state), state: 'offered', quest: { id: 'q-ada' } },
        },
      ],
    } as unknown as GameState;
    const scene = { ...base, packet: null, pickedActionId: 'INTENT_WAIT', pickedLabel: 'Wait', state: offerState };
    const inPad = ['a', 'b', 'c', 'quest-offer:town-ada-reed:GLD-01'];
    expect(checkWalkInvariants(scene)?.check).toBe('quest-offer-outside-pad');
    expect(checkWalkInvariants({ ...scene, chipActionIds: inPad })).toBeNull();
    const quiet = { ...offerState, npcMemories: offerState.npcMemories!.map((m) => ({ ...m, roleHint: 'child' })) };
    expect(checkWalkInvariants({ ...scene, chipActionIds: inPad, state: quiet })?.check).toBe('class-none-offer');
  });

  /**
   * Brief 68 — chip-set-stale compares the pad the pick was made on with the pad after it.
   * Before (two-picks-back): out-and-back T2 fired; turn-1 unchanged pad was skipped (prev null).
   * After (staleCheckSnapshot): out-and-back passes; same-pick / turn-1 unchanged still fire.
   */
  it('chip-set-stale same-pick pairing (brief 68)', () => {
    const base = {
      mode: 'litrpg' as const,
      seed: 1,
      turn: 2,
      pickedActionId: 'journey:turn-back',
      pickedLabel: 'Turn back',
      chipActionIds: [] as string[],
      packet: {
        turn: 2,
        actor: 'Jax',
        verb: 'traveled' as const,
        outcome: 'traveled' as const,
        loot: [],
        xp: 0,
        witnesses: [],
        actionId: 'journey:turn-back',
        location: 'the stone outline of a building that is gone',
      },
      writerFacing: 'ACTION ID: journey:turn-back',
      storyText: '',
      systemLog: [],
      state: {
        engineMode: 'litrpg',
        turn: 2,
        currentLocation: 'the stone outline of a building that is gone',
        character: { name: 'Jax' },
        quests: [],
        playPhase: 'play',
      } as unknown as GameState,
      prevChipActionIds: null as string[] | null,
      prevPacketKey: null,
      stateChanged: true,
    } satisfies WalkTurnSnapshot;

    // diag67 LitRPG 56000 pads
    const placePad = [
      'exit:sp-hub-cathedral-close:travel',
      'object:place:the stone outline of a building that is gone:search',
      'INTENT_STATUS',
      'INTENT_LOOK_AROUND',
    ];
    const roadPad = [
      'exit:the stone outline of a building that is gone:travel',
      'object:place:On the road between places:search',
      'journey:onward',
      'journey:turn-back',
    ];
    const samePad = ['a', 'b', 'c', 'd'];

    // Document the old two-picks-back misfire (T2 after == T1 before) — still fires if wired that way.
    expect(
      checkWalkInvariants({
        ...base,
        chipActionIds: placePad,
        prevChipActionIds: placePad,
        stateChanged: true,
      })?.check,
    ).toBe('chip-set-stale');

    // Same-pick out and back (T1 travel, T2 turn-back): each pick changed the pad → no fire.
    expect(
      checkWalkInvariants(staleCheckSnapshot(base, placePad, roadPad, true)),
    ).toBeNull();
    expect(
      checkWalkInvariants(staleCheckSnapshot(base, roadPad, placePad, true)),
    ).toBeNull();

    // Same pick, unchanged pad: must fire before and after (61/64 case).
    expect(
      checkWalkInvariants(staleCheckSnapshot(base, samePad, samePad, true))?.check,
    ).toBe('chip-set-stale');

    // Turn 1 unchanged pad: old pairing skipped (prev null); same-pick fires.
    expect(
      checkWalkInvariants({
        ...base,
        turn: 1,
        chipActionIds: samePad,
        prevChipActionIds: null,
        stateChanged: true,
      })?.check,
    ).toBeUndefined();
    expect(
      checkWalkInvariants(staleCheckSnapshot({ ...base, turn: 1 }, samePad, samePad, true))?.check,
    ).toBe('chip-set-stale');
  });

  it(
    REAL_WRITER
      ? `seeded walks (real writer DeepSeek): ${WALKS} × ${TURNS} turns × ${MODE_BIBLES.length} modes`
      : `seeded walks: ${WALKS} × ${TURNS} turns × ${MODE_BIBLES.length} modes, zero OpenRouter calls`,
    async () => {
      installNodeShims();
      resetWriterQueue();
      realCallLogs.length = 0;
      realProseTurns.length = 0;
      const started = Date.now();

      try {
        for (const modeCfg of MODE_BIBLES) {
          const paths = originPathLabels(modeCfg.mode);
          for (let i = 0; i < WALKS; i++) {
            const seed = 56_000 + i * 17 + (modeCfg.mode === 'rpg' ? 1 : modeCfg.mode === 'dnd' ? 2 : 0);
            const forced = i < paths.length ? paths[i]! : null;
            try {
              await runOneWalk(modeCfg, seed, forced);
            } catch (err) {
              // Re-throw after stashing findings — bank must fail (no skip, no retry).
              const msg = err instanceof Error ? err.message : String(err);
              // Attach findings summary for the PR / 56-walk-findings.md writer.
              (globalThis as unknown as { __sgm56WalkFindings?: WalkFinding[] }).__sgm56WalkFindings = [
                ...walkFindings,
              ];
              throw new Error(msg);
            }
          }
        }
      } finally {
        if (REAL_WRITER) {
          const lines = [
            '# Brief 75 real-prose walk',
            '',
            `Model: ${FREE_WRITER_OPENROUTER_MODEL}`,
            `Path: edge gm-turn NOT called; client aiService.direct via autoplay writer override.`,
            `Key source: env OPENROUTER_API_KEY_SYNAPTICGM_RUN or ${RUN_KEY_FILE} (presence/length only; key never written here).`,
            '',
          ];
          for (let i = 0; i < realProseTurns.length; i++) {
            const row = realProseTurns[i]!;
            lines.push(`## ${row.mode} turn ${row.turn}`);
            lines.push(`Picked: ${row.picked}`);
            lines.push(`Chips: ${row.chips.join(' | ') || '(none)'}`);
            lines.push('');
            lines.push(row.prose);
            lines.push('');
            lines.push('<details><summary>Raw writer bodies and REF ENUM (brief 76)</summary>');
            lines.push('');
            lines.push('```');
            lines.push(...row.refEnum);
            lines.push('```');
            const calls = realCallLogs.filter((c) => c.turn === i + 1);
            for (let k = 0; k < calls.length; k++) {
              lines.push(`Call ${k + 1} raw body:`);
              lines.push('```');
              lines.push(calls[k]!.rawBody ?? '(absent)');
              lines.push('```');
            }
            lines.push('</details>');
            lines.push('');
          }
          lines.push('## Call log (usage fields null when absent)');
          for (const c of realCallLogs) {
            lines.push(
              `- call turn≈${c.turn} tokensIn=${c.tokensIn ?? 'absent'} tokensOut=${c.tokensOut ?? 'absent'} cost=${c.cost ?? 'absent'}`,
            );
          }
          writeFileSync(REAL_PROSE_PATH, lines.join('\n'), 'utf8');
          const keyInfo = readRunOpenRouterKey();
          const after = keyInfo.present ? await openRouterBalanceUsd(keyInfo.key) : null;
          (globalThis as unknown as { __sgm75BalanceAfter?: number | null }).__sgm75BalanceAfter = after;
          (globalThis as unknown as { __sgm75RealCalls?: RealCallLog[] }).__sgm75RealCalls = [...realCallLogs];
          clearAutoplayWriterOverride();
        }
      }

      if (!REAL_WRITER) {
        expect(writerQueue.openRouterCalls).toBe(0);
      }
      const elapsed = Date.now() - started;
      // Soft budget note only — do not hide failures.
      if (elapsed > 120_000) {
        console.warn(`random walk took ${elapsed}ms (>2min); reduce with SGM_RANDOM_WALK_COUNT`);
      }
    },
    600_000,
  );
});

export function getWalkFindings(): WalkFinding[] {
  return [...walkFindings];
}
