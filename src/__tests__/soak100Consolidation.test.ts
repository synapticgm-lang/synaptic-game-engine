/**
 * Pass 19 consolidation. One settle before the writer, one idempotent page gate,
 * no canned speech, and craft praise grounded on a craft record.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import {
  buildCompletedEventPacket,
  formatWriterFacingEvent,
  isLedgerReadAction,
  prosePraisesUngroundedCraft,
} from '../game/completedEventPacket';
import { clampSystemHousing } from '../game/systemHousing';
import { parsePlayerIntent } from '../game/intentParser';
import {
  looksLikeStatSpendLine,
  settleStatPoints,
  spentStatPoints,
  statSpendFromInput,
  unspentStatPoints,
} from '../game/rules/abilityPoints';
import { ledgerChangeFact, ledgerReadChanges, recordExplicitSystemRead } from '../game/litrpgSystemWindow';
import { finalizeWriterPage, sealPostWriterProse } from '../game/writerTurn';
import { addItem, stackUnequippedDuplicates } from '../game/inventory';
import type { GameState, Item } from '../game/types';

function baseState(mode: 'litrpg' | 'rpg' | 'dnd', seed: string): GameState {
  const base = createInitialState('Jax', mode, undefined, seed) as GameState;
  return {
    ...base,
    engineMode: mode,
    campaignBibleId: mode === 'dnd' ? 'cursed-keep' : mode === 'rpg' ? 'embercourt-oath' : 'summoned-pact',
    currentLocation: mode === 'dnd' ? 'Greyhollow Inn' : mode === 'rpg' ? 'Ash Hall' : 'Floor 2 Stair',
    turn: 64,
    character: {
      ...base.character,
      name: 'Jax',
      level: 2,
      classId: mode === 'litrpg' ? 'paladin' : base.character.classId,
      statAllocations: [],
      attributes: { STR: 14, DEX: 12, CON: 14, INT: 12, WIS: 10, CHA: 10 },
      hp: 31,
      maxHp: 31,
    },
    systemHousing: clampSystemHousing({ housing: 'private_window', parts: { level: true, experience: true, health: true, power_pool: true } as never }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Lisle', 'Kellan Hart'], props: [], lastBeat: '', updatedTurn: 64 },
    npcMemories: [
      { npcId: 'lisle', npcName: 'Lisle', disposition: 'neutral', facts: ['The hall forge stays cold until dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true },
      { npcId: 'kellan', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['The ash door stays barred after dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true },
    ],
  } as GameState;
}

const T64 = 'I check my System panel for unspent stat points and put them into Constitution, then check my new HP.';
const T94 = 'I check my System panel for my level.';

describe('1 — stat spends and System reads settle once, before the writer', () => {
  it('a spend line stays a spend when no points remain, and refuses honestly', () => {
    const spentOut = {
      ...baseState('litrpg', 'consol-zero'),
      character: {
        ...baseState('litrpg', 'consol-zero').character,
        level: 2,
        statAllocations: [{ level: 2, bonus: { CON: 1 } }],
        attributes: { STR: 14, DEX: 12, CON: 15, INT: 12, WIS: 10, CHA: 10 },
      },
    } as GameState;
    expect(unspentStatPoints(spentOut)).toBe(0);
    expect(looksLikeStatSpendLine(T64)).toBe(true);
    expect(statSpendFromInput(spentOut, T64)).not.toBeNull();
    expect(parsePlayerIntent(T64, spentOut).kind).not.toBe('talk');
    const refused = settleStatPoints(spentOut, T64);
    expect(refused.settled).toBe(true);
    expect(refused.state.character.attributes.CON).toBe(15);
    expect(unspentStatPoints(refused.state)).toBe(0);
    expect(`${refused.fact ?? ''} ${refused.receipts.join(' ')}`).toMatch(/no unspent stat points remain/i);
  });

  it('spent and unspent counts share one source, and a valid spend lands once', () => {
    const sheet = baseState('litrpg', 'consol-spend');
    expect(spentStatPoints(sheet)).toBe(0);
    expect(unspentStatPoints(sheet)).toBe(1);
    const once = settleStatPoints(sheet, T64);
    expect(once.settled).toBe(true);
    expect(once.state.character.attributes.CON).toBe(15);
    expect(spentStatPoints(once.state)).toBe(1);
    expect(unspentStatPoints(once.state)).toBe(0);
    const twice = settleStatPoints(once.state, T64);
    expect(twice.state.character.attributes.CON).toBe(15);
    expect(spentStatPoints(twice.state)).toBe(1);
  });

  it('an explicit System read names level 2 and the HP drop since the last explicit read', () => {
    expect(isLedgerReadAction(T94)).toBe(true);
    expect(parsePlayerIntent(T94, baseState('litrpg', 'consol-read')).kind).not.toBe('talk');
    const prior = recordExplicitSystemRead({
      ...baseState('litrpg', 'consol-read'),
      turn: 78,
      character: { ...baseState('litrpg', 'consol-read').character, level: 2, hp: 31, maxHp: 31 },
    });
    const hurt = {
      ...prior,
      turn: 79,
      character: { ...prior.character, hp: 18, maxHp: 31 },
      log: [{
        id: 'combat',
        turn: 79,
        role: 'gm',
        content: 'The blow landed.',
        timestamp: 1,
        systemWindow: { heading: 'SYSTEM', lines: ['Name: Jax', 'Level: 2', 'HP: 18 / 31'] },
      }],
    } as GameState;
    const changes = ledgerReadChanges(hurt);
    expect(ledgerChangeFact(changes)).toMatch(/HP 31 → 18/);
    expect(ledgerChangeFact(changes)).not.toMatch(/Nothing changed/);
    const packet = formatWriterFacingEvent(buildCompletedEventPacket(hurt, T94));
    expect(packet).toMatch(/Level 2|Level: 2/);
    expect(packet).toMatch(/HP 31 → 18|HP: 18/);
    expect(packet).not.toMatch(/Level one/i);
  });
});

describe('2 — finalizeWriterPage is the one idempotent seal', () => {
  it('running the gate twice returns the same page, with no canned stay line', () => {
    const state = baseState('rpg', 'consol-seal');
    const raw = 'The hall stayed quiet.';
    const once = finalizeWriterPage(state, raw, 'Talk to Lisle');
    const twice = finalizeWriterPage(state, once, 'Talk to Lisle');
    expect(twice).toBe(once);
    expect(once).not.toMatch(/I am still here at/i);
    expect(once).not.toMatch(/held the rest of the moment/i);
    expect(once).not.toMatch(/immediate surroundings stayed as it was/i);
    expect(sealPostWriterProse(state, raw, 'Talk to Lisle').prose).toBe(once);
  });

  it('a Read page is not padded with the same stock tell three times', () => {
    const table = {
      ...baseState('dnd', 'consol-read'),
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Baroness Mirelle'], props: [], lastBeat: '', lastCheckTurn: 6, updatedTurn: 6 },
    } as GameState;
    let page = 'The inn stayed quiet.';
    for (let i = 0; i < 3; i++) page = finalizeWriterPage(table, page, 'Read Baroness Mirelle');
    expect(page.match(/folded both hands and waited for the next word/gi) ?? []).toHaveLength(0);
    expect(page.match(/held the pause a beat longer than the room needed/gi) ?? []).toHaveLength(0);
    expect(finalizeWriterPage(table, page, 'Read Baroness Mirelle')).toBe(page);
  });
});

describe('3 — finished prose is not rewritten into stranger labels', () => {
  it('known people stay named, and invented names leave without becoming the stranger', () => {
    const road = baseState('dnd', 'consol-names');
    const known = finalizeWriterPage(road, 'Lisle watched the door. The hall stayed quiet.', 'Look around');
    expect(known).toMatch(/Lisle/);
    expect(known).not.toMatch(/The stranger|Hired said|Someone in need/i);
    const invented = finalizeWriterPage(road, 'Mira Vale watched the door. The hall stayed quiet.', 'Look around');
    expect(invented).not.toMatch(/Mira Vale/);
    expect(invented).not.toMatch(/The stranger|Hired said|Someone in need/i);
    expect(finalizeWriterPage(road, invented, 'Look around')).toBe(invented);
  });
});

describe('4 — craft praise follows the craft record, not a found item', () => {
  it('a found axe is not player-forged work, and a real craft record allows the praise', () => {
    const found = {
      ...baseState('rpg', 'consol-found'),
      inventory: [{ id: 'floor-axe', name: 'Worn Axe', rarity: 'Common', quantity: 1 }],
      craftAttempt: { turn: 34, succeeded: false, source: 'found', itemName: 'Worn Axe' },
      completedEvent: { itemsAdded: true, playerCrafted: false },
    } as GameState;
    const praise = 'Col Elder said, "You swing a hammer fine. That axe is clean work." The hall stayed quiet.';
    expect(prosePraisesUngroundedCraft(found, praise)).toBe(true);
    expect(finalizeWriterPage(found, praise, 'Talk to Col Elder')).not.toMatch(/swing a hammer|clean work/i);

    const forged = {
      ...found,
      craftAttempt: { turn: 64, succeeded: true, source: 'craft', itemName: 'Horseshoe' },
      completedEvent: { itemsAdded: true, playerCrafted: true },
    } as GameState;
    expect(prosePraisesUngroundedCraft(forged, 'Kellan Hart said, "You swing a hammer fine." The hall stayed quiet.')).toBe(false);
  });

  it('duplicate stacks match more than the display name, and prose never prints x2', () => {
    const sword = { id: 'longsword-a', name: 'Longsword', rarity: 'Common', quantity: 1, itemLevel: 1 } as Item;
    const other = { id: 'longsword-b', name: 'Longsword', rarity: 'Rare', quantity: 1, itemLevel: 4 } as Item;
    const stacked = stackUnequippedDuplicates([sword, other]);
    expect(stacked).toHaveLength(2);
    const same = addItem({ ...baseState('litrpg', 'consol-stack'), inventory: [sword] } as GameState, { ...sword, id: 'longsword-c' });
    expect(same.state.inventory.filter((row) => row.name === 'Longsword')).toHaveLength(1);
    expect(same.state.inventory.find((row) => row.name === 'Longsword')?.quantity).toBe(2);
    const page = finalizeWriterPage(same.state, "Jax pulled Longsword x2 from the man's still hand. The stair stayed quiet.", 'Take the Longsword');
    expect(page).not.toMatch(/Longsword x2/);
    expect(page).toMatch(/Longsword/);
  });
});
