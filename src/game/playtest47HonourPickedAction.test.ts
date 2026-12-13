/**
 * Brief 47 — writer packet honours the committed action id and target ids.
 * Sanity only; live person-read is acceptance.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import {
  buildCompletedEventPacket,
  formatWriterFacingEvent,
  resolveActionIdFromState,
  verbFromActionId,
} from './completedEventPacket';
import { stampOfferedChipChecks, engineChips } from './choicePipeline';
import { closedUniverseFallbacks } from './padUniverse';
import { ensureQuestFloor } from './questGenerator';
import { stepOriginCreation } from './storyRpgProgress';
import { isOriginOpen, ORIGIN_QUICK_START_CHIP } from './rules/rpgOrigin';
import type { GameState } from './types';

function withPresent(state: GameState, names: string[]): GameState {
  return {
    ...state,
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: names,
      props: ['table'],
      lastBeat: 'gate',
      updatedTurn: state.turn ?? 0,
    },
    npcMemories: names.map((npcName) => ({
      npcId: `npc:${npcName}`,
      npcName,
      disposition: 'neutral' as const,
      facts: [],
      introSpoken: true,
      relationshipStatus: 'stranger' as const,
      lastSeenTurn: state.turn ?? 0,
    })),
  };
}

describe('brief 47 honour the picked action', () => {
  it('writer-facing packet carries the committed action id and target ids (not a blank PLAYER act)', () => {
    let state = createInitialState(undefined, 'dnd') as GameState;
    state = withPresent(state, ['Tamsin Elder', 'Bertil Crane']);
    state = {
      ...state,
      openingEstablishment: {
        ...(state.openingEstablishment ?? { pending: [], answers: {}, complete: true }),
        complete: true,
        pending: [],
        answers: { name: 'Simon' },
      },
      character: { ...state.character, name: 'Simon Parker' },
      offeredPad: {
        turn: state.turn ?? 1,
        choices: ['Ask Tamsin Elder what they want'],
        chips: [
          {
            actionId: 'person:npc:Tamsin Elder:agenda',
            label: 'Ask Tamsin Elder what they want',
            kind: 'affordance',
            entityId: 'npc:Tamsin Elder',
            slotCategory: 'talk',
          },
        ],
      },
    };

    const packet = buildCompletedEventPacket(state, 'person:npc:Tamsin Elder:agenda');
    expect(packet.actionId).toBe('person:npc:Tamsin Elder:agenda');
    expect(packet.targetIds).toEqual(['npc:Tamsin Elder']);
    expect(packet.target).toMatch(/Tamsin/i);
    expect(packet.verb).toBe('spoke');

    const facing = formatWriterFacingEvent(packet);
    expect(facing).toMatch(/ACTION ID:\s*person:npc:Tamsin Elder:agenda/);
    expect(facing).toMatch(/TARGET IDS:\s*npc:Tamsin Elder/);
    expect(facing).not.toMatch(/Father Aldous/i);
    // T10ECHO stays: do not paste the player's label for the writer to restate.
    expect(facing).toMatch(/PLAYER: \(already shown in UI/);
  });

  it('LitRPG Analyze rumor routes stamp a system id, not skill:, and resolve as read not search', () => {
    const base = createInitialState(undefined, 'litrpg') as GameState;
    const seeded: GameState = {
      ...base,
      campaignBibleId: 'summoned-pact',
      seed: '47-sign',
      character: { ...base.character, name: 'Chloe' },
      currentLocation: 'Lowmarket',
      npcMemories: [
        {
          npcId: 'npc:Handler Vale',
          npcName: 'Handler Vale',
          disposition: 'friendly',
          facts: [],
          introSpoken: true,
          relationshipStatus: 'acquaintance',
          lastSeenTurn: 0,
          goal: { motivation: 'Knowledge', target: 'the rumor' },
        },
      ],
      quests: [],
    };
    const floored = ensureQuestFloor(seeded);
    const quest = floored.quest ?? (floored.state.quests ?? []).find((q) => (q.objectives ?? []).some((o) => (o.routes ?? []).length));
    expect(quest).toBeTruthy();
    const routes = (quest!.objectives ?? []).flatMap((o) => o.routes ?? []);
    expect(routes.some((r) => /Read the signs of/i.test(r.label ?? ''))).toBe(false);
    const readSign = routes.find((r) => /^Analyze /i.test(r.label ?? ''));
    expect(readSign).toBeTruthy();
    expect(readSign!.entityId).toMatch(/^system:/);
    expect(readSign!.entityId).not.toMatch(/^skill:/);
    expect(readSign!.id).toMatch(/-system$/);

    const stepId = (quest!.objectives ?? []).find((o) => (o.routes ?? []).some((r) => r.id === readSign!.id))!.id;
    const actionId = `quest-route:${quest!.id}:${stepId}:${readSign!.id}`;
    expect(verbFromActionId(actionId)).toBe('read');
    expect(verbFromActionId(actionId)).not.toBe('inspected');

    const withChip: GameState = {
      ...floored.state,
      offeredPad: {
        turn: 1,
        choices: [readSign!.label],
        chips: [
          {
            actionId,
            label: readSign!.label,
            kind: 'affordance',
            entityId: readSign!.entityId,
            slotCategory: 'scene',
          },
        ],
      },
    };
    const packet = buildCompletedEventPacket(withChip, actionId);
    expect(packet.actionId).toBe(actionId);
    expect(packet.targetIds).toEqual([readSign!.entityId]);
    expect(packet.verb).toBe('read');
    const facing = formatWriterFacingEvent(packet);
    expect(facing).toMatch(new RegExp(`ACTION ID:\\s*${actionId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    expect(facing).toMatch(/TARGET IDS:\s*system:/);
  });

  it('Ask chips bind a present CAST entity id; nameless Ask is not offered when CAST is plural or empty', () => {
    let empty = createInitialState(undefined, 'dnd') as GameState;
    empty = withPresent(empty, []);
    const emptyPads = closedUniverseFallbacks(empty);
    expect(emptyPads.some((p) => /^ask what they want$/i.test(p))).toBe(false);

    let gate = withPresent(createInitialState(undefined, 'dnd') as GameState, [
      'Tamsin Elder',
      'Bertil Crane',
    ]);
    gate = {
      ...gate,
      openingEstablishment: {
        ...(gate.openingEstablishment ?? { pending: [], answers: {}, complete: true }),
        complete: true,
        pending: [],
        answers: {},
      },
    };
    const pads = closedUniverseFallbacks(gate);
    expect(pads.some((p) => /^ask what they want$/i.test(p.trim()))).toBe(false);
    const namedAsk = pads.find((p) => /^ask\s+/i.test(p) && /what they want/i.test(p));
    expect(namedAsk).toBeTruthy();
    expect(namedAsk).toMatch(/Tamsin|Bertil/i);

    let stamped = {
      ...gate,
      choices: ['Ask what they want', 'Ask Tamsin Elder what they want', 'Look around'],
      offeredPad: {
        turn: gate.turn ?? 1,
        choices: ['Ask what they want', 'Ask Tamsin Elder what they want', 'Look around'],
        chips: [
          { actionId: 'label:ask what they want', label: 'Ask what they want', kind: 'compiled' },
          {
            actionId: 'label:ask tamsin elder what they want',
            label: 'Ask Tamsin Elder what they want',
            kind: 'compiled',
          },
          { actionId: 'label:look around', label: 'Look around', kind: 'compiled' },
        ],
      },
    } as GameState;
    stamped = stampOfferedChipChecks(stamped);
    const chips = stamped.offeredPad?.chips ?? [];
    expect(chips.some((c) => /^ask what they want$/i.test((c.label ?? '').trim()))).toBe(false);
    const askTam = chips.find((c) => /Ask Tamsin Elder what they want/i.test(c.label ?? ''));
    expect(askTam?.entityId).toMatch(/Tamsin/i);
    expect(askTam?.actionId).toBeTruthy();

    // No verb-list Ask/Talk scan: combat "Press the attack" must stay on the pad.
    let combatPad = {
      ...gate,
      offeredPad: {
        turn: gate.turn ?? 1,
        choices: ['Press the attack', 'Ask Tamsin Elder what they want'],
        chips: [
          { actionId: 'label:press the attack', label: 'Press the attack', kind: 'compiled' },
          {
            actionId: 'label:ask tamsin elder what they want',
            label: 'Ask Tamsin Elder what they want',
            kind: 'compiled',
          },
        ],
      },
    } as GameState;
    combatPad = stampOfferedChipChecks(combatPad);
    const combatChips = combatPad.offeredPad?.chips ?? [];
    expect(combatChips.some((c) => (c.label ?? '') === 'Press the attack')).toBe(true);
  });

  it('origin / Quick start commits an origin action id the packet can honour', () => {
    let state = createInitialState(undefined, 'rpg') as GameState;
    state = {
      ...state,
      campaignBibleId: 'salt-road-heist',
      seed: '47-origin',
      turn: 0,
      openingEstablishment: {
        ...(state.openingEstablishment ?? { pending: [], answers: {}, complete: false }),
        complete: true,
        pending: [],
        answers: { name: 'Jax' },
        sceneWritten: true,
        sceneProse: 'The cliff path waited.',
      },
      character: { ...state.character, name: 'Jax', origin: undefined },
    };
    expect(isOriginOpen(state)).toBe(true);
    const step = stepOriginCreation(state, ORIGIN_QUICK_START_CHIP);
    expect(step).not.toBeNull();
    expect(step!.state.character.origin).toBeTruthy();
    expect(isOriginOpen(step!.state)).toBe(false);

    const originId = `origin:${step!.state.character.origin}`;
    expect(verbFromActionId(originId)).toBe('chose');
    const withOrigin: GameState = {
      ...step!.state,
      offeredPad: {
        turn: 0,
        choices: [ORIGIN_QUICK_START_CHIP],
        chips: [
          {
            actionId: originId,
            label: ORIGIN_QUICK_START_CHIP,
            kind: 'compiled',
            entityId: originId,
          },
        ],
      },
    };
    expect(resolveActionIdFromState(withOrigin, ORIGIN_QUICK_START_CHIP)).toBe(originId);
    const packet = buildCompletedEventPacket(withOrigin, originId);
    expect(packet.actionId).toBe(originId);
    expect(formatWriterFacingEvent(packet)).toMatch(new RegExp(`ACTION ID:\\s*${originId}`));
  });

  it('stampOfferedChipChecks keeps entityId on the pad record', () => {
    let state = withPresent(createInitialState(undefined, 'litrpg') as GameState, ['Wenna Holt']);
    state = {
      ...state,
      openingEstablishment: {
        ...(state.openingEstablishment ?? { pending: [], answers: {}, complete: true }),
        complete: true,
        pending: [],
        answers: { name: 'Jax' },
      },
      character: { ...state.character, name: 'Jax' },
      currentLocation: 'Lowmarket',
    };
    const raw = engineChips(state);
    const withEntity = raw.find((c) => c.entityId);
    expect(withEntity).toBeTruthy();
    const stamped = stampOfferedChipChecks({
      ...state,
      offeredPad: {
        turn: state.turn ?? 1,
        choices: raw.map((c) => c.label),
        chips: raw.map((c) => ({
          actionId: c.action,
          label: c.label,
          kind: c.kind,
          entityId: c.entityId,
          slotCategory: c.slotCategory,
        })),
      },
    });
    const kept = stamped.offeredPad?.chips?.find((c) => c.actionId === withEntity!.action);
    expect(kept?.entityId).toBe(withEntity!.entityId);
  });
});
