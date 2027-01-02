/**
 * 100-turn soak pass 2. Red first, then the engine owners.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { findHardItemUseClaims } from './suggestionValidation';
import { validateActionHard } from './actionValidation';
import { buildCompletedEventPacket, checkPacketInvariants, formatWriterFacingEvent } from './completedEventPacket';
import { commitTravel } from './travelJourney';
import { applyTabletopQuestTurn, placeTabletopQuestTargets } from './tabletopQuestProgress';
import { applyQuestRouteOutcome, withModeQuestRoutes } from './questRoutes';
import { ensureQuestFloor } from './questGenerator';
import { enrichQuestJournalFields } from './questJournalEnrich';
import { classifyTokenLine } from './tokenProse';
import { repairMissingAnswer, type WriterTurnResult } from './writerTurn';
import { parsePlayerIntent } from './intentParser';
import { resolveCheckContext } from './checkMath';
import { applyCharacterXpGain } from './characterXp';
import type { GameState, Quest } from './types';

function tabletop(patch: Partial<GameState> = {}): GameState {
  const s = createInitialState('Jax', 'dnd', undefined, 'soak100b-tt') as GameState;
  return {
    ...s,
    engineMode: 'dnd',
    campaignBibleId: 'verdant-blight',
    character: { ...s.character, name: 'Jax', hp: 24, maxHp: 24 },
    currentLocation: 'Whitvale green',
    turn: 9,
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    ...patch,
  } as GameState;
}

describe('1 — drink offers are not items, and Confirm push on is narratable', () => {
  it('a prepositional drink offer is not a missing inventory item', () => {
    const line = 'I offer to buy them a drink for their trouble.';
    const state = tabletop();
    expect(findHardItemUseClaims(line, state)).toEqual([]);
    const gate = validateActionHard(line, state, 'The travelers waited.');
    expect(gate.valid).toBe(true);
    expect(gate.refusalBody ?? '').not.toMatch(/for their trouble/);
  });

  it('Confirm push on builds a packet the writer can narrate', () => {
    const started = commitTravel(
      tabletop({
        campaignBibleId: 'shattered-coast',
        currentLocation: 'Greyhollow Inn',
        journey: null,
      }),
      'Go to Keep Gate',
    );
    let state = started.state;
    if (state.journey) {
      state = {
        ...state,
        pendingPushOnConfirm: { currentLevel: 1, nextLevel: 2, consequence: 'Push on.' },
        offeredPad: {
          turn: state.turn ?? 0,
          choices: ['Confirm push on', 'Cancel'],
          chips: [
            { label: 'Confirm push on', actionId: 'journey:push-on:confirm', kind: 'travel' },
            { label: 'Cancel', actionId: 'journey:push-on:cancel', kind: 'travel' },
          ],
        },
      };
    }
    const packet = buildCompletedEventPacket(state, 'Confirm push on', {
      travel: { arrived: false, underway: true, outcome: 'set out' },
    });
    expect(packet.actionId).toBeTruthy();
    expect(checkPacketInvariants(state, packet)).toBeNull();
    expect(packet.outcome).not.toBe('blocked');
  });
});

describe('2 — deed stages and completed quests stay closed', () => {
  const proof = (): Quest => ({
    id: 'gen-hub-proof',
    name: 'Proof for the Baroness',
    description: 'Bring proof.',
    status: 'active',
    revealed: true,
    type: 'side',
    giver: 'Baroness Mirelle',
    location: 'Whitvale green',
    objectives: [
      {
        id: 'p1',
        description: 'Bring proof to Baroness Mirelle',
        completed: false,
        place: 'Whitvale green',
        routes: [
          { id: 'p1-person', kind: 'person', label: 'Ask Baroness Mirelle about the lead', entityId: 'npc:Baroness Mirelle' },
          { id: 'p1-place', kind: 'place', label: 'Search Whitvale green for signs', entityId: 'place:Whitvale green', placeId: 'Whitvale green' },
          { id: 'p1-study', kind: 'study', label: 'Study the signs', entityId: 'study:p1' },
        ],
      },
    ],
  });

  it('Ask about a tip does not bring proof, and a finished quest is not issued again', () => {
    const state = tabletop({
      quests: [proof()],
      sceneFacts: { crowd: 'present', noise: 'quiet', present: ['Baroness Mirelle'], props: [], lastBeat: '', updatedTurn: 22 },
      npcMemories: [{ npcId: 'mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: [], lastSeenTurn: 22, location: 'Whitvale green' }],
    });
    const asked = applyTabletopQuestTurn(state, 'Ask Baroness Mirelle about a tip');
    expect(asked.state.quests![0]!.objectives![0]!.completed).toBe(false);

    const done = {
      ...state,
      quests: [{ ...proof(), status: 'completed' as const, objectives: proof().objectives!.map((o) => ({ ...o, completed: true })) }],
    };
    const again = ensureQuestFloor(done);
    const copies = (again.state.quests ?? []).filter((q) => q.id === 'gen-hub-proof' || q.name === 'Proof for the Baroness');
    expect(copies).toHaveLength(1);
    expect(copies[0]!.status).toBe('completed');
  });

  it('Look around, Read, and a look-back do not finish survive, study, or hear stages', () => {
    const lit = {
      ...createInitialState('Jax', 'litrpg', undefined, 'soak100b-lit'),
      engineMode: 'litrpg' as const,
      campaignBibleId: 'ascending-spire',
      currentLocation: 'Floor 1 Antechamber',
      turn: 65,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      quests: [{
        id: 'first-ascent',
        name: 'First Ascent',
        description: 'Clear Floor 1.',
        status: 'active' as const,
        revealed: true,
        type: 'main' as const,
        location: 'Floor 1 Antechamber',
        objectives: [
          { id: 'fa-2', description: 'Survive Floor 1 laws', completed: false, place: 'Floor 1 Antechamber' },
        ],
      }],
    } as GameState;
    const placed = placeTabletopQuestTargets(lit);
    const looked = applyTabletopQuestTurn(placed, 'Look around');
    expect(looked.state.quests![0]!.objectives![0]!.completed).toBe(false);

    const study = tabletop({
      currentLocation: 'river ford',
      quests: [{
        id: 'signs',
        name: 'River signs',
        description: 'Study the ford.',
        status: 'active',
        revealed: true,
        type: 'main',
        location: 'river ford',
        objectives: [{ id: 's1', description: 'Study the signs at a river ford', completed: false, place: 'river ford' }],
      }],
      sceneFacts: { crowd: 'present', noise: 'quiet', present: ['Baroness Mirelle'], props: [], lastBeat: '', updatedTurn: 13 },
    });
    const read = applyTabletopQuestTurn(placeTabletopQuestTargets(study), 'Read Baroness Mirelle');
    expect(read.state.quests![0]!.objectives![0]!.completed).toBe(false);
  });
});

describe('3 — the witness placeholder never reaches leads or the packet', () => {
  it('route seeds and journal leads resolve or drop the placeholder', () => {
    const seeded = withModeQuestRoutes({
      id: 'lead',
      title: 'The Lead',
      objectives: ['Find who saw it'],
    }, 'rpg');
    const blob = JSON.stringify(seeded);
    expect(blob).not.toMatch(/witness who knows the lead/i);

    const quest = enrichQuestJournalFields({
      id: 'lead',
      name: 'The Lead',
      description: 'Find who saw it.',
      status: 'active',
      revealed: true,
      objectives: [{
        id: 'l1',
        description: 'Find who saw it.',
        completed: false,
        routes: [{ id: 'l1-person', kind: 'person', label: 'Ask a witness who knows the lead about the lead', entityId: 'npc:a witness who knows the lead' }],
      }],
    } as Quest);
    expect((quest.openLeads ?? []).join(' ')).not.toMatch(/witness who knows the lead/i);

    const state = {
      ...createInitialState('Jax', 'rpg', undefined, 'soak100b-rpg'),
      engineMode: 'rpg' as const,
      currentLocation: 'Whitvale forge',
      turn: 27,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      quests: [quest],
    } as GameState;
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(state, 'Look around'));
    expect(facing).not.toMatch(/witness who know/i);
  });
});

describe('4 — a LitRPG road trip arrives, and real XP can reach level 3', () => {
  it('Walk on finishes the trip and the next look stays at the destination', () => {
    const started = commitTravel(
      {
        ...createInitialState('Jax', 'litrpg', undefined, 'soak100b-road'),
        engineMode: 'litrpg',
        campaignBibleId: 'ascending-spire',
        currentLocation: 'Spire Gate Plaza',
        turn: 10,
        openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      } as GameState,
      'Go to Floor 1 Antechamber',
    );
    let state = started.state;
    for (let i = 0; i < 4 && state.journey; i++) state = commitTravel(state, 'Walk on').state;
    expect(state.journey ?? null).toBeNull();
    expect(state.currentLocation).toMatch(/Floor 1 Antechamber/);
    const look = commitTravel(state, 'Look around');
    expect(look.state.currentLocation).toMatch(/Floor 1 Antechamber/);
    expect(look.state.journey ?? null).toBeNull();
  });

  it('level 2 at 161 XP reaches level 3 after a real award', () => {
    const character = { ...createInitialState('Jax', 'litrpg').character, level: 2, xp: 161, xpToNext: 187 };
    const next = applyCharacterXpGain(character, 40, 'litrpg');
    expect(next.character.level).toBeGreaterThanOrEqual(3);
  });
});

describe('5 — non-rain weather cannot be narrated as rain', () => {
  it('overcast, fog, and clear all reject a rain line', () => {
    for (const weather of ['fog', 'clear', 'cloudy'] as const) {
      const state = {
        ...createInitialState('Jax', 'litrpg', undefined, 'soak100b-wx'),
        engineMode: 'litrpg' as const,
        currentLocation: 'Spire Gate Plaza',
        turn: 20,
        sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 20, weather, physicalLocked: true },
      } as GameState;
      const facing = formatWriterFacingEvent(buildCompletedEventPacket(state, 'Look around'));
      expect(facing).toMatch(new RegExp(`Weather: ${weather}`));
      expect(facing.toLowerCase()).not.toMatch(/\brain\b/);
      const beat = { refs: [], lines: [{ fn: 'place' as const, text: 'Rain kept falling on the plaza stones.' }] };
      const verdict = classifyTokenLine(beat.lines[0]!, beat, [], [], facing.toLowerCase(), undefined, 'Jax', 'Look around');
      expect(verdict.ok, weather).toBe(false);
    }
  });
});

describe('6 — Talk to an NPC always gets that NPC speaking', () => {
  it('a mute Talk to turn is repaired even when the roster name is the chip target', async () => {
    const state = tabletop({
      sceneFacts: { crowd: 'present', noise: 'quiet', present: ['Baroness Mirelle'], props: [], lastBeat: '', updatedTurn: 16 },
      npcMemories: [{ npcId: 'mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: [], lastSeenTurn: 16, location: 'Whitvale green' }],
    });
    const packet = buildCompletedEventPacket(state, 'Talk to Baroness Mirelle');
    const turn = {
      prose: 'Jax spoke with Baroness Mirelle. The green stayed quiet.',
      outcome: 'accepted',
      path: 'token',
      remaining: [],
    } as unknown as WriterTurnResult;
    const repaired = await repairMissingAnswer(turn, {
      packet,
      check: {
        state,
        playerInput: 'Talk to Baroness Mirelle',
        intent: parsePlayerIntent('Talk to Baroness Mirelle', state),
        engineFact: 'Baroness Mirelle is here.',
      } as never,
      repair: async () => '"The ford signs are fresh," Baroness Mirelle said.',
    });
    expect(repaired.prose).toMatch(/Baroness Mirelle said/);
    expect(repaired.prose).toMatch(/ford signs/);
  });
});

describe('7 — doubled names, self-address, road echo, and article agreement', () => {
  it('the line gate rejects the leaked strings', () => {
    const cases = [
      'Jax drew the Worn Iron Shortsword [Worn Iron Shortsword].',
      'Hale said, "Hale, the package can wait."',
      'Jax walked the back streets between the back streets.',
      'Jax lifted a axe from the bench.',
    ];
    for (const text of cases) {
      const beat = { refs: [], lines: [{ fn: 'action' as const, text }] };
      const verdict = classifyTokenLine(beat.lines[0]!, beat, [], [], '', undefined, 'Jax', 'Look around');
      expect(verdict.ok, text).toBe(false);
    }
  });

  it('a repair offer is not an Intimidation check', () => {
    const state = {
      ...createInitialState('Jax', 'rpg', undefined, 'soak100b-offer'),
      engineMode: 'rpg' as const,
      currentLocation: 'Whitvale forge',
    } as GameState;
    const intent = parsePlayerIntent('I offer to repair the dull blade.', state);
    const ctx = resolveCheckContext(state, intent, 'I offer to repair the dull blade.');
    expect(ctx.label).not.toMatch(/Intimidation/i);
  });
});
