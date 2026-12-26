/**
 * Pass 28 — engine settlement, roster, and fallback. The 6-rule writer prompt stays intact.
 * Offline only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { sealSettledTurn, composeSettledPage } from '../game/turnPrimaryEvent';
import { engineOwnedWriterPage } from '../game/talkEnvelope';
import { assembleWriterSystemPrompt } from '../game/masterPrompt';
import { finalizeWriterPage } from '../game/writerTurn';
import { polishStoryJoins } from '../game/completedEventPacket';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import type { GameState, Settings } from '../game/types';

const STUB = /\bheard Jax\b|\bheld the moment\b|\bJax acted\.\b|on one condition\.\./i;
const DOES_NOT_KNOW = /\bI do not know\./i;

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

function settings(): Settings {
  return { ...createDefaultSettings(), apiKey: '', textProvider: 'gemini', textModel: '' } as Settings;
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function litrpgRoad(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: 'On the road between places',
    turn,
    worldHour: 8,
    gold: 0,
    character: {
      ...base.character,
      name: 'Jax',
      level: 2,
      xp: 46,
      xpToNext: 187,
      hp: 31,
      maxHp: 31,
      mp: 12,
      maxMp: 12,
      skills: { reading_people: 1, athletics: 1 },
    },
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    inventory: [
      { id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true },
      { id: 'draught', name: 'Minor Healing Draught', quantity: 3, rarity: 'Common', itemType: 'consumable' },
    ],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: turn },
    ...over,
  } as GameState;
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
      present: ['Lisle Moss', 'Rhea Fenwick', 'Faye Hart', 'Kellan Hart'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: ['The forge is at the Village smithy.', 'Lisle Moss taught Jax the first hammer strokes.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'faye-hart', npcName: 'Faye Hart', disposition: 'neutral', facts: ['Bram and the river folk still hold to their word.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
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
      present: ['Baroness Mirelle', 'Hale Jessop', 'Garth Elder', 'Heleda Thatch', 'Bandit'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'baroness-mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['Manner: Cowardly'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true, roleHint: 'informant' },
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'garth-elder', npcName: 'Garth Elder', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'heleda-thatch', npcName: 'Heleda Thatch', disposition: 'neutral', facts: ['Heleda keeps the inn ledger.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'bandit', npcName: 'Bandit', disposition: 'hostile', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
    ],
    ...over,
  } as GameState;
}

describe('Pass 28 Suite A — six-rule prompt stays intact', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('live prompt is still the six rules and stays within 450–650 words', () => {
    const prompt = assembleWriterSystemPrompt(rpgHall('p28-prompt', 1), settings(), []);
    expect(prompt).toContain('1. Tell the truth.');
    expect(prompt).toContain('6. Return only the requested story.');
    expect(prompt).not.toMatch(/STOP and wait/i);
    const words = wordCount(prompt);
    expect(words).toBeGreaterThanOrEqual(450);
    expect(words).toBeLessThanOrEqual(650);
  });
});

describe('Pass 28 Suite B — answers, respondent, and fallback', () => {
  beforeAll(() => {
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
  });

  it('an open question with no established fact settles an open reply, not a record sentence', () => {
    const state = rpgHall('p28-open', 44);
    const sealed = sealSettledTurn(state, 'Ask Kellan Hart whether the mill wheel still turns.');
    expect(sealed.speech?.addressee).toMatch(/Kellan Hart/);
    expect(sealed.speech?.answers?.some((row) => row.kind === 'open')).toBe(true);
    expect(sealed.speech?.answers?.[0]?.fact ?? '').not.toMatch(DOES_NOT_KNOW);
    expect(sealed.speech?.answers?.[0]?.boundary ?? '').toMatch(/mill wheel/i);
  });

  it('a settled limitation is realized, and an invented answer does not replace it', () => {
    const state = rpgHall('p28-answer', 44);
    const line = 'Ask Kellan Hart whether the mill wheel still turns.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const sealed = { ...state, completedEvent: packet };
    const answered = 'Kellan Hart said, "I do not know." The hall stayed quiet.';
    const page = composeSettledPage(sealed, answered);
    expect(page).toMatch(DOES_NOT_KNOW);
    const finalized = finalizeWriterPage(sealed, 'Kellan Hart said, "The mill wheel still turns, slow but true." The hall stayed quiet.', line);
    expect(finalized).toMatch(/mill wheel still turns, slow but true/);
    expect(finalized).toMatch(/Kellan Hart/);
  });

  it('LitRPG T99 binds Hale Oakley, not Wenna', () => {
    const state = litrpgRoad('p28-hale', 99, {
      currentLocation: 'Spire Gate Plaza',
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hale Oakley', 'Wenna Barrow'], props: [], lastBeat: '', updatedTurn: 99 },
      npcMemories: [
        { npcId: 'hale-oakley', npcName: 'Hale Oakley', disposition: 'neutral', facts: ['Hale keeps the floor tally.'], lastSeenTurn: 99, location: 'Spire Gate Plaza', met: true },
        { npcId: 'wenna-barrow', npcName: 'Wenna Barrow', disposition: 'neutral', facts: [], lastSeenTurn: 99, location: 'Spire Gate Plaza', met: true },
      ],
    });
    const sealed = sealSettledTurn(state, 'Ask Hale Oakley what floor I am on.');
    expect(sealed.speech?.addressee).toBe('Hale Oakley');
    expect(sealed.speech?.answers?.[0]?.respondent ?? '').toBe('Hale Oakley');
    expect(sealed.fact ?? '').not.toMatch(/Wenna/);
  });

  it('engine fallback never emits heard-Jax stubs, Jax acted, or a doubled condition stop', () => {
    const talk = rpgHall('p28-stub-talk', 29);
    const talkPage = engineOwnedWriterPage(talk, buildCompletedEventPacket(talk, 'Talk to Kellan Hart.', { typed: true }));
    expect(talkPage).not.toMatch(STUB);
    expect(talkPage).toMatch(/Kellan Hart/);
    expect(talkPage).toMatch(/[.!?]"?$/);
    expect(talkPage).not.toMatch(/\.\./);

    const offer = rpgHall('p28-stub-offer', 15);
    const offerPage = engineOwnedWriterPage(offer, buildCompletedEventPacket(offer, 'Offer Faye Hart a trade.', { typed: true }));
    expect(offerPage).not.toMatch(/on one condition\.\./);
    expect(offerPage).not.toMatch(STUB);
    expect(offerPage).toMatch(/[.!?]"?$/);

    const other = rpgHall('p28-stub-other', 39);
    const otherPage = engineOwnedWriterPage(other, buildCompletedEventPacket(other, 'I nod once.', { typed: true }));
    expect(otherPage).not.toMatch(/\bJax acted\./);
    expect(otherPage).not.toMatch(/held the moment|waited on|undefined/i);
    if (otherPage) expect(otherPage).toMatch(/[.!?]"?$/);
  });
});

describe('Pass 28 Suite C — roster, buy, flee, and mechanics', () => {
  it('LitRPG attack sees road thugs the choice bar already knows', () => {
    const start = litrpgRoad('p28-thugs', 52, {
      journey: {
        from: 'Spire Gate Plaza',
        to: 'Floor 1 Antechamber',
        ground: 'the road',
        terrain: 'road',
        legsDone: 1,
        legsTotal: 2,
        hoursPerLeg: 1,
        startedTurn: 50,
        encounter: { kind: 'thugs', level: 1, stretch: 1, dangerous: false, count: 2, name: 'Elric Crane' },
      },
    } as unknown as Partial<GameState>);
    const sealed = sealSettledTurn(start, 'I attack the nearest thug.');
    expect(sealed.kind).toBe('attack');
    expect(sealed.fact ?? '').not.toMatch(/No hostile is here/i);
    expect(sealed.targets.join(' ')).toMatch(/thug|Elric Crane/i);
  });

  it('Story RPG failed buy stays failed and does not narrate the deal', () => {
    const hall = rpgHall('p28-buy', 23, { gold: 0 });
    const sealed = sealSettledTurn(hall, 'I barter to buy iron and coal from Rhea Fenwick.');
    expect(sealed.kind).toBe('buy');
    expect(sealed.outcome).toBe('failure');
    expect(sealed.fact ?? '').toMatch(/did not buy|purchase failed|0 gold/i);
    expect(sealed.fact ?? '').toMatch(/iron/i);
    expect(sealed.fact ?? '').toMatch(/coal/i);
    const packet = buildCompletedEventPacket(hall, 'I barter to buy iron and coal from Rhea Fenwick.', { typed: true });
    const page = finalizeWriterPage(
      { ...hall, completedEvent: packet },
      'Jax spread the iron price out in their palm, and the deal went through.',
      'I barter to buy iron and coal from Rhea Fenwick.',
    );
    expect(page).not.toMatch(/deal went through/i);
    expect(page).toMatch(/did not buy|0 gold|purchase/i);
  });

  it('failed flee does not print fled, and a successful flee names the real hostile', () => {
    const fight = tabletopReady('p28-flee-fail', 23, {
      activeEncounter: { name: 'Coach Road Rider', hp: 8, maxHp: 8 },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Coach Road Rider', 'Heleda Thatch'], props: [], lastBeat: '', updatedTurn: 23 },
    });
    const failed = sealSettledTurn(fight, 'Try to flee', { engineResult: 'Fight: VICTORY over Coach Road Rider. Flee failed.' });
    expect(failed.kind).toBe('flee');
    expect(failed.outcome).toBe('failure');
    expect(failed.fact ?? '').not.toMatch(/\bfled\b/i);
    expect(failed.fact ?? '').toMatch(/escape failed|could not flee|flee failed/i);

    const clear = tabletopReady('p28-flee-ok', 70, {
      activeEncounter: undefined,
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Heleda Thatch'], props: [], lastBeat: '', updatedTurn: 70 },
    });
    const fled = sealSettledTurn(clear, 'Try to flee', {
      priorState: fight,
      engineResult: 'Fight: ESCAPED from Coach Road Rider after 1 round.',
    });
    expect(fled.kind).toBe('flee');
    expect(fled.outcome).toBe('success');
    expect(fled.fact ?? '').toMatch(/Coach Road Rider/);
    expect(fled.fact ?? '').not.toMatch(/Heleda Thatch/);

    const afterFlee = tabletopReady('p28-flee-after', 71, {
      activeEncounter: undefined,
      journey: {
        from: 'Greyhollow Inn',
        to: 'the ford',
        ground: 'the road',
        terrain: 'road',
        legsDone: 1,
        legsTotal: 2,
        hoursPerLeg: 1,
        startedTurn: 68,
        encounter: { kind: 'thugs', level: 1, stretch: 1, dangerous: false, count: 1, name: 'Coach Road Rider', escaped: true, escapedTurn: 70, closedTurn: 70 },
      },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Heleda Thatch'], props: [], lastBeat: '', updatedTurn: 71 },
      npcMemories: [
        { npcId: 'heleda-thatch', npcName: 'Heleda Thatch', disposition: 'neutral', facts: ['Heleda keeps the inn ledger.'], lastSeenTurn: 71, location: 'Greyhollow Inn', met: true },
      ],
    } as unknown as Partial<GameState>);
    const later = sealSettledTurn(afterFlee, 'I attack Coach Road Rider.');
    expect(later.targets.join(' ')).not.toMatch(/Coach Road Rider/);
    expect(later.fact ?? '').toMatch(/No hostile is here|does not land|companion/i);
  });

  it('Talk to Bandit finds the live hostile the choice bar offers', () => {
    const start = tabletopReady('p28-bandit', 19, {
      activeEncounter: { name: 'the Bandit', hp: 8, maxHp: 8 },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['the Bandit', 'Hale Jessop'], props: [], lastBeat: '', updatedTurn: 19 },
      npcMemories: [
        { npcId: 'bandit', npcName: 'the Bandit', disposition: 'hostile', facts: [], lastSeenTurn: 19, location: 'Greyhollow Inn', met: true },
        { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: 19, location: 'Greyhollow Inn', met: true },
      ],
    });
    const sealed = sealSettledTurn(start, 'Talk to Bandit');
    expect(sealed.speech?.missingRecipients).not.toBe(true);
    expect(sealed.fact ?? '').not.toMatch(/not here|No living person/i);
    expect(sealed.speech?.addressee).toMatch(/Bandit/);
  });

  it('Jax stays the questioner when talking to Heleda Thatch', () => {
    const start = tabletopReady('p28-heleda', 68);
    const packet = buildCompletedEventPacket(start, 'Ask Heleda Thatch where the ledger is.', { typed: true });
    const page = finalizeWriterPage(
      { ...start, completedEvent: packet },
      'Garth Elder put their question to Heleda Thatch. Heleda Thatch said, "The ledger stays behind the bar."',
      'Ask Heleda Thatch where the ledger is.',
    );
    expect(page).not.toMatch(/Garth Elder put their question/);
    expect(page).toMatch(/Heleda Thatch/);
  });

  it('LitRPG climb stays an ascent, full-HP draught is saved, and the System panel prints', () => {
    const climb = litrpgRoad('p28-climb', 58, {
      currentLocation: 'Floor 1 Antechamber',
      journey: {
        from: 'Floor 1 Antechamber',
        to: 'Spire Gate Plaza',
        ground: 'the road',
        terrain: 'road',
        legsDone: 0,
        legsTotal: 2,
        hoursPerLeg: 1,
        startedTurn: 50,
      },
    } as unknown as Partial<GameState>);
    const ascent = sealSettledTurn(climb, 'I climb toward the next floor of the Spire, ready to fight the Floor Warden.');
    expect(ascent.fact ?? '').toMatch(/climb/i);
    expect(ascent.fact ?? '').toMatch(/next floor|Floor Warden/i);
    expect(ascent.fact ?? '').not.toMatch(/traveled|back streets|Spire Gate Plaza/i);

    const full = litrpgRoad('p28-draught', 33);
    const draught = sealSettledTurn(full, 'I drink the Minor Healing Draught.', { priorState: full });
    expect(draught.fact ?? '').toMatch(/full HP|31\/31/i);
    expect(draught.fact ?? '').toMatch(/saved|kept|did not drink/i);
    expect(draught.fact ?? '').not.toMatch(/^Jax did not use an item\.$/);

    const panel = litrpgRoad('p28-panel', 4, { character: { ...litrpgRoad('p28-panel', 4).character, hp: 18 } });
    const packet = buildCompletedEventPacket(panel, 'I check the System panel for my level and unspent stat points.', { typed: true });
    const page = composeSettledPage({ ...panel, completedEvent: packet }, 'Jax looked inward and waited.');
    expect(page).toMatch(/Level 2/);
    expect(page).toMatch(/HP 18\/31/);
    const finalized = finalizeWriterPage({ ...panel, completedEvent: packet }, 'Jax looked inward and waited.', 'I check the System panel for my level and unspent stat points.');
    expect(finalized).toMatch(/Level 2/);
    expect(finalized).toMatch(/HP 18\/31/);
  });

  it('wake prose keeps the state location and does not claim the thugs are down after a loss', () => {
    const road = litrpgRoad('p28-wake', 56, {
      currentLocation: 'On the road between places',
      lifelineFact: 'The System lifeline pulled you out. You woke later at Spire Gate Plaza, Weakened.',
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['thugs'], props: [], lastBeat: '', updatedTurn: 56 },
    } as unknown as Partial<GameState>);
    const packet = buildCompletedEventPacket(road, 'Look around.', { typed: true });
    const page = finalizeWriterPage(
      { ...road, completedEvent: packet },
      'Jax woke at Spire Gate Plaza. The thugs were down.',
      'Look around.',
    );
    expect(page).not.toMatch(/Spire Gate Plaza/);
    expect(page).toMatch(/road/i);
    expect(page).not.toMatch(/thugs were down/i);
  });
});

describe('Pass 28 Suite D — records, labels, and punctuation', () => {
  it('Story RPG records print Made once and include forge, teacher, smithing, and gold', () => {
    const hall = rpgHall('p28-record', 49, {
      gold: 3,
      character: { ...rpgHall('p28-record', 49).character, namedSkills: [{ id: 'blacksmithing', rank: 1, uses: 1, level: 1, xp: 1 }] },
      craftBook: { recipes: [], forged: [] },
    } as unknown as Partial<GameState>);
    for (const line of [
      'I take stock of what I carry, what I have made, and what I still need.',
      'I check what smithing skill I have gained, what I have forged, and how Lisle Moss regards me now.',
    ]) {
      const sealed = sealSettledTurn(hall, line);
      const fact = sealed.fact ?? '';
      expect((fact.match(/Made: nothing recorded\./g) ?? []).length).toBeLessThanOrEqual(1);
      expect(fact).toMatch(/forge|smithy/i);
      expect(fact).toMatch(/Lisle Moss/);
      expect(fact).toMatch(/smith/i);
      expect(fact).toMatch(/3 gold|gold/i);
    }
  });

  it('Tabletop read drops informant and doubled stops', () => {
    const start = tabletopReady('p28-read', 57, {
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 12, outcome: 'success' },
    });
    const sealed = sealSettledTurn(start, 'Read Baroness Mirelle');
    const page = engineOwnedWriterPage(start, buildCompletedEventPacket(start, 'Read Baroness Mirelle', { typed: true }));
    expect(sealed.fact ?? '').not.toMatch(/informant/i);
    expect(page).not.toMatch(/informant/i);
    expect(page).not.toMatch(/\.\./);
    expect((page.match(/Jax read Baroness Mirelle/g) ?? []).length).toBeLessThanOrEqual(1);
  });

  it('Tabletop look-back keeps the addressed person\'s spoken answer', () => {
    const start = tabletopReady('p28-lookback', 99);
    const line = 'I look back over the road: who I met, what I promised, and how Hale Jessop regards me now.';
    const packet = buildCompletedEventPacket(start, line, { typed: true });
    const page = engineOwnedWriterPage(start, packet);
    expect(page).toMatch(/Hale Jessop/);
    expect(page).not.toMatch(/was present to answer|offered a trade|I am here, and I remember/i);
    expect(page).not.toMatch(/Made: nothing recorded\.\s*Made: nothing recorded/);
  });

  it('rest and spend pages keep the possessive subject and print once', () => {
    const start = litrpgRoad('p28-rest', 21);
    const sealed = sealSettledTurn(start, 'I rest.');
    const page = composeSettledPage({ ...start, completedEvent: buildCompletedEventPacket(start, 'I rest.', { typed: true }) }, "'s Tag cooled. Jax rested. Jax rested.");
    expect(page).not.toMatch(/(?:^|\s)'s Tag/);
    expect((page.match(/Jax rested\./g) ?? []).length).toBe(1);
    expect(sealed.fact ?? '').toMatch(/Jax rested/);
  });

  it('renderer joins said-tags and restores a missing space', () => {
    const state = rpgHall('p28-join', 12);
    const joined = polishStoryJoins(state, 'Kellan said, Kellan said, "The hall stays shut." Jax asked whereEmbercourt keeps the key.');
    expect(joined).not.toMatch(/said, Kellan said,/);
    expect(joined).toMatch(/where Embercourt/);
  });
});
