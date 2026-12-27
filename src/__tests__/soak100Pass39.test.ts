/**
 * Pass 39 — finalize keeps a consistent writer page and never shrinks it into a receipt
 * that fails storyHasBody. Offline only.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { finalizeWriterPage } from '../game/writerTurn';
import { storyHasBody } from '../game/turnAsk';
import type { GameState } from '../game/types';

function litrpg(turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, 'p39') as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: 'the back streets',
    turn,
    character: { ...base.character, name: 'Jax', level: 2, hp: 18, maxHp: 31, mp: 12, maxMp: 12 },
    inventory: [
      { id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true },
      { id: 'longsword', name: 'Longsword', quantity: 1, rarity: 'Common', itemType: 'weapon' },
    ],
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: {
      crowd: 'none',
      noise: 'voices',
      present: [],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
      lastKill: { name: 'thugs', turn, outcome: 'victory', remains: true },
    },
    ...over,
  } as GameState;
}

function rpg(turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, 'p39-rpg') as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: 'Greyhollow',
    turn,
    character: { ...base.character, name: 'Jax', hp: 24, maxHp: 24 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Col Elder'], props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: [
      { npcId: 'col-elder', npcName: 'Col Elder', disposition: 'neutral', facts: ['Col Elder keeps the mill road.'], lastSeenTurn: turn, location: 'Greyhollow', met: true },
    ],
    ...over,
  } as GameState;
}

function tabletop(turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'p39-dnd') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    currentLocation: 'the camp',
    turn,
    character: { ...base.character, name: 'Jax', hp: 24, maxHp: 24 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: turn },
    ...over,
  } as GameState;
}

describe('Pass 39 — finalize keeps consistent writer pages', () => {
  it('keeps a fight-victory loot page instead of the Longsword receipt', () => {
    const prior = litrpg(55, {
      inventory: [{ id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true }],
    });
    const state = litrpg(55);
    const line = 'Face the thugs';
    const writer = "Jax's last blow took the fourth thug down. One of them had been carrying a Longsword, and Jax took it up in their spare hand.";
    const packet = buildCompletedEventPacket(state, line, {
      typed: true,
      priorState: prior,
      engineResult: 'Fight: VICTORY vs thugs in 3 rounds. The fight is over: thugs are down and cannot fight on.',
    });
    const page = finalizeWriterPage({ ...state, completedEvent: packet }, writer, line);
    expect(page).toMatch(/last blow took the fourth thug down/);
    expect(page).toMatch(/Longsword/);
    expect(page.trim()).not.toBe('Jax took Longsword.');
    expect(storyHasBody(page)).toBe(true);
    const unsettled = buildCompletedEventPacket(state, line, {
      typed: true,
      priorState: prior,
      engineResult: 'Fight: VICTORY. The thugs are down.',
    });
    const kept = finalizeWriterPage({ ...state, completedEvent: unsettled }, writer, line);
    expect(kept).toMatch(/last blow took the fourth thug down/);
    expect(kept.trim()).not.toBe('Jax took Longsword.');
    expect(storyHasBody(kept)).toBe(true);
  });

  it('keeps quest-offer dialogue instead of the ledger acceptance line', () => {
    const state = rpg(41);
    const line = 'Offer to help Col Elder';
    const cue = 'Col Elder took your offer of help with: the mill road';
    const writer = 'Col Elder said, "The mill road is yours. Walk it and bring word when the carts move." The square stayed busy around them.';
    const packet = buildCompletedEventPacket(state, line, { typed: true, questCues: [cue] });
    const page = finalizeWriterPage({ ...state, completedEvent: packet }, writer, line);
    expect(page).toMatch(/The mill road is yours/);
    expect(page).toMatch(/Col Elder said/);
    expect(page.trim()).not.toBe(`${cue}.`);
    expect(storyHasBody(page)).toBe(true);
  });

  it('keeps camp prose instead of the rest receipt', () => {
    const prior = tabletop(87, { character: { ...tabletop(87).character, hp: 18, maxHp: 24 } });
    const state = tabletop(87);
    const line = 'Make camp';
    const writer = 'Jax made camp beside the low fire and slept until the tents stirred. Morning light found the camp still standing.';
    const packet = buildCompletedEventPacket(state, line, { typed: true, priorState: prior });
    expect(packet.settledTurn?.fact).toBe('Jax rested. HP 24/24.');
    const page = finalizeWriterPage({ ...state, completedEvent: packet }, writer, line);
    expect(page).toMatch(/made camp beside the low fire/);
    expect(page).toMatch(/Morning light found the camp still standing/);
    expect(page.trim()).not.toBe('Jax rested. HP 24/24.');
    expect(storyHasBody(page)).toBe(true);
  });

  it('keeps an in-scene forge refusal instead of the bare receipt', () => {
    const state = rpg(27, {
      currentLocation: 'Ash Hall',
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Rhea Fenwick'], props: [], lastBeat: '', updatedTurn: 27 },
      npcMemories: [
        { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: ['Rhea keeps the hall cold.'], lastSeenTurn: 27, location: 'Ash Hall', met: true },
      ],
    });
    const line = 'I forge a simple iron nail.';
    const writer = 'Rhea Fenwick said, "There is no forge in this hall. I cannot make a nail from cold iron." Jax set the unused iron down.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    expect(packet.settledTurn?.fact).toMatch(/No simple iron nail was forged/);
    const page = finalizeWriterPage({ ...state, completedEvent: packet }, writer, line);
    expect(page).toMatch(/There is no forge in this hall/);
    expect(page).toMatch(/Jax set the unused iron down/);
    expect(page.trim()).not.toBe('No simple iron nail was forged. There is no forge here.');
    expect(storyHasBody(page)).toBe(true);
  });

  it('never turns a passing draft into text shorter than storyHasBody', () => {
    const drafts: Array<{ state: GameState; line: string; writer: string; extras?: Parameters<typeof buildCompletedEventPacket>[2] }> = [];
    const fightPrior = litrpg(55, {
      inventory: [{ id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true }],
    });
    drafts.push({
      state: litrpg(55),
      line: 'Face the thugs',
      writer: "Jax's last blow took the fourth thug down. One of them had been carrying a Longsword, and Jax took it up in their spare hand.",
      extras: { typed: true, priorState: fightPrior, engineResult: 'Fight: VICTORY vs thugs in 3 rounds. The fight is over: thugs are down and cannot fight on.' },
    });
    drafts.push({
      state: rpg(41),
      line: 'Offer to help Col Elder',
      writer: 'Col Elder said, "The mill road is yours. Walk it and bring word when the carts move." The square stayed busy around them.',
      extras: { typed: true, questCues: ['Col Elder took your offer of help with: the mill road'] },
    });
    drafts.push({
      state: tabletop(87),
      line: 'Make camp',
      writer: 'Jax made camp beside the low fire and slept until the tents stirred. Morning light found the camp still standing.',
      extras: { typed: true, priorState: tabletop(87, { character: { ...tabletop(87).character, hp: 18, maxHp: 24 } }) },
    });
    drafts.push({
      state: rpg(27, {
        currentLocation: 'Ash Hall',
        sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Rhea Fenwick'], props: [], lastBeat: '', updatedTurn: 27 },
        npcMemories: [
          { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: ['Rhea keeps the hall cold.'], lastSeenTurn: 27, location: 'Ash Hall', met: true },
        ],
      }),
      line: 'I forge a simple iron nail.',
      writer: 'Rhea Fenwick said, "There is no forge in this hall. I cannot make a nail from cold iron." Jax set the unused iron down.',
      extras: { typed: true },
    });

    for (const row of drafts) {
      expect(storyHasBody(row.writer)).toBe(true);
      const packet = buildCompletedEventPacket(row.state, row.line, row.extras);
      const page = finalizeWriterPage({ ...row.state, completedEvent: packet }, row.writer, row.line);
      expect(storyHasBody(page)).toBe(true);
      expect(page.replace(/\s+/g, ' ').trim().length).toBeGreaterThanOrEqual(24);
    }
  });
});
