/**
 * Pass 29 — canned fallbacks, road labels, mechanics, and leaked assembly.
 * Astra's 6-rule writer prompt stays intact. Offline only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { sealSettledTurn, composeSettledPage } from '../game/turnPrimaryEvent';
import { engineOwnedWriterPage, spokenLinesCoverObligations } from '../game/talkEnvelope';
import { assembleWriterSystemPrompt } from '../game/masterPrompt';
import { finalizeWriterPage } from '../game/writerTurn';
import { polishStoryJoins } from '../game/completedEventPacket';
import { finalSceneOptionChips } from '../game/finalOptions';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import { UNDERWAY_HERE } from '../game/locationName';
import type { GameState, Settings } from '../game/types';

const CANNED = /I heard you, and I will answer from what I know of/i;
const STUBS = /answered Jax and stayed in the talk|heard the offer and named no terms yet|kept the turn moving|kept watch|refused to answer/i;
const ROAD = /On the road between places/i;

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
    currentLocation: UNDERWAY_HERE,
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
      attributes: { STR: 14, DEX: 12, CON: 13, INT: 10, WIS: 11, CHA: 10 },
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
    journey: {
      from: 'Spire Gate Plaza',
      to: 'Floor 1 Antechamber',
      origin: 'Spire Gate Plaza',
      ground: 'the road',
      terrain: 'road',
      legsDone: 1,
      legsTotal: 2,
      hoursPerLeg: 1,
      startedTurn: 50,
    },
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
      present: ['Lisle Moss', 'Rhea Fenwick', 'Faye Hart', 'Kellan Hart', 'Col'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: ['The forge is at the Village smithy.', 'Lisle Moss taught Jax the first hammer strokes.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'faye-hart', npcName: 'Faye Hart', disposition: 'neutral', facts: ['Bram and the river folk still hold to their word.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'col', npcName: 'Col', disposition: 'neutral', facts: ['Col keeps the east door.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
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
      present: ['Baroness Mirelle', 'Hale Jessop', 'Garth Elder', 'Heleda Thatch', 'Faye Hart', 'Bandit'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'baroness-mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['Manner: Cowardly'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true, roleHint: 'informant' },
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'garth-elder', npcName: 'Garth Elder', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'heleda-thatch', npcName: 'Heleda Thatch', disposition: 'neutral', facts: ['Heleda keeps the inn ledger.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'faye-hart', npcName: 'Faye Hart', disposition: 'neutral', facts: ['Faye promised to watch the river road.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'bandit', npcName: 'Bandit', disposition: 'hostile', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
    ],
    ...over,
  } as GameState;
}

describe('Pass 29 Suite A — six-rule prompt stays intact', () => {
  beforeAll(() => {
    installNodeShims();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
  });

  it('live prompt is still the six rules and stays within 450–650 words', () => {
    const prompt = assembleWriterSystemPrompt(rpgHall('p29-prompt', 1), settings());
    expect(wordCount(prompt)).toBeGreaterThanOrEqual(450);
    expect(wordCount(prompt)).toBeLessThanOrEqual(650);
    expect(prompt).toMatch(/six rules|Rule 1|1\./i);
  });
});

describe('Pass 29 Suite B — canned fallbacks and over-strict talk checks', () => {
  it('genuine addressed dialogue covers an open question without keyword echoes', () => {
    const hall = rpgHall('p29-cover', 44);
    const line = 'Ask Kellan Hart whether the mill wheel still turns.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const covered = spokenLinesCoverObligations(
      [{ speaker: 'Kellan Hart', words: 'Come back after dusk and I will show you the yard.' }],
      packet,
    );
    expect(covered).toBe(true);
    const sealed = { ...hall, completedEvent: packet };
    const page = composeSettledPage(sealed, 'Kellan Hart said, "Come back after dusk and I will show you the yard." The hall stayed quiet.');
    expect(page).toMatch(/after dusk/);
    expect(page).not.toMatch(CANNED);
    expect(page.indexOf('still turns true')).toBeLessThan(page.search(CANNED) === -1 ? page.length : page.search(CANNED));
    expect(page).not.toMatch(/I heard you/i);
  });

  it('a real writer answer is never prepended with a canned heard-you line', () => {
    const hall = rpgHall('p29-prepend', 58);
    const line = 'Ask Lisle Moss to point me to the Embercourt smithy.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const answered = '"Take the lane past the well," Lisle Moss said. "The smithy is the low building with the red door."';
    const page = finalizeWriterPage({ ...hall, completedEvent: packet }, answered, line);
    expect(page).toMatch(/red door/);
    expect(page).not.toMatch(CANNED);
    expect(page).not.toMatch(/of to point me/i);
  });

  it('open questions, offers, and talk never settle or fall back to canned stubs', () => {
    const hall = rpgHall('p29-settle', 15);
    const ask = sealSettledTurn(hall, 'Ask Kellan Hart whether I am a blacksmith yet.');
    expect(ask.fact ?? '').not.toMatch(CANNED);
    expect(ask.fact ?? '').not.toMatch(/of whether I am a blacksmith yet/i);
    expect((ask.speech?.answers ?? []).map((row) => row.fact).join(' ')).not.toMatch(CANNED);

    const offer = sealSettledTurn(hall, 'Offer Faye Hart a trade.');
    expect(offer.fact ?? '').not.toMatch(STUBS);
    const talk = sealSettledTurn(hall, 'Talk to Kellan Hart.');
    expect(talk.fact ?? '').not.toMatch(STUBS);

    const askPage = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'Ask Kellan Hart whether I am a blacksmith yet.', { typed: true }));
    const offerPage = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'Offer Faye Hart a trade.', { typed: true }));
    const talkPage = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'Talk to Kellan Hart.', { typed: true }));
    const otherPage = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'I nod once.', { typed: true }));
    for (const page of [askPage, offerPage, talkPage, otherPage]) {
      expect(page).not.toMatch(CANNED);
      expect(page).not.toMatch(STUBS);
      expect(page).not.toMatch(/stayed quiet\.$/);
      expect(page).toMatch(/[.!?]"?$/);
    }
  });
});

describe('Pass 29 Suite C — road labels are never place names', () => {
  it('travel and wait never render On the road between places or between X and X', () => {
    const road = litrpgRoad('p29-road', 58);
    const travel = sealSettledTurn(road, 'I walk on toward Floor 1 Antechamber.');
    const wait = sealSettledTurn(road, 'I wait.');
    const travelPage = engineOwnedWriterPage(road, buildCompletedEventPacket(road, 'I walk on toward Floor 1 Antechamber.', { typed: true }));
    const waitPage = finalizeWriterPage(
      { ...road, completedEvent: buildCompletedEventPacket(road, 'I wait.', { typed: true }) },
      `Jax waited at ${UNDERWAY_HERE}. The road ran between ${UNDERWAY_HERE} and ${UNDERWAY_HERE}.`,
      'I wait.',
    );
    for (const text of [travel.fact ?? '', wait.fact ?? '', travelPage, waitPage]) {
      expect(text).not.toMatch(ROAD);
      expect(text).not.toMatch(/between On the road between places and On the road between places/i);
      expect(text).not.toMatch(/set out toward On the road between places/i);
      expect(text).not.toMatch(/waited at On the road between places/i);
    }
    expect(travel.fact ?? '').toMatch(/Floor 1 Antechamber|Spire Gate Plaza|road/i);
  });
});

describe('Pass 29 Suite D — panel, spend, flee, dead offers, and records', () => {
  it('opening the System panel prints level, stats, and skills', () => {
    const panel = litrpgRoad('p29-panel', 4, {
      currentLocation: 'Floor 1 Antechamber',
      journey: undefined,
      character: { ...litrpgRoad('p29-panel', 4).character, hp: 18 },
    });
    const line = 'I open the System panel.';
    const sealed = sealSettledTurn(panel, line);
    expect(sealed.kind).toBe('system-read');
    const page = finalizeWriterPage(
      { ...panel, completedEvent: buildCompletedEventPacket(panel, line, { typed: true }) },
      'Jax walked back to the antechamber.',
      line,
    );
    expect(page).toMatch(/Level 2/);
    expect(page).toMatch(/STR 14/);
    expect(page).toMatch(/Skills:/);
    expect(page).toMatch(/HP 18\/31/);
  });

  it('a Strength spend prints a clean raise instead of a raw arrow dump', () => {
    const before = litrpgRoad('p29-spend', 21, {
      currentLocation: 'Floor 1 Antechamber',
      journey: undefined,
      character: {
        ...litrpgRoad('p29-spend', 21).character,
        attributes: { STR: 14, DEX: 12, CON: 13, INT: 10, WIS: 11, CHA: 10 },
        statAllocations: [],
      },
    });
    const after = {
      ...before,
      character: {
        ...before.character,
        attributes: { ...before.character.attributes, STR: 15 },
        statAllocations: [{ bonus: { STR: 1 } }],
      },
    } as GameState;
    const sealed = sealSettledTurn(after, 'I put a free stat point into Strength.', { priorState: before });
    expect(sealed.kind).toBe('stat-spend');
    expect(sealed.fact ?? '').toMatch(/Strength|STR/);
    expect(sealed.fact ?? '').not.toMatch(/\+1 STR \(14 → 15\)/);
    expect(sealed.fact ?? '').toMatch(/14.*15|from 14 to 15/i);
  });

  it('a successful flee clears Coach Road Rider from the next scene and chips', () => {
    const fight = tabletopReady('p29-flee', 70, {
      activeEncounter: { name: 'Coach Road Rider', hp: 8, maxHp: 8 },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Coach Road Rider', 'Heleda Thatch'], props: [], lastBeat: '', updatedTurn: 70 },
    });
    const fled = sealSettledTurn(fight, 'Try to flee', { engineResult: 'Fight: ESCAPED from Coach Road Rider after 1 round.' });
    expect(fled.fact ?? '').toMatch(/fled from Coach Road Rider/i);

    const after = tabletopReady('p29-flee-after', 71, {
      activeEncounter: undefined,
      currentLocation: UNDERWAY_HERE,
      npcMemories: [
        { npcId: 'heleda-thatch', npcName: 'Heleda Thatch', disposition: 'neutral', facts: ['Heleda keeps the inn ledger.'], lastSeenTurn: 71, location: 'Greyhollow Inn', met: true },
      ],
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
    } as unknown as Partial<GameState>);
    const chips = finalSceneOptionChips(after, ['Look around', 'Wait a moment', 'Talk to Heleda Thatch']);
    expect(chips.map((chip) => chip.label).join(' ')).not.toMatch(/Confront Coach Road Rider/);
    const attack = sealSettledTurn(after, 'I attack Coach Road Rider.');
    expect(attack.targets.join(' ')).not.toMatch(/Coach Road Rider/);
    expect(attack.fact ?? '').toMatch(/No hostile is here|does not land/i);
  });

  it('a failed flee that ends in a fight win keeps the victory and level-up', () => {
    const before = tabletopReady('p29-flee-win', 95, {
      activeEncounter: { name: 'Coach Road Rider', hp: 8, maxHp: 8 },
      character: { ...tabletopReady('p29-flee-win', 95).character, name: 'Jax', level: 1, xp: 90, xpToNext: 100 },
    });
    const after = {
      ...before,
      activeEncounter: undefined,
      character: { ...before.character, level: 2, xp: 10, xpToNext: 200 },
      sceneFacts: { ...before.sceneFacts!, lastKill: { name: 'Coach Road Rider', outcome: 'victory', turn: 95, remains: true } },
    } as GameState;
    const sealed = sealSettledTurn(after, 'Try to flee', {
      priorState: before,
      engineResult: 'Fight: VICTORY over Coach Road Rider. Flee failed. Level up.',
    });
    expect(sealed.fact ?? '').toMatch(/escape failed|could not flee|flee failed/i);
    expect(sealed.fact ?? '').toMatch(/Coach Road Rider|victory|won|down/i);
    expect(sealed.fact ?? '').toMatch(/Level 2|level/i);
    expect(sealed.progression?.leveled || /Level 2/.test(sealed.fact ?? '')).toBeTruthy();
  });

  it('a killed hostile is not offered as a talk or barter target', () => {
    const dead = tabletopReady('p29-dead', 52, {
      activeEncounter: undefined,
      defeatedFoes: ['Bandit'],
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Hale Jessop', 'Bandit'],
        props: [],
        lastBeat: '',
        updatedTurn: 52,
        lastKill: { name: 'Bandit', outcome: 'victory', turn: 51, remains: true },
      },
    });
    const chips = finalSceneOptionChips(dead, ['Look around', 'Talk to Bandit', 'Offer Bandit a trade', 'Talk to Hale Jessop']);
    const labels = chips.map((chip) => chip.label).join(' | ');
    expect(labels).not.toMatch(/Talk to Bandit|Offer Bandit|Barter with Bandit/i);
    const offer = sealSettledTurn(dead, 'I offer the Bandit a trade.');
    expect(offer.fact ?? '').not.toMatch(/recipient is not here/i);
  });

  it('records print once, Tabletop omits smithing rank 0, and Faye Hart answers', () => {
    const hall = rpgHall('p29-record', 49);
    const stock = sealSettledTurn(hall, 'I take stock of what I carry, what I have made, and what I still need.');
    expect((stock.fact ?? '').match(/Made: nothing recorded\./g) ?? []).toHaveLength(1);
    const stockPage = composeSettledPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, 'I take stock of what I carry, what I have made, and what I still need.', { typed: true }) },
      `${stock.fact} ${stock.fact} ${stock.fact} ${stock.fact}`,
    );
    expect((stockPage.match(/Made: nothing recorded\./g) ?? []).length).toBe(1);
    expect((stockPage.match(/Gold: 0\./g) ?? []).length).toBe(1);

    const table = tabletopReady('p29-table-record', 99);
    const look = 'I look back over the road: who I met, what I promised, and how Faye Hart regards me now.';
    const sealed = sealSettledTurn(table, look);
    expect(sealed.fact ?? '').not.toMatch(/Smithing: Blacksmithing rank 0/);
    const page = finalizeWriterPage(
      { ...table, completedEvent: buildCompletedEventPacket(table, look, { typed: true }) },
      `${sealed.fact ?? ''} Faye Hart said, "The river road stays watched, and I have not forgotten."`,
      look,
    );
    expect(page).toMatch(/Faye Hart/);
    expect(page).toMatch(/river road stays watched/);
    expect(page).not.toMatch(/I am here, and I remember/);
    expect(page).not.toMatch(/Smithing: Blacksmithing rank 0/);
  });
});

describe('Pass 29 Suite E — leaked labels, contradictions, and assembly', () => {
  it('internal addressed and Insight read labels stay off the page', () => {
    const table = tabletopReady('p29-label', 56, {
      lastCheckResult: { label: 'Insight', d20s: [8], kept: 8, advState: 'normal', mods: [], total: 8, dc: 12, outcome: 'failure' },
    });
    const sealed = sealSettledTurn(table, 'Read Baroness Mirelle');
    const page = finalizeWriterPage(
      { ...table, completedEvent: buildCompletedEventPacket(table, 'Read Baroness Mirelle', { typed: true }) },
      'Jax read Baroness Mirelle addressed. The hall stayed quiet.',
      'Read Baroness Mirelle',
    );
    expect(sealed.fact ?? '').not.toMatch(/\baddressed\b/);
    expect(page).not.toMatch(/\baddressed\b/);

    const lit = litrpgRoad('p29-insight-leak', 99, {
      currentLocation: 'Spire Gate Plaza',
      journey: undefined,
      lastCheckResult: { label: 'Insight', d20s: [6], kept: 6, advState: 'normal', mods: [], total: 6, dc: 12, outcome: 'failure' },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hale Oakley'], props: [], lastBeat: '', updatedTurn: 99 },
      npcMemories: [
        { npcId: 'hale-oakley', npcName: 'Hale Oakley', disposition: 'neutral', facts: ['Insight read: they gave nothing away.'], lastSeenTurn: 99, location: 'Spire Gate Plaza', met: true },
      ],
    });
    const ask = finalizeWriterPage(
      { ...lit, completedEvent: buildCompletedEventPacket(lit, 'Ask Hale Oakley what floor I am on.', { typed: true }) },
      'Hale Oakley said, "Insight read: they gave nothing away."',
      'Ask Hale Oakley what floor I am on.',
    );
    expect(ask).not.toMatch(/Insight read:/i);
  });

  it('failed insight and silence do not contradict a later tell or spoken reply', () => {
    const lit = litrpgRoad('p29-contra', 28, {
      currentLocation: 'Spire Gate Plaza',
      journey: undefined,
      lastCheckResult: { label: 'Insight', d20s: [7], kept: 7, advState: 'normal', mods: [], total: 7, dc: 12, outcome: 'failure' },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hale Oakley'], props: [], lastBeat: '', updatedTurn: 28 },
    });
    const readPage = finalizeWriterPage(
      { ...lit, completedEvent: buildCompletedEventPacket(lit, 'Read Hale Oakley', { typed: true }) },
      'Hale Oakley gave nothing away. Jax caught the small tell in the pause.',
      'Read Hale Oakley',
    );
    expect(readPage).not.toMatch(/gave nothing away[\s\S]*caught the small tell/i);

    const hall = rpgHall('p29-col', 42);
    const talkPage = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, 'Talk to Col.', { typed: true }) },
      'Col gave no reply. Col said, "The east door stays barred until dusk."',
      'Talk to Col.',
    );
    expect(talkPage).not.toMatch(/gave no reply/i);
    expect(talkPage).toMatch(/east door stays barred/);
  });

  it('insight fallbacks vary and assembly defects are cleaned', () => {
    const first = tabletopReady('p29-tell-a', 38, {
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 12, outcome: 'success' },
    });
    const second = tabletopReady('p29-tell-b', 57, {
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 12, outcome: 'success' },
    });
    const a = sealSettledTurn(first, 'Read Garth Elder').insight?.tell ?? '';
    const b = sealSettledTurn(second, 'Read Hale Jessop').insight?.tell ?? '';
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
    expect(a === 'Garth Elder keeps a guarded stillness' && b === 'Hale Jessop keeps a guarded stillness').toBe(false);

    const hall = rpgHall('p29-grammar', 1);
    const cleaned = [
      polishStoryJoins(hall, 'Jax read the law of the to Floor Law.'),
      polishStoryJoins(hall, 'The hall stayed quiet..'),
      polishStoryJoins(hall, 'Jax walked on. The travel step resolved as done.'),
      polishStoryJoins(hall, 'No any cores remained in the bag.'),
      polishStoryJoins(hall, 'Jax put them down lie leather armor.'),
      polishStoryJoins(hall, 'A river ford turning green a river ford turning green stayed quiet.'),
      polishStoryJoins(hall, 'Hale said, "The ford stays watched.'),
      polishStoryJoins(hall, 'The empty-grouped pack stayed shut.'),
    ].join(' | ');
    expect(cleaned).not.toMatch(/of the to Floor Law/);
    expect(cleaned).not.toMatch(/quiet\.\./);
    expect(cleaned).not.toMatch(/travel step resolved as done/);
    expect(cleaned).not.toMatch(/No any cores/);
    expect(cleaned).not.toMatch(/put them down lie leather armor/);
    expect(cleaned).not.toMatch(/a river ford turning green a river ford turning green/);
    expect(cleaned).not.toMatch(/empty-grouped/);
    expect((cleaned.match(/"/g) ?? []).length % 2).toBe(0);
  });
});
