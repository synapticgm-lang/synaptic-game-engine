/**
 * Brief 103 — quiet NPC offers and conversation cues, through the live turn (resolveTurnHeadless).
 * LitRPG summoned-pact 56000 at Cathedral Close (real path). The real townsfolk there are an informant, a keeper
 * and a quest patron, none of them an exact role-pool key, so each test gives them a pool role as fixture setup,
 * as if they held that role when the visit began. The seed loops pick visits deterministically. The hub's five
 * side bounties are open side quests, so a giver's 35% is 15% here (D-103: -0.10 per open side quest above 3).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { resolvePlace } from '../../game/places';
import { currentVisitKey } from '../../game/npcMemory';
import { TALK_CUE_CHANCE } from '../../game/questOffers';
import { createHashRng } from '../../game/seededRng';
import type { GameState, NpcMemory, Settings } from '../../game/types';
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

async function pick(state: GameState, actionId: string): Promise<GameState> {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === actionId);
  if (!chip) throw new Error(`fixture setup: no ${actionId} on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return resolveTurnHeadless(state, settings(), chip.label, { dryRun: false });
}

let arrived: GameState;

async function atCathedralClose(): Promise<GameState> {
  if (arrived) return arrived;
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  let state = stampOpening(buildNewGameState({ bibleId: 'summoned-pact', characterName: 'Jax', seed: 56000, personality: 'cold-system', engineMode: 'litrpg' }).state);
  state = await pick(state, 'exit:sp-hub-cathedral-close:travel');
  state = await pick(state, 'journey:onward');
  expect(state.currentLocation).toBe('Cathedral Close');
  arrived = state;
  return state;
}

/** Give named townsfolk a pool role, as if they held it when this visit began. */
function withRoles(state: GameState, roles: Record<string, string>, seed: number): GameState {
  return {
    ...state,
    seed: String(seed),
    npcMemories: (state.npcMemories ?? []).map((m): NpcMemory => {
      const role = roles[m.npcName];
      if (!role) return m;
      return { ...m, roleHint: role, offerRolls: undefined };
    }),
  };
}

const offerChips = (state: GameState) => (state.offeredPad?.chips ?? []).filter((c) => c.actionId.startsWith('quest-offer:'));
const unprompted = (state: GameState) =>
  (state.npcMemories ?? []).filter((m) => {
    const cue = (m as NpcMemory & { cue?: { source?: string; state?: string } }).cue;
    return cue?.source === 'ambient' && cue.state !== 'flavour';
  });

describe('brief 103 — quiet NPC offers and conversation cues (live path)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first (a, b): class none never offers unprompted, givers sometimes do, never more than 1 per visit', async () => {
    const base = await atCathedralClose();
    const people = (base.npcMemories ?? []).filter((m) => m.location === 'Cathedral Close').map((m) => m.npcName);
    expect(people).toEqual(expect.arrayContaining(['Nessa Ashford', 'Alden Dunmore', 'Sefa Oakley']));
    let offeredVisits = 0;
    for (let seed = 1; seed <= 10; seed++) {
      // Nessa stays an informant (no pool key: class none); the other two are givers.
      const state = withRoles(base, { 'Alden Dunmore': 'guildmaster', 'Sefa Oakley': 'mayor' }, seed);
      const after = await resolveTurnHeadless(state, settings(), 'Search the area', { dryRun: false });
      expect(after.pendingWriterRetry ?? null, `seed ${seed}`).toBeNull();
      const offers = unprompted(after);
      expect(offers.map((m) => m.npcName)).not.toContain('Nessa Ashford');
      expect(offers.length, `seed ${seed}`).toBeLessThanOrEqual(1);
      expect(offerChips(after).length, `seed ${seed}`).toBe(offers.length);
      if (offers.length) offeredVisits++;
    }
    expect(offeredVisits).toBeGreaterThan(0);
  }, 300_000);

  it('must-fail-first (c): a cue turn offers "Offer to help"; the click starts a quest with its giver and every step placed', async () => {
    const base = await atCathedralClose();
    let cued: GameState | null = null;
    for (let seed = 1; seed <= 30 && !cued; seed++) {
      // Nessa Ashford's Talk chip is on the arrival pad; as an innkeeper a problem blueprint is reachable for her.
      const state = withRoles(base, { 'Nessa Ashford': 'innkeeper' }, seed);
      const before = writerQueue.payloads.length;
      const talked = await pick(state, 'person:town-nessa-ashford:talk');
      if (!offerChips(talked).length) continue;
      const sent = writerQueue.payloads.slice(before).join('\n');
      expect(sent).toMatch(/Nessa Ashford raised a problem/);
      cued = talked;
    }
    expect(cued, 'no seeded visit raised a cue').toBeTruthy();
    const state = cued!;
    const chips = state.offeredPad?.chips ?? [];
    // D-105: the offer takes a slot; it never makes a 5th LitRPG option.
    expect(chips.filter((c) => c.kind !== 'recruit').length).toBeLessThanOrEqual(4);
    const offer = offerChips(state)[0]!;
    expect(offer.label).toBe('Offer to help Nessa Ashford');
    const [, npcId, blueprintId] = offer.actionId.split(':');
    expect(npcId).toBe('town-nessa-ashford');

    const sentBefore = writerQueue.payloads.length;
    const accepted = await resolveTurnHeadless(state, settings(), offer.label, { dryRun: false });
    expect(accepted.pendingWriterRetry ?? null).toBeNull();
    // `Quest:` receipts are HUD chrome; the writer learns what was taken on from the cue fact.
    expect(writerQueue.payloads.slice(sentBefore).join('\n')).toMatch(/Nessa Ashford took your offer of help with: /);
    const quest = (accepted.quests ?? []).find((q) => (q as { blueprintId?: string }).blueprintId === blueprintId);
    expect(quest, JSON.stringify((accepted.quests ?? []).map((q) => q.id))).toBeTruthy();
    expect(quest!.giver).toBe('Nessa Ashford');
    expect(quest!.status).toBe('active');
    expect(quest!.objectives?.length).toBeGreaterThan(0);
    for (const o of quest!.objectives ?? []) {
      expect(resolvePlace(accepted.places, o.placeId ?? ''), `${o.description} @ ${o.placeId}`).toBeTruthy();
    }
    expect(offerChips(accepted)).toEqual([]);
  }, 300_000);
});

