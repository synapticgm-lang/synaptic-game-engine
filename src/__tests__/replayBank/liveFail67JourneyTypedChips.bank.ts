/**
 * Brief 67 — journey pads are typed at source; no label→id regex.
 * Must fail before the journey typed-chip source fix (meeting Talk verb maps to traveled),
 * then pass after: source-built ids, typed meeting verb, and id pick commits like label pick.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { verbFromActionId } from '../../game/completedEventPacket';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { commitTravel, isJourneyUnderway, journeyPadChips, rollRoadEncounter, type StretchContext } from '../../game/travelJourney';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

type JourneySeed = {
  mode: EngineMode;
  bibleId: string;
  seed: number;
  personality: string;
};

const JOURNEY_STARTS: JourneySeed[] = [
  { mode: 'litrpg', bibleId: 'summoned-pact', seed: 56000, personality: 'cold-system' },
  { mode: 'rpg', bibleId: 'salt-road-heist', seed: 56001, personality: 'cold-system' },
];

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
    tabletopCreation: seed.mode === 'dnd',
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

async function findTalkMeetingState(seed: JourneySeed, settings: Settings): Promise<{
  state: GameState;
  talk: { label: string; actionId: string };
}> {
  const state = await toJourney(seed, settings);
  const j = state.journey;
  if (!j) throw new Error('fixture setup: journey missing');
  const ctx: StretchContext = {
    terrain: j.terrain,
    haunted: !!j.haunted,
    areaTier: Math.max(1, j.areaTier ?? 1),
    stretch: Math.max(1, j.legsDone),
    legsTotal: Math.max(2, j.legsTotal),
    quietStretches: j.quietStretches ?? 0,
  };
  let encounter = null;
  for (let i = 0; i <= 100; i++) {
    const kindRoll = i / 100;
    const rolled = rollRoadEncounter(ctx, Math.max(1, j.areaTier ?? 1), 0, kindRoll, 0.9);
    if (!rolled) continue;
    if (rolled.kind === 'traveler' || rolled.kind === 'thugs' || rolled.kind === 'villain') {
      encounter = rolled;
      break;
    }
  }
  if (!encounter) {
    throw new Error(`fixture setup: no talk-capable encounter from source mode=${seed.mode} seed=${seed.seed}`);
  }
  const withMeeting: GameState = { ...state, journey: { ...j, encounter } };
  const talk = journeyPadChips(withMeeting).find((c) => /^talk\b/i.test(c.label));
  if (!talk) {
    throw new Error(`fixture setup: encounter has no talk chip kind=${encounter.kind}`);
  }
  return { state: withMeeting, talk: { label: talk.label, actionId: talk.actionId } };
}

describe('brief 67 journey pads typed at source', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('journey chips shown to the player are source-built ids (LitRPG + RPG starts)', async () => {
    const settings = baseSettings();
    for (const seed of JOURNEY_STARTS) {
      const state = await toJourney(seed, settings);
      const shown = labels(state);
      const offered = state.offeredPad?.chips ?? [];
      const byLabel = new Map(
        offered.map((c) => [normalizeLabel(c.label), c]),
      );
      const sourceIds = new Set(journeyPadChips(state).map((c) => c.actionId));
      expect(sourceIds.size).toBeGreaterThan(0);
      for (const label of shown) {
        const chip = byLabel.get(normalizeLabel(label));
        expect(chip, `shown journey chip exists: ${label}`).toBeTruthy();
        if (chip!.actionId.startsWith('journey:')) {
          expect(sourceIds.has(chip!.actionId), `source id for ${label} => ${chip!.actionId}`).toBe(true);
        }
      }
    }
  });

  it('road Talk meeting id maps to spoke and id pick commits like label pick', async () => {
    const settings = baseSettings();
    const { state, talk } = await findTalkMeetingState(JOURNEY_STARTS[0]!, settings);
    expect(talk.actionId).toMatch(/^journey:meeting:[^:]+:talk$/i);
    expect(verbFromActionId(talk.actionId)).toBe('spoke');

    const byId = commitTravel(state, talk.actionId);
    const byLabel = commitTravel(state, talk.label);
    expect(byId.outcome).toBe(byLabel.outcome);
    expect(byId.arrived).toBe(byLabel.arrived);
    expect(byId.handled).toBe(byLabel.handled);
    expect(byId.state.currentLocation).toBe(byLabel.state.currentLocation);
    expect(byId.state.journey?.encounter?.kind ?? null).toBe(byLabel.state.journey?.encounter?.kind ?? null);
    expect(byId.state.journey?.encounter?.engaged ?? false).toBe(byLabel.state.journey?.encounter?.engaged ?? false);
    expect(byId.state.journey?.encounter?.escaped ?? false).toBe(byLabel.state.journey?.encounter?.escaped ?? false);
  });
});
