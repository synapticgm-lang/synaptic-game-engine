/**
 * Pass 33 — presence stubs, talk-draft fallback, push deeper, insight tense, and leftover page faults.
 * Astra's 6-rule writer prompt stays intact. Offline only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket, polishStoryJoins, proseBreaksMechanicalTruth } from '../game/completedEventPacket';
import { sealSettledTurn, composeSettledPage } from '../game/turnPrimaryEvent';
import { engineOwnedWriterPage } from '../game/talkEnvelope';
import { assembleWriterSystemPrompt } from '../game/masterPrompt';
import { finalizeWriterPage, runWriterTurn, runWriterTurnWithFightRetry } from '../game/writerTurn';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { resolveTypedFreeText } from '../game/typedFreeText';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import type { GameState, Settings } from '../game/types';

const STUB = /was present to answer|offered a trade to/i;
const ATTACK_MISS = /No hostile is here|attack does not land|swung the Worn Iron Shortsword/i;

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

function lastGm(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((entry) => entry.role === 'gm')?.content ?? '';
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
      present: ['Lisle Moss', 'Sefa Coyne', 'Faye Hart', 'Kellan Hart', 'Rhea Fenwick'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: ['The forge is at the Village smithy.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'sefa-coyne', npcName: 'Sefa Coyne', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'faye-hart', npcName: 'Faye Hart', disposition: 'neutral', facts: ['Faye promised to watch the river road.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['Talked / asked (T2)'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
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
      present: ['Baroness Mirelle', 'Hale Jessop', 'Heleda Thatch', 'Faye Hart', 'Edda Marl'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'baroness-mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['Manner: addressed'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'heleda-thatch', npcName: 'Heleda Thatch', disposition: 'neutral', facts: ['Talked / asked (T63)'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'faye-hart', npcName: 'Faye Hart', disposition: 'neutral', facts: ['Faye promised to watch the river road.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'edda-marl', npcName: 'Edda Marl', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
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
    currentLocation: 'On the road between places',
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
    },
    inventory: [
      { id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true },
      { id: 'draught', name: 'Minor Healing Draught', quantity: 3, rarity: 'Common', itemType: 'consumable' },
    ],
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: turn },
    activeEncounter: null,
    ...over,
  } as GameState;
}

describe('Pass 33 Suite A — six-rule prompt stays intact', () => {
  beforeAll(() => {
    installNodeShims();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
  });

  it('live prompt is still the six rules and stays within 450–650 words', () => {
    const prompt = assembleWriterSystemPrompt(rpgHall('p33-prompt', 1), settings());
    expect(wordCount(prompt)).toBeGreaterThanOrEqual(450);
    expect(wordCount(prompt)).toBeLessThanOrEqual(650);
    expect(prompt).toMatch(/six rules|Rule 1|1\./i);
  });
});

describe('Pass 33 Suite B — no presence stubs and coherent talk drafts stay', () => {
  it('talk and offer settlement never emit presence or offer stubs', () => {
    const hall = rpgHall('p33-stub', 29);
    const talk = sealSettledTurn(hall, 'Talk to Lisle Moss.');
    const ask = sealSettledTurn(hall, 'Ask Lisle Moss where the smithy is.');
    const offer = sealSettledTurn(tabletopReady('p33-offer', 64), 'Ask Hale Jessop for his name.');
    const owned = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'Talk to Lisle Moss.', { typed: true }));
    for (const text of [talk.fact ?? '', ask.fact ?? '', offer.fact ?? '', ...(talk.required ?? []), ...(talk.pageSlots ?? []), owned]) {
      expect(text).not.toMatch(STUB);
    }
  });

  it('a quoted DeepSeek talk draft keeps the reply and never falls back to a stub', async () => {
    const hall = rpgHall('p33-keep', 29);
    const talk = 'Talk to Lisle Moss.';
    const packet = buildCompletedEventPacket(hall, talk, { typed: true });
    const draft = 'Lisle Moss looked up from the bench. "The river road stays watched," Lisle Moss said. The hall stayed quiet after that.';
    const check = {
      state: { ...hall, completedEvent: packet },
      playerInput: talk,
      intent: parsePlayerIntent(talk, hall),
      engineFact: packet.engineResult ?? talk,
      previousGm: '',
    };
    const turned = runWriterTurn({ firstRaw: draft, packet, check });
    expect(turned.prose).toMatch(/river road stays watched/);
    const retry = await runWriterTurnWithFightRetry({
      firstRaw: draft,
      packet,
      check,
      rewrite: async () => '',
    });
    expect(retry.path).not.toBe('last-resort');
    expect(retry.prose).toMatch(/river road stays watched/);
    expect(retry.prose).not.toMatch(STUB);
    expect(retry.prose).not.toMatch(/I heard you/);
    const short = finalizeWriterPage(
      { ...hall, completedEvent: packet },
      'Lisle looked up from the bench. "The river road stays watched," Lisle said. The hall held still.',
      talk,
    );
    expect(short).toMatch(/river road stays watched/);
    expect(short).not.toMatch(STUB);
  });
});

describe('Pass 33 Suite C — push deeper and shouted challenges stay off attack', () => {
  it('LitRPG push deeper with no hostile resolves as exploration through the full turn resolver', { timeout: 90_000 }, async () => {
    installNodeShims();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const floor = litrpgReady('p33-push', 15);
    const line = 'I push deeper.';
    expect(parsePlayerIntent(line, floor).kind).not.toBe('attack');
    expect(parsePlayerSteps(line, sheetContextFromState(floor)).steps.some((step) => step.action === 'attack')).toBe(false);
    expect(resolveTypedFreeText(floor, line).engineResult ?? '').toMatch(/pushed deeper/i);
    const sealed = sealSettledTurn(floor, line);
    expect(sealed.kind).not.toBe('attack');
    expect(sealed.fact ?? '').not.toMatch(ATTACK_MISS);
    const next = await resolveTurnHeadless(floor, settings(), line, { dryRun: true, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).not.toBe('attack');
    expect(next.completedEvent?.settledTurn?.fact ?? '').not.toMatch(ATTACK_MISS);
    expect(lastGm(next)).not.toMatch(ATTACK_MISS);
    expect(next.activeEncounter).toBeFalsy();
  });

  it('a shouted challenge with no hostile does not become an attack', { timeout: 90_000 }, async () => {
    installNodeShims();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const floor = litrpgReady('p33-challenge', 82);
    const line = 'I shout a challenge at the nearest foe.';
    expect(parsePlayerIntent(line, floor).kind).not.toBe('attack');
    expect(parsePlayerSteps(line, sheetContextFromState(floor)).steps.some((step) => step.action === 'attack')).toBe(false);
    const sealed = sealSettledTurn(floor, line);
    expect(sealed.kind).not.toBe('attack');
    expect(sealed.fact ?? '').not.toMatch(ATTACK_MISS);
    const next = await resolveTurnHeadless(floor, settings(), line, { dryRun: true, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).not.toBe('attack');
    expect(lastGm(next)).not.toMatch(ATTACK_MISS);
  });
});

describe('Pass 33 Suite D — insight tense, silence beside speech, and look-back replies', () => {
  it('insight fallback tells stay past tense and are not appended onto a narrated read', () => {
    const table = tabletopReady('p33-read', 38, {
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 12, outcome: 'success' },
    });
    const read = 'Read Edda Marl';
    const sealed = sealSettledTurn(table, read);
    expect(sealed.insight?.tell ?? sealed.fact ?? '').not.toMatch(/\b(?:glances|holds|keeps|shifts)\b/);
    expect(sealed.insight?.tell ?? '').toMatch(/\b(?:glanced|held|kept|shifted)\b/);
    const draft = 'Jax studied Edda Marl. She kept her shoulders square and watched the door.';
    const packet = buildCompletedEventPacket(table, read, { typed: true });
    const composed = composeSettledPage({ ...table, completedEvent: packet }, draft);
    const page = finalizeWriterPage({ ...table, completedEvent: packet }, draft, read);
    for (const text of [composed, page]) {
      expect(text).toMatch(/shoulders square|watched the door/);
      expect(text).not.toMatch(/glances once at the nearest exit|holds the pause a beat longer|keeps both hands still|shifts weight and watches the door/);
    }
  });

  it('silence clauses drop when that NPC already spoke', () => {
    const hall = rpgHall('p33-silence', 33);
    const page = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, 'Talk to Faye Hart.', { typed: true }) },
      'Faye Hart stayed silent. Faye Hart said, "The river road stays watched."',
      'Talk to Faye Hart.',
    );
    expect(page).toMatch(/river road stays watched/);
    expect(page).not.toMatch(/stayed silent|did not answer|gave no answer/i);
  });

  it('a look-back with Hale present lets Hale answer in prose', () => {
    const table = tabletopReady('p33-look', 99);
    const look = 'I look back over the road: who I met, what I promised, and how Hale Jessop regards me now.';
    const sealed = sealSettledTurn(table, look);
    expect(sealed.kind).toBe('status-read');
    expect(sealed.speech?.addressee).toBe('Hale Jessop');
    expect(sealed.fact ?? '').not.toMatch(/Hale Jessop said,/);
    const page = finalizeWriterPage(
      { ...table, completedEvent: buildCompletedEventPacket(table, look, { typed: true }) },
      `${sealed.fact ?? ''} Hale Jessop said, "You kept the ford watch, and I have not forgotten."`,
      look,
    );
    expect(page).toMatch(/You kept the ford watch/);
    expect(page).not.toMatch(/Hale watches the ford at dusk/);
  });
});

describe('Pass 33 Suite E — loot grammar, System meta, failed buy, and uncrafted forge', () => {
  it('loot prose does not produce a suit of the leather armor', () => {
    const hall = rpgHall('p33-loot', 23);
    expect(polishStoryJoins(hall, 'On the body lay a suit of the leather armor and a light crossbow.')).toMatch(/leather armor/);
    expect(polishStoryJoins(hall, 'On the body lay a suit of the leather armor and a light crossbow.')).not.toMatch(/a suit of the leather armor/);
  });

  it('LitRPG System meta lines stay off the story page', () => {
    const floor = litrpgReady('p33-meta', 44);
    expect(polishStoryJoins(floor, 'Jax waited. The System marked the move as done.')).not.toMatch(/marked the move as done/i);
    expect(polishStoryJoins(floor, 'The stair stayed dark. The system chimed quietly in their head.')).not.toMatch(/chimed quietly/i);
    expect(polishStoryJoins(floor, 'The fight ended. Eight small marks of experience settled.')).not.toMatch(/eight small marks of experience/i);
    expect(polishStoryJoins(floor, 'Seventeen experience points gained.')).not.toMatch(/seventeen experience points gained/i);
  });

  it('a failed buy does not narrate a completed handoff or a mismatched price', () => {
    const hall = rpgHall('p33-buy', 23, { gold: 0 });
    const line = 'I buy iron and coal from Rhea Fenwick.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const state = { ...hall, completedEvent: packet };
    expect(packet.settledTurn?.kind).toBe('buy');
    expect(packet.settledTurn?.outcome).not.toBe('success');
    expect(packet.settledTurn?.fact ?? '').toMatch(/6 coin/);
    expect(proseBreaksMechanicalTruth(hall, state, 'Jax set the iron and coal on the crate.')).toBe(true);
    const page = finalizeWriterPage(
      state,
      'Rhea Fenwick shook her head. "That will be 4 coin," Rhea Fenwick said. Jax set the iron and coal on the crate.',
      line,
    );
    expect(page).not.toMatch(/set the iron and coal on the crate/i);
    expect(page).not.toMatch(/"That will be 4 coin/);
  });

  it('uncrafted forge work stays off the unquoted narrator page', () => {
    const hall = rpgHall('p33-forge', 44);
    const line = 'Ask Kellan Hart how my smithing is progressing and what I still need.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const state = { ...hall, completedEvent: packet };
    expect(proseBreaksMechanicalTruth(hall, state, 'Jax laid out the finished forge work for inspection.')).toBe(true);
    const page = finalizeWriterPage(
      state,
      'Kellan Hart looked at the empty bench. "You still need iron and a hotter fire," Kellan Hart said. Jax laid out the finished forge work for inspection.',
      line,
    );
    expect(page).toMatch(/hotter fire/);
    expect(page).not.toMatch(/laid out the finished forge work/i);
  });
});
