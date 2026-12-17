/**
 * Brief 105 — Quest Library guards across the three modes: LitRPG summoned-pact 56000 at Cathedral Close, Story RPG
 * salt-road-heist 56001 at Salt Road Waystation after Quick start, tabletop cursed-keep 56002 at Greyhollow Inn.
 * Fixture setup, as if the visit began that way: present people are given role-pool roles (everyone not under test
 * is a resident, class none). The seeded offer rates run the turn's offer owner (applyQuestOfferTurn, the one
 * resolveTurn calls) over 200 seeded visits; every other guard goes through resolveTurnHeadless.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { libraryMode, rolePool } from '../../data/quests/questLibrary';
import { checkPacketInvariants } from '../../game/completedEventPacket';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { finalSceneOptions, sceneOptionCount } from '../../game/finalOptions';
import { currentVisitKey } from '../../game/npcMemory';
import { presentNpcRecords } from '../../game/npcRecords';
import { resolvePlace } from '../../game/places';
import { generateLibraryQuest } from '../../game/questGenerator';
import { TALK_CUE_CHANCE, ambientOfferBase, ambientOfferChance, applyQuestOfferTurn, npcOfferClass } from '../../game/questOffers';
import { hasOpenAsk } from '../../game/questGiver';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { createHashRng } from '../../game/seededRng';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { enableAutoplayTestLab } from '../../game/testLab';
import type { EngineMode, GameState, NpcMemory, Quest, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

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

const turn = (state: GameState, input: string) => resolveTurnHeadless(state, settings(), input, { dryRun: false });

async function pick(state: GameState, actionId: string): Promise<GameState> {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === actionId);
  if (!chip) throw new Error(`fixture setup: no ${actionId} on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return turn(state, chip.label);
}

function fresh(): void {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
}

async function walkTo(state: GameState, exit: string, place: string): Promise<GameState> {
  let s = await pick(state, exit);
  for (let i = 0; i < 6 && s.currentLocation !== place; i++) {
    const step = (s.offeredPad?.chips ?? []).find((c) => c.actionId === 'journey:onward' || /^journey:meeting:.*:slip$/.test(c.actionId));
    if (!step) break;
    s = await pick(s, step.actionId);
  }
  expect(s.currentLocation).toBe(place);
  return s;
}

type ModeCase = { mode: EngineMode; place: string; start: () => Promise<GameState> };

const MODES: ModeCase[] = [
  {
    mode: 'litrpg',
    place: 'Cathedral Close',
    start: async () => {
      const s = stampOpening(buildNewGameState({ bibleId: 'summoned-pact', characterName: 'Jax', seed: 56000, personality: 'cold-system', engineMode: 'litrpg' }).state);
      return walkTo(s, 'exit:sp-hub-cathedral-close:travel', 'Cathedral Close');
    },
  },
  {
    mode: 'rpg',
    place: 'Salt Road Waystation',
    start: async () => {
      const s = stampOpening(buildNewGameState({ bibleId: 'salt-road-heist', characterName: 'Jax', seed: 56001, personality: 'cold-system', engineMode: 'rpg' }).state);
      return turn(s, 'Quick start');
    },
  },
  {
    mode: 'dnd',
    place: 'Greyhollow Inn',
    start: async () => {
      const s = stampOpening(buildNewGameState({ bibleId: 'cursed-keep', characterName: 'Jax', seed: 56002, personality: 'chilled-gm', engineMode: 'dnd' }).state);
      return walkTo(s, 'exit:ck-hub-inn:travel', 'Greyhollow Inn');
    },
  },
];

const arrived = new Map<EngineMode, GameState>();
const started = new Map<EngineMode, GameState>();
async function arrive(c: ModeCase): Promise<GameState> {
  if (!arrived.has(c.mode)) {
    fresh();
    const s = await c.start();
    expect(s.currentLocation).toBe(c.place);
    arrived.set(c.mode, s);
  }
  return arrived.get(c.mode)!;
}
/** The visit after one settling turn there, so the place's own side jobs are already open (they count in D-103). */
async function startOf(c: ModeCase): Promise<GameState> {
  if (!started.has(c.mode)) started.set(c.mode, await settle(await arrive(c)));
  return started.get(c.mode)!;
}

