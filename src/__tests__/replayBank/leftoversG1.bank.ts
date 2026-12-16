/**
 * Queue g job g1 — leftovers from brief 43 and the queue f real-prose walk (LitRPG 56000 summoned-pact).
 * D-112: a Talk with a named person who is not on the opening card never hands the writer the card's want,
 * offer or cost as something that person "already said" (walk: Nessa Ashford at Cathedral Close and Dara Tew
 * at Lowmarket spoke the alone card's "foundation stones … rectangle in the turf").
 * D-113: a typed move line that names one of HERE's recorded exits travels there (walk: "Go down into the
 * Cathedral Undercroft" left Jax standing in Cathedral Close).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { openingCastLabel, openingCastNames, shortCardOffer, shortCardWant } from '../../game/openingEstablishment';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { isOpeningCastSpeaker } from '../../game/spokenAnswer';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { legalAddresseeFact } from '../../game/talkEnvelope';
import { backedAnswerFacts } from '../../game/writerTurn';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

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

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

function newGame(seed: number, engineMode: EngineMode, bibleId: string): GameState {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  return stampOpening(buildNewGameState({ bibleId, characterName: 'Jax', seed, personality: 'cold-system', engineMode }).state);
}

async function pick(state: GameState, actionId: string): Promise<GameState> {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === actionId);
  if (!chip) throw new Error(`fixture setup: no ${actionId} on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return resolveTurnHeadless(state, settings(), chip.label, { dryRun: false });
}

async function atCathedralClose(): Promise<{ opening: GameState; state: GameState }> {
  const opening = newGame(56000, 'litrpg', 'summoned-pact');
  let state = await pick(opening, 'exit:sp-hub-cathedral-close:travel');
  state = await pick(state, 'journey:onward');
  expect(state.currentLocation).toBe('Cathedral Close');
  return { opening, state };
}

const clause = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 40);

describe('queue g1 — opening card lines stay with the card; typed travel to a named exit', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: LitRPG 56000 Talk to a townsperson at Cathedral Close carries none of the alone card (D-112)', async () => {
    const { opening, state } = await atCathedralClose();
    const card = [shortCardWant(opening), shortCardOffer(opening)].map(clause).filter(Boolean);
    expect(card.length).toBeGreaterThan(0);

    const talk = (state.offeredPad?.chips ?? []).find((c) => c.actionId.startsWith('person:town-') && c.actionId.endsWith(':talk'));
    expect(talk).toBeTruthy();
    const before = writerQueue.payloads.length;
    const after = await resolveTurnHeadless(state, settings(), talk!.label, { dryRun: false });
    expect(after.currentLocation).toBe('Cathedral Close');
    const sent = writerQueue.payloads.slice(before).join('\n');
    expect(sent).toMatch(/^TALK:/m);
    for (const line of card) expect(sent).not.toContain(line);
  }, 120_000);

  it("the opening card's own cast still answers from the card (RPG 56001 Vessa at Salt Road Waystation)", async () => {
    const opening = newGame(56001, 'rpg', 'salt-road-heist');
    const state = await resolveTurnHeadless(opening, settings(), ORIGIN_QUICK_START_CHIP, { dryRun: false });
    expect(state.currentLocation).toBe('Salt Road Waystation');
    const want = clause(shortCardWant(state));
    expect(want.length).toBeGreaterThan(0);
    expect(legalAddresseeFact(state, 'Talk to Vessa')).toContain(want);
  }, 120_000);

  it('must-fail-first: LitRPG 56000 typed "Go down into the Cathedral Undercroft" sets out for the Undercroft (D-113)', async () => {
    const { state } = await atCathedralClose();
    const moved = await resolveTurnHeadless(state, settings(), 'Go down into the Cathedral Undercroft', { dryRun: false, typed: true });
    expect(moved.currentLocation).not.toBe('Cathedral Close');
    expect(moved.journey?.to ?? moved.currentLocation).toBe('Cathedral Undercroft');
  }, 120_000);

  it('a typed line that only mentions an exit, without moving, stays put (D-113)', async () => {
    const { state } = await atCathedralClose();
    const asked = await resolveTurnHeadless(state, settings(), 'Ask about the Cathedral Undercroft', { dryRun: false, typed: true });
    expect(asked.currentLocation).toBe('Cathedral Close');
    expect(asked.journey ?? null).toBeNull();
  }, 120_000);
});

describe('queue g1 review — typed travel keeps the closed-place rule; one card-cast check', () => {
  beforeAll(() => installNodeShims());

  const closeUndercroft = (state: GameState): GameState => {
    const places = state.places ?? [];
    expect(places.some((p) => p.name === 'Cathedral Undercroft')).toBe(true);
    return { ...state, places: places.map((p) => (p.name === 'Cathedral Undercroft' ? { ...p, arcStatus: 'closed' as const } : p)) };
  };

  for (const line of ['Go down into the Cathedral Undercroft', 'Travel toward Cathedral Undercroft']) {
    it(`must-fail-first: typed "${line}" does not enter a closed Undercroft`, async () => {
      const { state } = await atCathedralClose();
      const moved = await resolveTurnHeadless(closeUndercroft(state), settings(), line, { dryRun: false, typed: true });
      expect(moved.currentLocation).toBe('Cathedral Close');
      expect(moved.journey?.to ?? null).not.toBe('Cathedral Undercroft');
    }, 120_000);
  }

  it("must-fail-first: the writer's backed answer lines give the card want to exactly the speakers D-112 calls card cast", async () => {
    const rpg = await resolveTurnHeadless(newGame(56001, 'rpg', 'salt-road-heist'), settings(), ORIGIN_QUICK_START_CHIP, { dryRun: false });
    const games = [rpg, newGame(56002, 'dnd', 'cursed-keep'), newGame(56002, 'dnd', 'summoned-pact')];
    const checked: Array<{ who: string; backed: boolean }> = [];
    const expected: Array<{ who: string; backed: boolean }> = [];
    for (const state of games) {
      const want = shortCardWant(state);
      if (!want) continue;
      const names = [openingCastLabel(state), ...openingCastNames(state)];
      const forms = [...new Set(names.flatMap((n) => {
        const words = n.split(/\s+/);
        return [n, words[0] ?? '', words[words.length - 1] ?? ''];
      }).filter((n) => n.length > 2))];
      for (const who of forms) {
        checked.push({ who, backed: backedAnswerFacts(state, who).includes(want) });
        expected.push({ who, backed: isOpeningCastSpeaker(state, who) });
      }
    }
    expect(new Set(checked.map((c) => c.who)).size).toBeGreaterThan(2);
    expect(checked).toEqual(expected);
  }, 120_000);
});

describe('queue g2 review — the closed-place rule reads the record, its closed flag and its aliases', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: typed travel does not enter an Undercroft sealed by its closed flag', async () => {
    const { state } = await atCathedralClose();
    const sealed = {
      ...state,
      places: (state.places ?? []).map((p) => (p.name === 'Cathedral Undercroft' ? { ...p, closed: true } : p)),
    };
    const moved = await resolveTurnHeadless(sealed, settings(), 'Travel toward Cathedral Undercroft', { dryRun: false, typed: true });
    expect(moved.currentLocation).toBe('Cathedral Close');
    expect(moved.journey?.to ?? null).not.toBe('Cathedral Undercroft');
  }, 120_000);

  it("must-fail-first: typed travel does not enter a closed Undercroft named by one of its record's aliases", async () => {
    const { state } = await atCathedralClose();
    const alias = 'Old Crypt Stair';
    const aliased = {
      ...state,
      places: (state.places ?? []).map((p) => {
        if (p.name === 'Cathedral Undercroft') return { ...p, aliases: [...(p.aliases ?? []), alias], arcStatus: 'closed' as const };
        if (p.name === 'Cathedral Close') return { ...p, exits: (p.exits ?? []).map((e) => (e === 'Cathedral Undercroft' ? alias : e)) };
        return p;
      }),
    };
    expect(aliased.places.find((p) => p.name === 'Cathedral Close')?.exits).toContain(alias);
    const moved = await resolveTurnHeadless(aliased, settings(), `Travel toward ${alias}`, { dryRun: false, typed: true });
    expect(moved.currentLocation).toBe('Cathedral Close');
    expect(moved.journey ?? null).toBeNull();
  }, 120_000);
});
