/**
 * Pass 30 — talk-strip, record dumps, addressed leaks, and remaining settlement faults.
 * Astra's 6-rule writer prompt stays intact. Offline only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket, proseBreaksMechanicalTruth, polishStoryJoins } from '../game/completedEventPacket';
import { sealSettledTurn, composeSettledPage } from '../game/turnPrimaryEvent';
import { engineOwnedWriterPage } from '../game/talkEnvelope';
import { assembleWriterSystemPrompt } from '../game/masterPrompt';
import { finalizeWriterPage } from '../game/writerTurn';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import { UNDERWAY_HERE } from '../game/locationName';
import { classifySocialSkillAttempt, resolveSocialSkillAttempt } from '../game/socialSkillAttempt';
import { resolveTypedFreeText } from '../game/typedFreeText';
import type { GameState, Settings } from '../game/types';

const STUB = /answered Jax\.\s*Jax stayed on|Jax stayed on /i;
const ROAD_DEST = /toward the road\b|road to the road|On road between places|set out toward the road/i;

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
      present: ['Lisle Moss', 'Sefa Coyne', 'Faye Hart', 'Kellan Hart'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: ['The forge is at the Village smithy.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'sefa-coyne', npcName: 'Sefa Coyne', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'faye-hart', npcName: 'Faye Hart', disposition: 'neutral', facts: ['Faye promised to watch the river road.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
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
      present: ['Baroness Mirelle', 'Hale Jessop', 'Faye Hart', 'Bandit'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'baroness-mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['Manner: addressed'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true, roleHint: 'informant' },
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'faye-hart', npcName: 'Faye Hart', disposition: 'neutral', facts: ['Faye promised to watch the river road.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'bandit', npcName: 'Bandit', disposition: 'hostile', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
    ],
    ...over,
  } as GameState;
}

function litrpgReady(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: 'Floor 1 Antechamber',
    turn,
    gold: 0,
    character: {
      ...base.character,
      name: 'Jax',
      level: 2,
      xp: 46,
      xpToNext: 187,
      hp: 18,
      maxHp: 31,
      mp: 12,
      maxMp: 12,
      attributes: { STR: 14, DEX: 12, CON: 13, INT: 10, WIS: 11, CHA: 10 },
    },
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    ...over,
  } as GameState;
}

describe('Pass 30 Suite A — six-rule prompt stays intact', () => {
  beforeAll(() => {
    installNodeShims();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
  });

  it('live prompt is still the six rules and stays within 450–650 words', () => {
    const prompt = assembleWriterSystemPrompt(rpgHall('p30-prompt', 1), settings());
    expect(wordCount(prompt)).toBeGreaterThanOrEqual(450);
    expect(wordCount(prompt)).toBeLessThanOrEqual(650);
    expect(prompt).toMatch(/six rules|Rule 1|1\./i);
  });
});

describe('Pass 30 Suite B — quoted forge/nail/vouch replies survive finalize', () => {
  it('quoted NPC replies that mention forge, nail, or vouch survive Story RPG and Tabletop', () => {
    const hall = rpgHall('p30-forge', 15);
    const ask = 'Ask Lisle Moss to point me to the Embercourt smithy.';
    const askDraft = 'Lisle Moss said, "The castle forge is past the well, through the east gate." The hall stayed quiet.';
    const askPage = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, ask, { typed: true }) },
      askDraft,
      ask,
    );
    expect(proseBreaksMechanicalTruth(undefined, hall, askDraft)).toBe(false);
    expect(askPage).toMatch(/castle forge is past the well/);
    expect(askPage).toMatch(/east gate/);
    expect(askPage).not.toMatch(STUB);

    const talk = 'Talk to Lisle Moss.';
    const talkDraft = 'Lisle Moss said, "I can spare a nail if the shoe splits on the road." Jax waited.';
    const talkPage = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, talk, { typed: true }) },
      talkDraft,
      talk,
    );
    expect(talkPage).toMatch(/spare a nail/);
    expect(talkPage).not.toMatch(STUB);

    const table = tabletopReady('p30-vouch', 14);
    const vouch = 'Ask Hale Jessop to vouch for me with Baroness Mirelle.';
    const vouchDraft = 'Hale Jessop said, "I will vouch for you at the inn door if she asks." The room stayed quiet.';
    const vouchPage = finalizeWriterPage(
      { ...table, completedEvent: buildCompletedEventPacket(table, vouch, { typed: true }) },
      vouchDraft,
      vouch,
    );
    expect(vouchPage).toMatch(/vouch for you at the inn door/);
    expect(vouchPage).not.toMatch(STUB);
  });

  it('engine-owned talk pages never emit answered-Jax stay stubs', () => {
    const hall = rpgHall('p30-owned', 31, {
      npcMemories: [
        { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: [], lastSeenTurn: 31, location: 'Ash Hall', met: true },
      ],
    });
    const page = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'Talk to Kellan Hart.', { typed: true }));
    expect(page).not.toMatch(/answered Jax/i);
    expect(page).not.toMatch(/stayed on/i);
    expect(page).not.toMatch(STUB);
    expect(page.length).toBeGreaterThanOrEqual(24);
  });
});

describe('Pass 30 Suite C — record dumps print Made and Gold once', () => {
  it('stock-take pages do not append Made/Gold pairs after the record', () => {
    const hall = rpgHall('p30-record', 49);
    const line = 'I take stock of what I carry, what I have made, and what I still need.';
    const sealed = sealSettledTurn(hall, line);
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const writer = `${sealed.fact} Made: nothing recorded. Gold: 0. Made: nothing recorded. Gold: 0. Made: nothing recorded. Gold: 0.`;
    const composed = composeSettledPage({ ...hall, completedEvent: packet }, writer);
    const page = finalizeWriterPage({ ...hall, completedEvent: packet }, sealed.fact ?? '', line);
    const dumped = finalizeWriterPage({ ...hall, completedEvent: packet }, writer, line);
    for (const text of [composed, page, dumped]) {
      expect((text.match(/Made: nothing recorded\./g) ?? []).length).toBe(1);
      expect((text.match(/Gold: 0\./g) ?? []).length).toBe(1);
    }
  });
});

describe('Pass 30 Suite D — addressed leak and duplicate insight reads', () => {
  it('insight never prints addressed or a second Jax read line', () => {
    const table = tabletopReady('p30-read', 57, {
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 12, outcome: 'success' },
      npcMemories: [
        { npcId: 'baroness-mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['Manner: addressed', 'addressed'], lastSeenTurn: 57, location: 'Greyhollow Inn', met: true },
      ],
    });
    const sealed = sealSettledTurn(table, 'Read Baroness Mirelle');
    const packet = buildCompletedEventPacket(table, 'Read Baroness Mirelle', { typed: true });
    const page = finalizeWriterPage(
      { ...table, completedEvent: packet },
      'Jax read Baroness Mirelle.',
      'Read Baroness Mirelle',
    );
    expect(sealed.fact ?? '').not.toMatch(/\baddressed\b/i);
    expect(sealed.insight?.tell ?? '').not.toMatch(/\baddressed\b/i);
    expect(packet.readObservation ?? '').not.toMatch(/\baddressed\b/i);
    expect(page).not.toMatch(/\baddressed\b/i);
    expect((page.match(/Jax read Baroness Mirelle/g) ?? []).length).toBe(1);
    expect(polishStoryJoins(table, 'Jax read Baroness Mirelle. addressed. Jax read Baroness Mirelle.')).not.toMatch(/\baddressed\b/i);
  });
});

describe('Pass 30 Suite E — buy, parley, Faye, road, and assembly', () => {
  it('a buy with 0 gold is a clean failure and never a barter success', () => {
    const hall = rpgHall('p30-buy', 23, { gold: 0 });
    const line = 'I buy iron and coal from Sefa Coyne.';
    const attempt = classifySocialSkillAttempt(hall, line);
    expect(attempt?.skill).toBe('barter');
    const rolled = resolveSocialSkillAttempt(hall, attempt!, { d20: 19 });
    expect(rolled.success).toBe(false);
    expect(rolled.receipt).toMatch(/fail|gold|coin|cannot|not enough/i);
    expect(rolled.fact).not.toMatch(/drops the price/i);
    const spine = resolveTypedFreeText(hall, line);
    expect(spine.engineResult ?? '').not.toMatch(/SUCCESS|done: buy/i);
    const packet = buildCompletedEventPacket(rolled.state, line, { typed: true, engineResult: rolled.receipt });
    expect(packet.settledTurn?.kind).toBe('buy');
    expect(packet.settledTurn?.outcome).toBe('failure');
    expect(packet.engineResult ?? '').toMatch(/did not buy/i);
    expect(packet.engineResult ?? '').not.toMatch(/drops the price|came off clean/i);
    const page = finalizeWriterPage(
      { ...rolled.state, completedEvent: packet },
      'Jax worked the barter out with Sefa Coyne, and it came off clean.',
      line,
    );
    expect(page).toMatch(/did not buy/i);
    expect(page).not.toMatch(/came off clean|worked the barter out/i);
  });

  it('a failed Parley that wins the fight keeps the combat receipt', () => {
    const before = tabletopReady('p30-parley', 52, {
      activeEncounter: { name: 'Bandit', hp: 8, maxHp: 8 },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Bandit'], props: [], lastBeat: '', updatedTurn: 52 },
    });
    const after = {
      ...before,
      activeEncounter: undefined,
      sceneFacts: {
        ...before.sceneFacts!,
        present: [],
        lastKill: { name: 'Bandit', outcome: 'victory', turn: 52, remains: true },
      },
    } as GameState;
    const sealed = sealSettledTurn(after, 'Parley', {
      priorState: before,
      engineResult: 'Parley check: d20 4 vs DC 15 — failure. Fight: VICTORY over Bandit.',
    });
    expect(sealed.fact ?? '').toMatch(/Bandit|victory|won|fight/i);
    expect(sealed.fact ?? '').not.toMatch(/recipient is not here|Nobody is present/i);
    const page = finalizeWriterPage(
      { ...after, completedEvent: buildCompletedEventPacket(after, 'Parley', { typed: true, priorState: before, engineResult: 'Parley check: d20 4 vs DC 15 — failure. Fight: VICTORY over Bandit.' }) },
      'The Bandit went down.',
      'Parley',
    );
    expect(page).toMatch(/Bandit|won|victory|fight/i);
    expect(page).not.toMatch(/recipient is not here/i);
  });

  it('Tabletop look-back with Faye Hart lets Faye answer', () => {
    const table = tabletopReady('p30-faye', 99);
    const look = 'I look back over the road: who I met, what I promised, and how Faye Hart regards me now.';
    const sealed = sealSettledTurn(table, look);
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

  it('travel never uses the road as a named destination', () => {
    const road = litrpgReady('p30-road', 58, {
      currentLocation: UNDERWAY_HERE,
      journey: {
        from: 'Spire Gate Plaza',
        to: 'Floor 1 Antechamber',
        origin: 'Spire Gate Plaza',
        ground: 'road',
        terrain: 'road',
        legsDone: 1,
        legsTotal: 2,
        hoursPerLeg: 1,
        startedTurn: 50,
      },
    });
    const travel = sealSettledTurn(road, 'I walk on toward Floor 1 Antechamber.');
    const towardRoad = sealSettledTurn({ ...road, journey: { ...road.journey!, to: 'the road' } }, 'I walk on toward the road.');
    const page = finalizeWriterPage(
      { ...road, completedEvent: buildCompletedEventPacket(road, 'I walk on.', { typed: true }) },
      'Jax set out toward the On road between places, alone the road.',
      'I walk on.',
    );
    for (const text of [travel.fact ?? '', towardRoad.fact ?? '', page]) {
      expect(text).not.toMatch(ROAD_DEST);
      expect(text).not.toMatch(/On the road between places/i);
      expect(text).not.toMatch(/the the road/i);
    }
    expect(travel.fact ?? '').toMatch(/Floor 1 Antechamber|Spire Gate Plaza/i);
  });

  it('panel, cores, loot, defeat, silence, and meta lines stay clean', () => {
    const panel = litrpgReady('p30-panel', 4);
    const line = 'I open the System panel.';
    const packet = buildCompletedEventPacket(panel, line, { typed: true });
    const page = finalizeWriterPage(
      { ...panel, completedEvent: packet },
      `${packet.settledTurn?.fact ?? ''} MP 12/12. XP 46/187. it had already pushed Jax to.`,
      line,
    );
    expect((page.match(/MP 12\/12/g) ?? []).length).toBe(1);
    expect((page.match(/XP 46\/187/g) ?? []).length).toBe(1);
    expect(page).not.toMatch(/already pushed Jax to\./);

    const hall = rpgHall('p30-clean', 39);
    const cores = polishStoryJoins(hall, 'No any cores remained. No any cores remained.');
    expect(cores).not.toMatch(/No any/);
    expect((cores.match(/cores remained/gi) ?? []).length).toBe(1);

    const table = tabletopReady('p30-loot', 23, {
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: [],
        props: [],
        lastBeat: '',
        updatedTurn: 23,
        lastKill: { name: 'Bandit', outcome: 'victory', turn: 23, remains: true },
      },
    });
    const loot = polishStoryJoins(table, "Jax's body lay leather armor beside the cart.");
    expect(loot).not.toMatch(/Jax's body lay/i);
    expect(loot).toMatch(/Bandit|leather armor/i);

    const defeat = litrpgReady('p30-defeat', 56, {
      currentLocation: 'the back streets',
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: [],
        props: [],
        lastBeat: '',
        updatedTurn: 56,
        lastKill: { name: 'Street Thug', outcome: 'defeat', turn: 56, remains: false },
      },
      lifelineFact: 'Jax went down on the back streets.',
    });
    const lost = sealSettledTurn(defeat, 'I keep fighting.');
    expect(lost.fact ?? '').toMatch(/defeat|went down|lost|back streets/i);

    const talk = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, 'Talk to Faye Hart.', { typed: true }) },
      'Faye Hart gave no answer. Her answer was silence. Faye Hart said, "The river road stays watched."',
      'Talk to Faye Hart.',
    );
    expect(talk).not.toMatch(/gave no answer|answer was silence/i);
    expect(talk).toMatch(/river road stays watched/);

    expect(polishStoryJoins(hall, 'Jax walked on. The System logged the move as done.')).not.toMatch(/System logged the move as done/);
    expect(polishStoryJoins(hall, 'The hall stayed quiet. The System marked the quiet.')).not.toMatch(/System marked the quiet/);
  });
});