const firstWhere = <T>(items: T[], test: (item: T) => boolean): T[] => [...items.filter(test), ...items.filter((i) => !test(i))];

/** Present people whose Talk chip is on the pad first, so a Talk guard can reach person 0. */
function presentIds(state: GameState): string[] {
  const talk = new Set((state.offeredPad?.chips ?? []).map((c) => c.actionId.match(/^person:(.+):talk$/)?.[1]).filter(Boolean));
  return firstWhere(presentNpcRecords(state).map((p) => p.npcId), (id) => talk.has(id));
}

/** Present people with no open ask first: someone who already gave a live quest never offers (D-103 state gate). */
function offerIds(state: GameState): string[] {
  return firstWhere(presentNpcRecords(state), (p) => !hasOpenAsk(state, p.npcName)).map((p) => p.npcId);
}

/** Roles by npc id for this visit; everyone else present is a resident (class none). */
function withRoles(state: GameState, roles: Record<string, string>, seed: string): GameState {
  const here = new Set(presentNpcRecords(state).map((p) => p.npcId));
  return {
    ...state,
    seed,
    npcMemories: (state.npcMemories ?? []).map((m): NpcMemory =>
      here.has(m.npcId) ? { ...m, roleHint: roles[m.npcId] ?? 'resident', cue: undefined, offerRolls: undefined } : m,
    ),
  };
}

const SETTLE_IDS = ['INTENT_WAIT', 'INTENT_LOOK_AROUND', 'INTENT_STATUS'];
/** A turn that stays in this visit: the pad's Wait / Look / Status chip, else "Wait" typed in the play box. */
async function settle(state: GameState): Promise<GameState> {
  const chip = (state.offeredPad?.chips ?? []).find((ch) => SETTLE_IDS.includes(ch.actionId));
  return chip ? turn(state, chip.label) : resolveTurnHeadless(state, settings(), 'Wait', { dryRun: false, typed: true });
}

const unprompted = (state: GameState): NpcMemory[] =>
  (state.npcMemories ?? []).filter((m) => m.cue?.source === 'ambient' && m.cue.visit === currentVisitKey(state) && m.cue.state === 'offered');
const offerChips = (state: GameState) => (state.offeredPad?.chips ?? []).filter((c) => c.actionId.startsWith('quest-offer:'));
const shown = (state: GameState): string[] => finalSceneOptions(state, state.offeredPad?.choices ?? []);
const statusLines = (s: GameState): string[] => [...(s.log ?? [])].reverse().find((e) => e.role === 'gm')?.systemLog ?? [];

/** The pad shows exactly 4 / 4 / 3 scene options and every offer chip is one of them (D-105). */
function expectExactPadWithOffers(state: GameState, mode: EngineMode, label: string): void {
  const options = shown(state);
  expect(options.length, `${label}: ${JSON.stringify(options)}`).toBe(sceneOptionCount(mode));
  for (const chip of offerChips(state)) expect(options, label).toContain(chip.label);
}

/** Every present person a giver except the last, who is class none; the middle one is colour when three are here. */
function mixedRoles(people: string[]): { roles: Record<string, string>; quiet: string } {
  const quiet = people[people.length - 1]!;
  const roles: Record<string, string> = { [quiet]: CLASS_ROLES.none };
  people.slice(0, -1).forEach((id, i) => (roles[id] = i === 1 ? CLASS_ROLES.colour : CLASS_ROLES.giver));
  return { roles, quiet };
}

const SEEDED_VISITS = 200;
/** Two standard errors of a 35% rate over 200 visits is 0.067. */
const RATE_TOLERANCE = 0.08;
const CLASS_ROLES = { none: 'child', colour: 'innkeeper', giver: 'guildmaster' } as const;

