/**
 * Brief 56 — no-model random-walk engine invariants.
 * Drives resolveTurnHeadless (same resolveTurn as live) with the existing writerQueue double.
 * Default: 100 walks × 30 turns per mode. Env: SGM_RANDOM_WALK_COUNT, SGM_RANDOM_WALK_TURNS.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
import { finalSceneOptions, sceneOptionCount, isSetupOption } from '../../game/finalOptions';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { ORIGIN_QUICK_START_CHIP, originPad } from '../../game/rules/rpgOrigin';
import { CLASS_QUICK_START_CHIP, classOfferPad } from '../../game/rules/characterClass';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { isStorytellerRetryPage } from '../../game/openingWriterNotes';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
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

const MODE_BIBLES: { mode: EngineMode; bibleId: string; tabletopCreation?: boolean }[] = [
  { mode: 'litrpg', bibleId: 'summoned-pact' },
  { mode: 'rpg', bibleId: 'salt-road-heist' },
  { mode: 'dnd', bibleId: 'cursed-keep', tabletopCreation: true },
];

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
      const snap: WalkTurnSnapshot = {
        mode: modeCfg.mode,
        seed,
        turn: t,
        pickedActionId: label,
        pickedLabel: label,
        chipActionIds: beforeChipIds,
        packet: state.completedEvent ?? null,
        writerFacing: writerQueue.payloads[writerQueue.payloads.length - 1] ?? '',
        storyText: '',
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
    if (writerQueue.openRouterCalls !== 0) {
      throw new Error(`openRouterCalls=${writerQueue.openRouterCalls} (must be 0)`);
    }
    prevPacket = packetKey(packet);
  }
}

describe('replay bank random walk (brief 56)', () => {
  beforeAll(() => {
    installNodeShims();
    // Count OpenRouter hits: any fetch to openrouter increments the double's counter.
    const g = globalThis as unknown as { fetch?: typeof fetch };
    const prev = g.fetch?.bind(globalThis);
    if (prev) {
      g.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url);
        if (/openrouter\.ai/i.test(url)) writerQueue.openRouterCalls += 1;
        return prev(input as never, init);
      }) as typeof fetch;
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
    `seeded walks: ${WALKS} × ${TURNS} turns × ${MODE_BIBLES.length} modes, zero OpenRouter calls`,
    async () => {
      installNodeShims();
      resetWriterQueue();
      const started = Date.now();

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

      expect(writerQueue.openRouterCalls).toBe(0);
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
