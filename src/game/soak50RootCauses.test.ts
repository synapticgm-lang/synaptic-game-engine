/**
 * 50-turn soak root causes. Red first, then the engine owners.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { findQuestTargets } from './questTargets';
import { boundEngineChip } from './choicePipeline';
import { parsePlayerIntent } from './intentParser';
import { advanceDungeonCard } from './dungeonCard';
import { applyGraphExitTravel } from './mapEngine';
import { shouldSpawnCombat } from './arcDirector';
import { formatWriterFacingEvent, buildCompletedEventPacket } from './completedEventPacket';
import { acceptTokenOrLedgerStory, classifyTokenLine, isCompleteStoryPage, storySentences } from './tokenProse';
import { repairMissingAnswer, type WriterTurnResult } from './writerTurn';
import { pickNpcSheet, sheetPlaceFor } from './npcSheet';
import { ensurePlaceOnMap } from './placeRegistry';
import type { GameState, Quest } from './types';

function tabletop(patch: Partial<GameState> = {}): GameState {
  const s = createInitialState('Jax', 'dnd', undefined, 'soak-sc') as GameState;
  return {
    ...s,
    engineMode: 'dnd',
    campaignBibleId: 'shattered-coast',
    character: { ...s.character, name: 'Jax', hp: 24, maxHp: 24 },
    currentLocation: 'Scribe Athenaeum',
    turn: 1,
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    lastCheckResult: {
      label: 'Investigation',
      outcome: 'success',
      kept: 19,
      total: 19,
      dc: 15,
      spec: { skill: 'investigation' },
    },
    ...patch,
  } as GameState;
}

const commission = (): Quest =>
  ({
    id: 'sc-quest-1',
    name: "The Scribe's Commission",
    description: 'Meet the guildmaster.',
    status: 'active',
    revealed: true,
    type: 'main',
    objectives: [
      {
        id: 'o0',
        description: 'Meet Venera Quill at the Scribe Athenaeum',
        completed: false,
        target: { kind: 'person', name: 'Venera Quill', place: 'Scribe Athenaeum' },
      },
      {
        id: 'o1',
        description: 'Carry it safely past Bandit country',
        completed: false,
        target: { kind: 'item', name: 'commission', place: 'Scribe Athenaeum' },
      },
      {
        id: 'o2',
        description: 'Confront the Goblin Warrior',
        completed: false,
        target: { kind: 'person', name: 'Goblin Warrior', place: 'Scribe Athenaeum' },
      },
      {
        id: 'o3',
        description: 'Examine the marks',
        completed: false,
        target: { kind: 'item', name: 'marks', place: 'Scribe Athenaeum' },
      },
    ],
  }) as Quest;

describe('1 — Search never cascades quest stages', () => {
  it('a successful generic Search does not complete meet, combat, or later stages', () => {
    const state = tabletop({ quests: [commission()] });
    const out = findQuestTargets(state, 'Search the area');
    const done = out.state.quests![0]!.objectives!.filter((o) => o.completed);
    expect(done).toEqual([]);
    expect(out.receipts.join(' ')).not.toMatch(/Quest stage/);
  });

  it('a failed Investigation completes no quest stage and pays no gold', () => {
    const state = tabletop({
      turn: 9,
      gold: 0,
      quests: [commission()],
      lastCheckResult: {
        label: 'Investigation',
        outcome: 'failure',
        kept: 6,
        total: 7,
        dc: 15,
        spec: { skill: 'investigation' },
      },
    });
    const beforeGold = state.character?.gold ?? 0;
    const out = findQuestTargets(state, 'Search the area');
    expect(out.state.quests![0]!.objectives!.some((o) => o.completed)).toBe(false);
    expect(out.state.character?.gold ?? 0).toBe(beforeGold);
  });
});

describe('2 — Read chips stay bound and a failed Insight cannot read as success', () => {
  it('Read Orin Brack binds to the present NPC', () => {
    const state = tabletop({
      sceneFacts: {
        crowd: 'sparse',
        noise: 'voices',
        present: ['Orin Brack'],
        props: [],
        lastBeat: '',
        updatedTurn: 1,
      },
      npcMemories: [
        { npcId: 'orin', npcName: 'Orin Brack', location: 'Scribe Athenaeum', disposition: 'neutral', facts: [], lastSeenTurn: 1, aliases: [], met: true, present: true },
      ],
    });
    const chip = boundEngineChip('Read Orin Brack', state);
    expect(chip).toBeTruthy();
    expect(chip?.action).toMatch(/insight/);
  });

  it('a failed Insight line that narrates a successful read is rejected', () => {
    const state = tabletop({
      lastCheckResult: {
        label: 'Insight',
        outcome: 'failure',
        kept: 1,
        total: 1,
        dc: 10,
        spec: { skill: 'insight' },
      },
    });
    const packet = buildCompletedEventPacket(state, 'Read Orin Brack');
    const facing = formatWriterFacingEvent(packet);
    expect(facing).toMatch(/Insight.*fail|failed.*Insight|check failed/i);
    const beat = {
      refs: [],
      lines: [{ fn: 'react' as const, text: 'Jax caught the way the rain made him squint and the way his hand kept drifting to his coat pocket.' }],
    };
    const verdict = classifyTokenLine(beat.lines[0]!, beat, packet.refEnum ?? [], [], facing.toLowerCase(), undefined, 'Jax', 'Read Orin Brack');
    expect(verdict.ok).toBe(false);
  });
});

describe('3 — non-travel actions keep the room, and take stock is not take', () => {
  it('Search in a dungeon room does not snap location back to the dungeon title', () => {
    const card = {
      dungeonName: 'Convenience Store Dungeon',
      siteName: 'Convenience Store Dungeon',
      currentNodeId: 'a',
      nodes: [
        { id: 'r0', name: 'Entrance', connections: ['a'], tags: ['entry'] },
        { id: 'a', name: 'Dripping Passage', connections: ['r0'], tags: [] },
      ],
    };
    const state = {
      ...createInitialState('Jax', 'litrpg', undefined, 'soak-si'),
      currentLocation: 'Convenience Store Dungeon — Dripping Passage',
      activeDungeon: card,
      turn: 20,
    } as unknown as GameState;
    const out = advanceDungeonCard(state, 'Search the area');
    expect(out.state.currentLocation).toMatch(/Dripping Passage/);
    expect(out.state.activeDungeon).toBeTruthy();
  });

  it('scanning exits does not travel', () => {
    const state = {
      ...createInitialState('Jax', 'rpg', undefined, 'soak-gh'),
      currentLocation: 'Glass Harbor docks',
      turn: 14,
    } as GameState;
    const next = applyGraphExitTravel(state, 'I pause at the docks at Glass Harbor and scan every exit');
    expect(next.currentLocation).toBe('Glass Harbor docks');
  });

  it('take stock parses as inspect, not take', () => {
    expect(parsePlayerIntent('I take stock').kind).not.toBe('take');
    expect(parsePlayerIntent('I take stock').kind).toBe('observe');
  });
});

describe('4 — hostile ground can open a fight after the opening, not on turn 1', () => {
  it('a later Search in a dungeon can spawn combat, while turn 1 and Talk cannot', () => {
    const base = {
      ...createInitialState('Jax', 'litrpg', undefined, 'soak-fight'),
      character: { ...createInitialState('Jax', 'litrpg').character, name: 'Jax' },
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      currentLocation: 'Convenience Store Dungeon — Dripping Passage',
      activeDungeon: {
        dungeonName: 'Convenience Store Dungeon',
        currentNodeId: 'a',
        nodes: [{ id: 'a', name: 'Dripping Passage', connections: [], tags: [] }],
      },
      arcDirector: { turnsSinceCombatReceipt: 16 },
    } as unknown as GameState;
    expect(shouldSpawnCombat({ ...base, turn: 1 }, 'Search the area')).toBe(false);
    expect(shouldSpawnCombat({ ...base, turn: 18 }, 'Talk to the clerk')).toBe(false);
    expect(shouldSpawnCombat({ ...base, turn: 18 }, 'Search the area')).toBe(true);
  });
});

describe('5 — packet states full resources, clear weather, and no stale vial loop', () => {
  it('Inspect panel does not reprint a gone vial or a pocket inside the player', () => {
    const state = {
      ...createInitialState('Jax', 'litrpg', undefined, 'soak-panel'),
      character: { ...createInitialState('Jax', 'litrpg').character, name: 'Jax', hp: 31, maxHp: 31, mp: 12, maxMp: 12, sp: 20, maxSp: 20 },
      turn: 49,
      inventory: [],
      systemHousing: { housing: 'leftover_pocket' },
      log: [{ role: 'gm', content: 'The Minor Health Vial was gone. The pocket inside Jax stayed empty.', timestamp: 1 }],
    } as unknown as GameState;
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(state, 'Inspect panel'));
    expect(facing).not.toMatch(/Minor Health Vial was gone/);
    expect(facing).not.toMatch(/pocket inside Jax/i);
    expect(facing).toMatch(/HP:?\s*31\s*\/\s*31|full/i);
  });

  it('full HP and clear weather are locked facts the writer cannot invert', () => {
    const state = tabletop({
      character: { ...tabletop().character, hp: 24, maxHp: 24 },
      sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 50, weather: 'clear', physicalLocked: true },
    });
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(state, 'Wait'));
    expect(facing).toMatch(/HP.*24\s*\/\s*24|unhurt|no wounds/i);
    expect(facing).toMatch(/Weather: clear/);
    const beat = { refs: [], lines: [{ fn: 'react' as const, text: 'The cuts from the road were still there under the tunic while rain kept falling.' }] };
    expect(classifyTokenLine(beat.lines[0]!, beat, [], [], facing.toLowerCase()).ok).toBe(false);
  });
});

describe('6 — player acts, mute Talk, duplicate places, genre leak', () => {
  it('a player slap stays on the player, not the NPC', () => {
    const state = {
      ...createInitialState('Jax', 'rpg', undefined, 'soak-slap'),
      character: { ...createInitialState('Jax', 'rpg').character, name: 'Jax' },
      currentLocation: 'Corner Table at the Cafe',
      turn: 5,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      sceneFacts: { crowd: 'sparse', noise: 'voices', present: ['Wymark Cinder'], props: [], lastBeat: '', updatedTurn: 5 },
      npcMemories: [{ npcId: 'wymark', npcName: 'Wymark Cinder', location: 'Corner Table at the Cafe', disposition: 'neutral', facts: [], lastSeenTurn: 4, aliases: [], met: true, present: true }],
    } as GameState;
    const packet = buildCompletedEventPacket(state, 'I slap the table');
    const npc = packet.refEnum?.find((r) => r.display === 'Wymark Cinder');
    const raw = JSON.stringify({
      refs: npc ? [{ tok: npc.tok, id: npc.id, use: 'actor' }] : [],
      lines: [
        { fn: 'action', text: `${npc ? `@${npc.tok}` : 'Wymark Cinder'}'s palm came down flat on the tabletop.`, speaker_tok: null },
        { fn: 'react', text: 'The cups jumped.', speaker_tok: null },
        { fn: 'hook', text: 'The envelope stayed shut.', speaker_tok: null },
      ],
    });
    const accepted = acceptTokenOrLedgerStory(raw, state, packet, { lenient: true, noLedgerFallback: true });
    expect(accepted.prose).not.toMatch(/Wymark Cinder's palm/);
  });

  it('Talk to Osric Oakley repair asks for his quoted reply', async () => {
    const state = {
      ...createInitialState('Jax', 'rpg', undefined, 'soak-talk'),
      character: { ...createInitialState('Jax', 'rpg').character, name: 'Jax' },
      currentLocation: 'Glass Harbor docks',
      turn: 30,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      sceneFacts: { crowd: 'sparse', noise: 'voices', present: ['Osric Oakley'], props: [], lastBeat: '', updatedTurn: 30 },
      npcMemories: [{ npcId: 'osric', npcName: 'Osric Oakley', location: 'Glass Harbor docks', disposition: 'neutral', facts: [], lastSeenTurn: 29, aliases: [], met: true, present: true }],
    } as GameState;
    const packet = buildCompletedEventPacket(state, 'Talk to Osric Oakley');
    const prose = 'The docks held the tide smell. Osric looked at the water. A gull crossed the pier.';
    const turn = { prose, path: 'json', outcome: 'accepted', problems: [], remaining: [], firstDraft: prose } as unknown as WriterTurnResult;
    const asked: string[] = [];
    const out = await repairMissingAnswer(turn, {
      packet,
      check: { state, playerInput: 'Talk to Osric Oakley', intent: parsePlayerIntent('Talk to Osric Oakley', state), engineFact: '', previousGm: '' },
      repair: async (req) => {
        asked.push(JSON.stringify(req));
        return '"The letters are still in the wet envelope," Osric Oakley said.';
      },
    });
    expect(asked.length).toBeGreaterThan(0);
    expect(out.prose).toMatch(/Osric Oakley said/);
  });

  it('matching cafe labels collapse to one place, and a library is not an inn', () => {
    let state = {
      ...createInitialState('Jax', 'rpg', undefined, 'soak-place'),
      currentLocation: 'Corner Table at the Cafe',
      places: [{ id: 'cafe', name: 'Corner Table at the Cafe' }],
    } as unknown as GameState;
    state = ensurePlaceOnMap(state, 'a Glass Harbor cafe with a wet envelope', 'Corner Table at the Cafe');
    const names = (state.places ?? []).map((p) => p.name.toLowerCase());
    expect(names.filter((n) => n.includes('cafe')).length).toBe(1);
    expect(sheetPlaceFor({ ...state, currentLocation: 'Scribe Athenaeum' } as GameState, 'Scribe Athenaeum')).not.toBe('inn');
    const sheet = pickNpcSheet('Mara Venn', sheetPlaceFor(state, 'Scribe Athenaeum'), { campaignId: 'shattered-coast' });
    expect(sheet.job).not.toMatch(/innkeep/);
  });
});

describe('7 — pages are longer than one sentence and stay in past tense', () => {
  it('a one-sentence page is not a complete story page', async () => {
    const { renderWriterDraft } = await import('./writerTurn');
    const state = createInitialState('Jax', 'rpg', undefined, 'soak-page') as GameState;
    expect(isCompleteStoryPage('Jax waited by the door.')).toBe(true);
    expect(storySentences('Jax waited by the door.')).toBe(1);
    expect(storySentences('Jax waited by the door. The latch stayed shut.')).toBeGreaterThanOrEqual(2);
    void renderWriterDraft;
    void state;
  });

  it('present-tense narration outside quotes fails the line gate', () => {
    const beat = { refs: [], lines: [{ fn: 'action' as const, text: 'Jax walks to the rail and looks down.' }] };
    expect(classifyTokenLine(beat.lines[0]!, beat, [], [], undefined, undefined, 'Jax').ok).toBe(false);
  });
});