describe('brief 105 — Quest Library guards in all three modes', () => {
  beforeAll(() => installNodeShims());

  it('pins the D-103 unprompted offer bases: giver 35%, colour 10%, none 0%', () => {
    expect(ambientOfferBase('giver')).toBe(0.35);
    expect(ambientOfferBase('colour')).toBe(0.1);
    expect(ambientOfferBase('none')).toBe(0);
    for (const [cls, role] of Object.entries(CLASS_ROLES)) {
      expect(npcOfferClass({ roleHint: role } as NpcMemory)).toBe(cls);
    }
  });

  for (const c of MODES) {
    it(`${c.mode}: quiet by default over ${SEEDED_VISITS} seeded visits — none never offers, colour and giver at their chance, at most 1 per visit`, async () => {
      const base = await startOf(c);
      const people = offerIds(base);
      const first = people[0]!;
      expect(people.length, `${c.place} needs two present people`).toBeGreaterThanOrEqual(2);
      for (const [cls, role] of Object.entries(CLASS_ROLES)) {
        let offers = 0;
        let chance = 0;
        for (let i = 1; i <= SEEDED_VISITS; i++) {
          const state = withRoles(base, { [first!]: role }, `q105-${cls}-${i}`);
          chance = ambientOfferChance(state, state.npcMemories!.find((m) => m.npcId === first)!);
          const after = applyQuestOfferTurn(state, 'Look around').state;
          const made = unprompted(after);
          expect(made.length).toBeLessThanOrEqual(1);
          if (made.some((m) => m.npcId === first)) offers++;
        }
        const rate = offers / SEEDED_VISITS;
        if (cls === 'none') expect(offers).toBe(0);
        else expect(Math.abs(rate - chance), `${c.mode} ${cls}: rate ${rate} chance ${chance}`).toBeLessThan(RATE_TOLERANCE);
      }
      const { roles, quiet } = mixedRoles(people);
      for (let i = 1; i <= SEEDED_VISITS; i++) {
        const made = unprompted(applyQuestOfferTurn(withRoles(base, roles, `q105-all-${i}`), 'Look around').state);
        expect(made.length).toBeLessThanOrEqual(1);
        expect(made.map((m) => m.npcId)).not.toContain(quiet);
      }
    }, 600_000);

    it(`${c.mode}: on the live turn an unprompted offer is at most 1 per visit, never from class none, and its chip sits inside the exact pad`, async () => {
      const base = await startOf(c);
      const people = offerIds(base);
      const { roles, quiet } = mixedRoles(people);
      const probe = withRoles(base, roles, '0');
      const chance = ambientOfferChance(probe, probe.npcMemories!.find((m) => m.npcId === people[0])!);
      const roll = (seed: number) => createHashRng(String(seed), people[0]!, currentVisitKey(base), 'offer')();
      const seeds = [...Array(2000).keys()].map((i) => i + 1);
      let offeredVisits = 0;
      // Half the visits are ones where the first giver's seeded roll lands under their chance, half where it does not.
      for (const seed of [...seeds.filter((s) => roll(s) < chance).slice(0, 4), ...seeds.filter((s) => roll(s) >= chance).slice(0, 4)]) {
        const after = await settle(withRoles(base, roles, String(seed)));
        expect(after.pendingWriterRetry ?? null, `seed ${seed}`).toBeNull();
        const made = unprompted(after);
        expect(made.length, `seed ${seed}`).toBeLessThanOrEqual(1);
        expect(made.map((m) => m.npcId)).not.toContain(quiet);
        expect(offerChips(after).length, `seed ${seed}`).toBe(made.length);
        if (roll(seed) >= chance) expect(made.map((m) => m.npcId), `seed ${seed}`).not.toContain(people[0]);
        expectExactPadWithOffers(after, c.mode, `seed ${seed}`);
        if (made.length) offeredVisits++;
      }
      expect(offeredVisits).toBeGreaterThan(0);
      expect(offeredVisits).toBeLessThan(8);
    }, 600_000);

    it(`${c.mode}: the Lost Pet cue (CNV-01) shows one "Offer to help" inside the exact pad on every turn it appears; accepting starts a placed quest with a typed id`, async () => {
      const base = await startOf(c);
      const [child] = presentIds(base);
      const visit = currentVisitKey(base);
      let cued: GameState | null = null;
      for (let seed = 1; seed < 5000 && !cued; seed++) {
        if (createHashRng(String(seed), child!, visit, 'talk')() >= TALK_CUE_CHANCE) continue;
        const talked = await pick(withRoles(base, { [child!]: 'child' }, String(seed)), `person:${child}:talk`);
        const cue = talked.npcMemories!.find((m) => m.npcId === child)!.cue;
        if (cue?.blueprintId === 'CNV-01' && cue.state === 'offered') cued = talked;
      }
      expect(cued, 'no seeded first Talk raised the Lost Pet').toBeTruthy();
      expect(offerChips(cued!)).toHaveLength(1);
      expectExactPadWithOffers(cued!, c.mode, 'cue turn');

      const later = await settle(cued!);
      expect(offerChips(later)).toHaveLength(1);
      expectExactPadWithOffers(later, c.mode, 'next turn of the visit');

      const offer = offerChips(later)[0]!;
      const accepted = await turn(later, offer.label);
      expect(accepted.pendingWriterRetry ?? null).toBeNull();
      expect(accepted.completedEvent?.actionId).toBe(offer.actionId);
      expect(checkPacketInvariants(accepted, accepted.completedEvent!)).toBeNull();
      const quest = accepted.quests!.find((q) => q.blueprintId === 'CNV-01' && q.status === 'active');
      expect(quest?.giver).toBe(accepted.npcMemories!.find((m) => m.npcId === child)!.npcName);
      expect(quest!.objectives?.length).toBeGreaterThan(0);
      for (const o of quest!.objectives ?? []) expect(resolvePlace(accepted.places, o.placeId ?? ''), o.description).toBeTruthy();
      expect(offerChips(accepted)).toEqual([]);
      expect(shown(accepted)).toHaveLength(sceneOptionCount(c.mode));
    }, 600_000);
  }

  it('PYOA never gets a library quest, even with a guildmaster present', async () => {
    fresh();
    let state = stampOpening(buildNewGameState({ bibleId: 'giltwood-estate-conundrum', characterName: 'Jax', seed: 56003, personality: 'cold-system', engineMode: 'pyoa' }).state);
    expect(libraryMode(state.engineMode)).toBeNull();
    for (let t = 0; t < 4; t++) {
      state = {
        ...state,
        npcMemories: (state.npcMemories ?? []).map((m) => ({ ...m, roleHint: 'guildmaster' })),
      };
      const label = shown(state)[0] ?? state.offeredPad?.choices?.[0] ?? 'Look around';
      state = await turn(state, label);
      expect((state.npcMemories ?? []).filter((m) => m.cue)).toEqual([]);
      expect(offerChips(state)).toEqual([]);
      expect((state.quests ?? []).filter((q) => q.blueprintId)).toEqual([]);
    }
  }, 600_000);
});