/** World seeds where `npcId`'s first-Talk roll raises a cue this visit and their unprompted roll does not offer. */
function talkCueSeeds(state: GameState, npcId: string, count: number): string[] {
  const visit = currentVisitKey(state);
  const out: string[] = [];
  for (let seed = 1; seed < 20000 && out.length < count; seed++) {
    const s = String(seed);
    if (createHashRng(s, npcId, visit, 'talk')() < TALK_CUE_CHANCE && createHashRng(s, npcId, visit, 'offer')() > 0.5) out.push(s);
  }
  return out;
}

describe('g6 review — the cue roll is Talk-only (D-106); an offer is the quest built at offer time (D-117)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: reading a person (an insight chip, verb spoke) neither spends nor raises their first-Talk cue', async () => {
    resetWriterQueue();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    let state = stampOpening(buildNewGameState({ bibleId: 'cursed-keep', characterName: 'Jax', seed: 56002, personality: 'chilled-gm', engineMode: 'dnd' }).state);
    state = await pick(state, 'exit:ck-hub-inn:travel');
    for (let i = 0; i < 6 && state.currentLocation !== 'Greyhollow Inn'; i++) {
      const step = (state.offeredPad?.chips ?? []).find((c) => c.actionId === 'journey:onward' || /^journey:meeting:.*:slip$/.test(c.actionId));
      if (!step) break;
      state = await pick(state, step.actionId);
    }
    expect(state.currentLocation).toBe('Greyhollow Inn');
    const bryn = 'town-bryn-ingram';
    state = {
      ...state,
      seed: talkCueSeeds(state, bryn, 1)[0]!,
      npcMemories: (state.npcMemories ?? []).map((m) => (m.npcId === bryn ? { ...m, roleHint: 'innkeeper', offerRolls: undefined } : m)),
    };
    const sentBefore = writerQueue.payloads.length;
    const read = await pick(state, `person:${bryn}:insight`);
    const afterRead = (read.npcMemories ?? []).find((m) => m.npcId === bryn)!;
    expect(writerQueue.payloads.slice(sentBefore).join('\n')).not.toMatch(/Bryn Ingram raised a problem/);
    expect(afterRead.cue).toBeUndefined();
    expect(afterRead.offerRolls?.talk).toBeUndefined();

    const talkBefore = writerQueue.payloads.length;
    const talked = await pick(read, `person:${bryn}:talk`);
    expect(writerQueue.payloads.slice(talkBefore).join('\n')).toMatch(/Bryn Ingram raised a problem/);
    expect((talked.npcMemories ?? []).find((m) => m.npcId === bryn)!.cue?.source).toBe('talk');
  }, 300_000);

  it('must-fail-first: accepting an offer a turn later commits the exact quest validated when it was offered', async () => {
    const base = await atCathedralClose();
    const nessa = 'town-nessa-ashford';
    let talked: GameState | null = null;
    for (const seed of talkCueSeeds(base, nessa, 10)) {
      const state = {
        ...base,
        seed,
        npcMemories: (base.npcMemories ?? []).map((m) => (m.npcId === nessa ? { ...m, roleHint: 'innkeeper', offerRolls: undefined } : m)),
      };
      const after = await pick(state, `person:${nessa}:talk`);
      if (offerChips(after).length) talked = after;
      if (talked) break;
    }
    expect(talked, 'no seeded visit offered').toBeTruthy();
    const offered = (talked!.npcMemories ?? []).find((m) => m.npcId === nessa)!.cue;
    expect(offered?.state).toBe('offered');
    expect(offered?.quest?.id).toBeTruthy();
    const waited = await pick(talked!, 'INTENT_STATUS');
    expect(waited.turn ?? 0).toBeGreaterThan(talked!.turn ?? 0);
    const offer = offerChips(waited)[0]!;
    const accepted = await resolveTurnHeadless(waited, settings(), offer.label, { dryRun: false });
    const quest = (accepted.quests ?? []).find((q) => q.blueprintId === offered!.blueprintId)!;
    expect(quest.id).toBe(offered!.quest!.id);
    expect(quest.objectives).toEqual(offered!.quest!.objectives);
    expect((accepted.npcMemories ?? []).find((m) => m.npcId === nessa)!.cue).toMatchObject({ state: 'accepted', questId: quest.id });
  }, 300_000);
});
