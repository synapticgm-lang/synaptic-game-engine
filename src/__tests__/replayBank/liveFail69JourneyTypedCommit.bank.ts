/**
 * Brief 69 — offered journey chips must commit from the typed record, not label recognisers.
 * Must fail first on current 67 behaviour, then pass after typed-branch commit routing.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { mapPushOnIntent } from '../../game/rules/pushOnChoice';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { commitTravel, isJourneyUnderway, journeyPadChips, type JourneyPadChip } from '../../game/travelJourney';
import { travelEngineChip } from '../../game/rules/travelDay';
import type { EngineMode, GameState, RoadEncounter, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

type JourneySeed = {
  mode: EngineMode;
  bibleId: string;
  seed: number;
  personality: string;
};

const LITRPG_START: JourneySeed = {
  mode: 'litrpg',
  bibleId: 'summoned-pact',
  seed: 56000,
  personality: 'cold-system',
};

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

function startState(seed: JourneySeed): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw } = buildNewGameState({
    bibleId: seed.bibleId,
    characterName: 'Jax',
    seed: seed.seed,
    personality: seed.personality,
    engineMode: seed.mode,
  });
  return stampOpening(raw);
}

function labels(state: GameState): string[] {
  return state.offeredPad?.choices?.length
    ? state.offeredPad.choices
    : (state.choices ?? []);
}

function normalizeLabel(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

function actionIdForLabel(state: GameState, label: string): string | null {
  const low = normalizeLabel(label);
  const chip = (state.offeredPad?.chips ?? []).find((c) => normalizeLabel(c.label) === low);
  return chip?.actionId ?? null;
}

function firstTravelLabel(state: GameState): string | null {
  const list = labels(state);
  const byId = list.find((l) => {
    const id = actionIdForLabel(state, l);
    return !!id && /^(?:exit:|INTENT_TRAVEL_HUB\|)/i.test(id);
  });
  if (byId) return byId;
  const byText = list.find((l) => /^travel\b/i.test(l));
  return byText ?? null;
}

async function toJourney(seed: JourneySeed, settings: Settings): Promise<GameState> {
  resetWriterQueue();
  let state = startState(seed);
  for (let i = 0; i < 5; i++) {
    const travel = firstTravelLabel(state);
    if (travel) {
      state = await resolveTurnHeadless(state, settings, travel, { dryRun: false });
      expect(writerQueue.openRouterCalls).toBe(0);
      expect(isJourneyUnderway(state)).toBe(true);
      return state;
    }
    const next = labels(state)[0];
    if (!next) break;
    state = await resolveTurnHeadless(state, settings, next, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);
  }
  throw new Error(`fixture setup: no opening travel chip mode=${seed.mode} seed=${seed.seed}`);
}

function withEncounter(state: GameState, encounter: RoadEncounter): GameState {
  const j = state.journey;
  if (!j) throw new Error('fixture setup: journey missing');
  return { ...state, journey: { ...j, encounter } };
}

function mustChip(
  state: GameState,
  pred: (chip: JourneyPadChip) => boolean,
  why: string,
): JourneyPadChip {
  const chip = journeyPadChips(state).find(pred);
  if (!chip) throw new Error(`fixture setup: missing chip (${why})`);
  return chip;
}

describe('brief 69 offered journey chips commit from typed record', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: a deal meeting chip commits by typed approach (not label recognisers)', async () => {
    const settings = baseSettings();
    const journey = await toJourney(LITRPG_START, settings);
    const j = journey.journey;
    if (!j) throw new Error('fixture setup: journey missing after setup');

    const wildlife: RoadEncounter = {
      kind: 'wildlife',
      level: Math.max(1, j.areaTier ?? 1),
      stretch: Math.max(1, j.legsDone),
      dangerous: !!j.areaTier && j.areaTier >= 3,
    };
    const withMeeting = withEncounter(journey, wildlife);
    const chip = mustChip(
      withMeeting,
      (c) => c.journeyKind === 'meeting' && c.approach === 'deal',
      'meeting deal',
    );

    // This label must not trigger phrase recognisers; typed approach must still drive commit.
    expect(/^(?:walk on|keep (?:walking|going)|press on|carry on|continue (?:on|along|walking|the journey))\b/i.test(chip.label)).toBe(false);
    expect(/^(?:turn back|go back|head back)\b/i.test(chip.label)).toBe(false);
    expect(/^(?:face|fight|attack|charge|challenge)\b/i.test(chip.label)).toBe(false);
    expect(/\b(flee|run away|escape|retreat|withdraw|bolt)\b/i.test(chip.label)).toBe(false);
    expect(travelEngineChip(chip.label)).toBeNull();
    expect(mapPushOnIntent(chip.label)).toBeNull();

    const out = commitTravel(withMeeting, chip.actionId);
    expect(out.outcome).toBe('fight opened');
    expect(out.state.activeEncounter).toBeTruthy();
  });
});