const CHAIN_ID = 'chain-105-1';

/** A world seed whose chain roll for this quest lands at or over 0.85, so the chain ends here. */
function endingSeed(questId: string): string {
  for (let i = 1; i < 50000; i++) if (createHashRng(String(i), questId, 'chain')() >= 0.85) return String(i);
  throw new Error('no seed');
}

/** Fixture: a chain of `length` library quests from the giver; earlier steps completed, the last at its last step. */
function chainAtLastStep(state: GameState, giverName: string, role: string, length: number): { state: GameState; quest: Quest } {
  const mode = libraryMode(state.engineMode)!;
  const giver = state.npcMemories!.find((m) => m.npcName === giverName)!;
  const here = state.currentLocation!;
  const built: Quest[] = [];
  for (const bp of rolePool(role).filter((b) => b.modes.includes(mode) && b.repeatPolicy !== 'resource')) {
    if (built.length === length) break;
    const q = generateLibraryQuest(state, { blueprintId: bp.id, giver: giverName, place: here, targetPlace: here, questId: `${CHAIN_ID}-s${built.length + 1}` }).quest;
    if (q) built.push(q);
  }
  expect(built).toHaveLength(length);
  const chain = built.map((q, i): Quest => {
    const last = i === length - 1;
    return {
      ...q,
      objectives: (q.objectives ?? []).map((o, k, all) => ({ ...o, completed: !last || k < all.length - 1 })),
      status: last ? 'active' : 'completed',
      revealedTurn: 0,
      activatedTurn: 0,
      chain: { id: CHAIN_ID, step: i + 1, ...(last ? {} : { next: 'chained' as const }) },
    };
  });
  const quest = chain[length - 1]!;
  return {
    quest,
    state: {
      ...state,
      seed: endingSeed(quest.id),
      quests: [...(state.quests ?? []).map((q) => ({ ...q, status: 'completed' as const })), ...chain],
      npcMemories: state.npcMemories!.map((m) => (m.npcId === giver.npcId ? { ...m, roleHint: role, cue: undefined, offerRolls: undefined } : m)),
    },
  };
}

