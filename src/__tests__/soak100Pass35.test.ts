/**
 * Pass 35 — open conversation, response coverage, and remaining composition faults.
 * Offline only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket, polishStoryJoins } from '../game/completedEventPacket';
import { composeSettledPage, sealSettledTurn } from '../game/turnPrimaryEvent';
import { engineOwnedWriterPage, spokenLinesCoverObligations } from '../game/talkEnvelope';
import { finalizeWriterPage, runWriterTurnWithFightRetry, validateWriterDraft } from '../game/writerTurn';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { resolveClaimedWork } from '../game/claimedWork';
import { setPublicationTraceSink, type PublicationTraceEvent } from '../game/publicationTrace';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import type { GameState } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const RECORD = /has no established fact to add|has no established terms for that offer|I regard Jax as friendly|I do not know\./i;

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

function rpgHall(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: 'Ash Hall',
    turn,
    gold: 0,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [
      { id: 'ash-hall', name: 'Ash Hall', description: 'A cold hall with no forge.', kind: 'town' },
      { id: 'village-smithy', name: 'Village smithy', description: 'A working forge and anvil.', kind: 'town' },
    ],
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Lisle Moss', 'Sefa Coyne', 'Kellan Hart', 'Rhea Fenwick', 'Col Elder', 'Zora Quill'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: ['Lisle lives in the east house by the smithy.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'sefa-coyne', npcName: 'Sefa Coyne', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['Kellan can take a delivery to the mill.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'col-elder', npcName: 'Col Elder', disposition: 'neutral', facts: ['Col keeps the hall stores.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'zora-quill', npcName: 'Zora Quill', disposition: 'friendly', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
    ],
    inventory: [{ id: 'axe', name: 'Hand Axe', quantity: 1, rarity: 'Common' }],
    ...over,
  } as GameState;
}

function tabletopReady(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const s0 = createInitialState(undefined, 'dnd');
  const applied = applyTabletopSheet({
    ...s0,
    seed,
    engineMode: 'dnd',
    turn,
    houseRules: { ...DEFAULT_HOUSE_RULES, choiceCountLimit: 3 },
  }, resolveSheet({
    classId: 'rogue',
    speciesId: 'halfling',
    backgroundId: 'criminal',
    method: 'point-buy',
    baseScores: { STR: 8, DEX: 15, CON: 14, INT: 10, WIS: 12, CHA: 10 },
    kitId: 'A',
    source: 'build',
  }));
  return {
    ...applied,
    companions: [],
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    firstFightGateDone: true,
    gold: 0,
    character: { ...applied.character, name: 'Jax', level: 1, hp: 10, maxHp: 10 },
    currentLocation: 'Greyhollow Inn',
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Hale Jessop', 'Edda Marl', 'Tincture Thug'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'edda-marl', npcName: 'Edda Marl', disposition: 'neutral', facts: ['Edda lives in the mill house.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'tincture-thug', npcName: 'Tincture Thug', disposition: 'hostile', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
    ],
    activeEncounter: { name: 'Tincture Thug', hp: 6, maxHp: 6 },
    ...over,
  } as GameState;
}

function litrpgReady(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: 'On the road between places',
    turn,
    gold: 0,
    character: { ...base.character, name: 'Jax', level: 2, xp: 46, xpToNext: 187, hp: 18, maxHp: 31, mp: 12, maxMp: 12 },
    inventory: [
      { id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true },
    ],
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: ['Hale Jessop'], props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: [
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'On the road between places', met: true },
    ],
    activeEncounter: null,
    journey: {
      from: 'Spire Gate Plaza',
      to: 'Spire Gate Plaza',
      origin: 'Spire Gate Plaza',
      ground: 'road',
      terrain: 'road',
      legsDone: 0,
      legsTotal: 2,
      hoursPerLeg: 1,
      startedTurn: turn,
    },
    ...over,
  } as GameState;
}

function draftCheck(state: GameState, playerInput: string) {
  return {
    state: { ...state, completedEvent: state.completedEvent ?? buildCompletedEventPacket(state, playerInput, { typed: true }) },
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact: playerInput,
    previousGm: '',
  };
}

beforeAll(() => {
  installNodeShims();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
});

describe('Pass 35 — open conversation is not a knowledge deficit', () => {
  it('Talk to Rhea Fenwick, Kellan Hart, and Zora Quill settles an open reply', () => {
    const hall = rpgHall('p35-open', 7);
    for (const [line, who] of [
      ['Talk to Rhea Fenwick.', 'Rhea Fenwick'],
      ['Talk to Kellan Hart.', 'Kellan Hart'],
      ['Talk to Zora Quill.', 'Zora Quill'],
    ] as const) {
      const sealed = sealSettledTurn(hall, line);
      expect(sealed.speech?.addressee).toBe(who);
      expect(sealed.speech?.question).toBe(false);
      expect(sealed.speech?.offer).toBe(false);
      expect(sealed.speech?.answers?.[0]?.kind).toBe('open');
      expect(sealed.speech?.answers?.[0]?.respondent).toBe(who);
      expect(`${sealed.fact ?? ''} ${(sealed.required ?? []).join(' ')} ${(sealed.pageSlots ?? []).join(' ')}`).not.toMatch(RECORD);
      expect(sealed.speech?.answers?.[0]?.fact ?? '').not.toMatch(RECORD);
      expect(sealed.speech?.answers?.[0]?.context ?? '').not.toMatch(/I regard Jax as/i);
    }
  });

  it('natural writer dialogue survives without falling back to a record sentence', async () => {
    const hall = rpgHall('p35-natural', 7);
    const cases = [
      ['Talk to Rhea Fenwick.', 'Rhea Fenwick looked up from the tally. "The hall is quiet today," Rhea Fenwick said.'],
      ['Talk to Kellan Hart.', 'Kellan Hart set the tally aside. "I can take a delivery to the mill," Kellan Hart said.'],
      ['Talk to Zora Quill.', 'Zora Quill smiled once. "You found me. Speak plainly," Zora Quill said.'],
    ] as const;
    for (const [line, draft] of cases) {
      const packet = buildCompletedEventPacket(hall, line, { typed: true });
      expect(spokenLinesCoverObligations([], packet, draft)).toBe(true);
      const issues = validateWriterDraft(draft, draftCheck({ ...hall, completedEvent: packet }, line));
      expect(issues.filter((issue) => issue.code === 'response' || issue.code === 'empty')).toEqual([]);
      const page = finalizeWriterPage({ ...hall, completedEvent: packet }, draft, line);
      expect(page).toMatch(new RegExp(line.includes('Rhea') ? 'Rhea Fenwick' : line.includes('Kellan') ? 'Kellan Hart' : 'Zora Quill'));
      expect(page).not.toMatch(RECORD);
      const done = await runWriterTurnWithFightRetry({
        firstRaw: draft,
        packet,
        check: draftCheck({ ...hall, completedEvent: packet }, line),
        rewrite: async () => '',
      });
      expect(done.outcome).toBe('accepted');
      expect(done.prose).not.toMatch(RECORD);
      expect(done.prose).not.toMatch(/No usable story came back/);
    }
  });

  it('a quest offer outcome settles on the talk event instead of missing terms', () => {
    const hall = rpgHall('p35-quest', 41);
    const sealed = sealSettledTurn(hall, 'Talk to Rhea Fenwick.', {
      questCues: ['Rhea Fenwick has work to offer: Mind the Shop'],
    });
    expect(sealed.fact ?? '').toMatch(/Mind the Shop/);
    expect(sealed.fact ?? '').not.toMatch(/has no established terms for that offer/);
    expect((sealed.required ?? []).join(' ')).toMatch(/Mind the Shop/);
  });

  it('finalisation replaces a talk page at most once', async () => {
    const events: PublicationTraceEvent[] = [];
    setPublicationTraceSink((event) => events.push(event));
    const hall = rpgHall('p35-once', 2);
    const line = 'Talk to Rhea Fenwick.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const draft = 'Rhea Fenwick looked up from the tally. "The hall is quiet today," Rhea Fenwick said.';
    await runWriterTurnWithFightRetry({
      firstRaw: draft,
      packet,
      check: draftCheck({ ...hall, completedEvent: packet }, line),
      rewrite: async () => '',
    });
    finalizeWriterPage({ ...hall, completedEvent: packet }, draft, line);
    setPublicationTraceSink(null);
    expect(events.filter((event) => event.stage === 'finalize-replace').length).toBeLessThanOrEqual(1);
    expect(events.some((event) => event.stage === 'writer-raw' && event.issues?.some((issue) => issue.code === 'empty'))).toBe(false);
  });
});

describe('Pass 35 — silence, craft provenance, and composition', () => {
  it('silence beside the same respondent\'s speech fails the contract', () => {
    const hall = rpgHall('p35-silence', 77);
    const line = 'Talk to Kellan Hart.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const beside = 'Kellan Hart gave nothing back. Kellan Hart said, "The mill can wait."';
    const issues = validateWriterDraft(beside, draftCheck({ ...hall, completedEvent: packet }, line));
    expect(issues.some((issue) => issue.code === 'response' && issue.mandatory)).toBe(true);
    const page = finalizeWriterPage({ ...hall, completedEvent: packet }, beside, line);
    expect(page).toMatch(/The mill can wait/);
    expect(page).not.toMatch(/gave nothing back/i);

    const table = tabletopReady('p35-hale', 22);
    const haleLine = 'Talk to Hale Jessop.';
    const halePacket = buildCompletedEventPacket(table, haleLine, { typed: true });
    const hale = 'Hale said nothing at all. Hale Jessop said, "The ford is quiet."';
    expect(validateWriterDraft(hale, draftCheck({ ...table, completedEvent: halePacket }, haleLine)).some((issue) => issue.mandatory)).toBe(true);
  });

  it('Tabletop T47 surroundings inspection is not a crafted-work claim', () => {
    const table = tabletopReady('p35-t47', 47, { activeEncounter: null, sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hale Jessop', 'Edda Marl'], props: [], lastBeat: '', updatedTurn: 47 } });
    const line = 'Inspect the immediate surroundings';
    expect(resolveClaimedWork(table, line).claimed).toBe(false);
    const sealed = sealSettledTurn(table, line);
    expect(sealed.kind).toBe('observe');
    expect(sealed.fact ?? '').not.toMatch(/No crafted work is on the record to inspect/);
    const page = finalizeWriterPage(
      { ...table, completedEvent: buildCompletedEventPacket(table, line, { typed: true }) },
      'Jax looked over the inn floor. Hale Jessop kept to the bench.',
      line,
    );
    expect(page).not.toMatch(/No crafted work is on the record to inspect/);
  });

  it('a missing-forge refusal is not printed twice', () => {
    const hall = rpgHall('p35-craft', 27);
    const sealed = sealSettledTurn(hall, 'I forge a nail.');
    expect((sealed.pageSlots ?? []).join(' ').match(/No nail was forged/gi)?.length ?? 0).toBe(1);
    expect(sealed.fact ?? '').toMatch(/No nail was forged/);
    const page = composeSettledPage({ ...hall, completedEvent: buildCompletedEventPacket(hall, 'I forge a nail.', { typed: true }) }, sealed.fact ?? '');
    expect(page.match(/No nail was forged/gi)?.length ?? 0).toBe(1);
    expect(page).toMatch(/no forge here/i);
  });

  it('LitRPG T85 travel composition does not stutter the road or destination', () => {
    const road = litrpgReady('p35-t85', 85);
    const sealed = sealSettledTurn(road, 'I walk on toward Spire Gate Plaza.');
    expect(sealed.kind).toBe('travel');
    expect(sealed.fact ?? '').not.toMatch(/the road is still ahead\.\s*the road is still ahead/i);
    const page = composeSettledPage(
      { ...road, completedEvent: buildCompletedEventPacket(road, 'I walk on toward Spire Gate Plaza.', { typed: true }) },
      'Jax set out the road is still ahead. the road is still ahead.',
    );
    expect(page).not.toMatch(/the road is still ahead\.\s*the road is still ahead/i);
    const plaza = litrpgReady('p35-t62', 62, {
      journey: {
        from: 'Floor 1 Antechamber',
        to: 'Spire Gate Plaza',
        origin: 'Floor 1 Antechamber',
        ground: 'road',
        terrain: 'road',
        legsDone: 0,
        legsTotal: 2,
        hoursPerLeg: 1,
        startedTurn: 62,
      },
    });
    const toward = sealSettledTurn(plaza, 'I walk on toward Spire Gate Plaza.');
    expect(toward.fact ?? '').toMatch(/Spire Gate Plaza/);
    expect(toward.fact ?? '').not.toMatch(/Spire Gate Plaza is still ahead\.\s*Spire Gate Plaza is still ahead/i);
    const composed = composeSettledPage(
      { ...plaza, completedEvent: buildCompletedEventPacket(plaza, 'I walk on toward Spire Gate Plaza.', { typed: true }) },
      'Jax set out toward Spire Gate Plaza. Spire Gate Plaza is still ahead.',
    );
    expect(composed.match(/Spire Gate Plaza is still ahead/gi)?.length ?? 0).toBeLessThanOrEqual(1);
  });

  it('Tabletop T23 loot comes from the defeated foe, not Jax', () => {
    const table = tabletopReady('p35-t23', 23, {
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Hale Jessop'],
        props: [],
        lastBeat: '',
        updatedTurn: 23,
        lastKill: { name: 'Bandit', turn: 23, outcome: 'victory', remains: true },
      },
    });
    const polished = polishStoryJoins(table, "Jax's body were leather armor, a light crossbow and a scimitar.");
    expect(polished).toMatch(/Bandit's body were leather armor/);
    expect(polished).not.toMatch(/Jax's body were/);
  });

  it('Tabletop T69 calling out a lie stays speech, not a missed sword swing', () => {
    const table = tabletopReady('p35-t69', 69);
    const line = 'I call out the lie.';
    expect(parsePlayerIntent(line, table).kind).not.toBe('attack');
    expect(parsePlayerSteps(line, sheetContextFromState(table)).steps.some((step) => step.action === 'attack')).toBe(false);
    const sealed = sealSettledTurn(table, line);
    expect(sealed.kind).not.toBe('attack');
    expect(sealed.fact ?? '').not.toMatch(/sword|swing|missed/i);
  });

  it('LitRPG T49 interface narration stays off ordinary scene prose', () => {
    const floor = litrpgReady('p35-t49', 49);
    const line = 'I wait.';
    const packet = buildCompletedEventPacket(floor, line, { typed: true });
    const leak = 'Jax waited on the road. The window painted itself behind Jax\'s eyes. Interface online.';
    const issues = validateWriterDraft(leak, draftCheck({ ...floor, completedEvent: packet }, line));
    expect(issues.some((issue) => issue.code === 'system' && issue.mandatory)).toBe(true);
    const page = finalizeWriterPage({ ...floor, completedEvent: packet }, leak, line);
    expect(page).not.toMatch(/Interface online|window painted itself/i);
  });

  it('engine-owned open talk names the respondent and does not publish a record sentence', () => {
    const hall = rpgHall('p35-owned', 7);
    const packet = buildCompletedEventPacket(hall, 'Talk to Rhea Fenwick.', { typed: true });
    const owned = engineOwnedWriterPage(hall, packet);
    expect(owned).toMatch(/Rhea Fenwick/);
    expect(owned).not.toMatch(RECORD);
    const sealed = finalizeWriterPage({ ...hall, completedEvent: packet }, owned, 'Talk to Rhea Fenwick.');
    expect(sealed).toMatch(/Rhea Fenwick/);
    expect(sealed).not.toMatch(RECORD);
  });
});