const bonusLines = (s: GameState): string[] => statusLines(s).filter((l) => /chain bonus/.test(l));

describe('brief 105 — chain roll and bonus guards on the live turn', () => {
  beforeAll(() => installNodeShims());

  it('rpg: a two-quest chain ends with one +10% XP bonus; the same turn replays identically and the next turn pays nothing more', async () => {
    const start = await arrive(MODES[1]!);
    const { state: fixture, quest } = chainAtLastStep(start, 'Sefa Elder', 'elder', 2);
    const ready = await settle(fixture);
    const pad = ready.offeredPad?.chips ?? [];
    const route = pad.find((ch) => ch.actionId.startsWith(`quest-route:${quest.id}:`)) ?? pad.find((ch) => ch.actionId === `object:place:${ready.currentLocation}:search`)!;
    expect(route, JSON.stringify(ready.offeredPad?.chips)).toBeTruthy();
    const done = await turn(ready, route.label);
    const again = await turn(ready, route.label);
    expect(done.quests!.find((q) => q.id === quest.id)!.chain).toEqual({ id: CHAIN_ID, step: 2, next: 'ended' });
    expect(again.quests!.find((q) => q.id === quest.id)!.chain).toEqual(done.quests!.find((q) => q.id === quest.id)!.chain);
    expect(bonusLines(done)).toHaveLength(1);
    expect(bonusLines(done)[0]).toMatch(/^XP Gained: \d+ \(chain bonus: 2 quests, \+10%\)$/);
    expect(bonusLines(again)).toEqual(bonusLines(done));
    expect(bonusLines(await settle(done))).toEqual([]);
  }, 600_000);

  it('tabletop: a three-quest chain pays no XP bonus, one extra treasure roll, identically on replay and only once', async () => {
    const inn = await startOf(MODES[2]!);
    const { state, quest } = chainAtLastStep(inn, 'Bryn Ingram', 'innkeeper', 3);
    const bryn = state.npcMemories!.find((m) => m.npcName === 'Bryn Ingram')!.npcId;
    const done = await pick(state, `person:${bryn}:talk`);
    const again = await pick(state, `person:${bryn}:talk`);
    expect(done.quests!.find((q) => q.id === quest.id)!.chain).toEqual({ id: CHAIN_ID, step: 3, next: 'ended' });
    expect(bonusLines(done).some((l) => /^XP Gained/.test(l))).toBe(false);
    expect(bonusLines(done).filter((l) => /^Loot: /.test(l))).toHaveLength(1);
    expect(bonusLines(again)).toEqual(bonusLines(done));
    expect(bonusLines(await settle(done))).toEqual([]);
  }, 600_000);
});
