/**
 * 100-turn soak root causes. Red first, then the engine owners.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { validateActionHard } from './actionValidation';
import { findHardItemUseClaims } from './suggestionValidation';
import { buildCompletedEventPacket, checkPacketInvariants, formatWriterFacingEvent } from './completedEventPacket';
import { applyTabletopQuestTurn, placeTabletopQuestTargets } from './tabletopQuestProgress';
import { applyStoryRpgTurn } from './storyRpgProgress';
import { applyQuestRouteOutcome, openRouteView, routeAffordanceChips } from './questRoutes';
import { classifyTokenLine } from './tokenProse';
import { parsePlayerIntent } from './intentParser';
import { extractSceneFacts, mergeSceneFacts } from './sceneFacts';
import { resolveEngineFight } from './engineFight';
import { commitTravel } from './travelJourney';
import { xpGainVoiceAside } from './arcDirector';
import { applyQuestAddProposals, playerFacingQuestNotes } from './questGenerator';
import { repairMissingAnswer, type WriterTurnResult } from './writerTurn';
import { resolveTypedFreeText } from './typedFreeText';
import { parsePlayerSteps, sheetContextFromState } from './intentParser';
import type { GameState, Quest } from './types';

function lit(patch: Partial<GameState> = {}): GameState {
  const s = createInitialState('Jax', 'litrpg', undefined, 'soak100-spire') as GameState;
  return {
    ...s,
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    character: { ...s.character, name: 'Jax', hp: 28, maxHp: 28, mp: 12, maxMp: 12, sp: 20, maxSp: 20, level: 2, xp: 177 },
    currentLocation: 'Floor 1 Antechamber',
    turn: 40,
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    inventory: [
      { id: 'ration', name: 'Ration Brick', rarity: 'Common', quantity: 1, itemType: 'consumable' },
      { id: 'draught', name: 'Minor Healing Draught', rarity: 'Common', quantity: 1, itemType: 'consumable' },
    ],
    ...patch,
  } as GameState;
}

function rpg(patch: Partial<GameState> = {}): GameState {
  const s = createInitialState('Jax', 'rpg', undefined, 'soak100-ember') as GameState;
  return {
    ...s,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    character: { ...s.character, name: 'Jax' },
    currentLocation: 'Whitvale forge',
    turn: 22,
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: {
      crowd: 'present',
      noise: 'quiet',
      present: ['Hobb Rowan', 'Rhea Fenwick'],
      props: [],
      lastBeat: '',
      updatedTurn: 22,
    },
    npcMemories: [
      { npcId: 'hobb', npcName: 'Hobb Rowan', disposition: 'neutral', facts: [], lastSeenTurn: 22, location: 'Whitvale forge' },
      { npcId: 'rhea', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: [], lastSeenTurn: 22, location: 'Whitvale forge' },
    ],
    ...patch,
  } as GameState;
}

describe('1 — offer lines are not missing items, and Look around clears the repair hold', () => {
  const lines = [
    'I offer to work for Hobb Rowan if he will teach me the forge.',
    'I offer to repair a dull blade for the smith.',
    'I offer to sell or trade what I can spare.',
    'I ask about the blackened crops in Whitvale.',
    'I offer Hale Jessop a fair deal for the work.',
    'I offer Heleda Thatch a deal on the repairs.',
  ];

  it('typed offers, NPC names, and place topics are not inventory claims', () => {
    const state = rpg();
    for (const line of lines) {
      expect(findHardItemUseClaims(line, state), line).toEqual([]);
      const gate = validateActionHard(line, state, 'Hobb Rowan waited at the forge.');
      expect(gate.valid, `${line} → ${gate.refusalBody ?? ''}`).toBe(true);
      expect(gate.refusalBody ?? '').not.toMatch(/^You have no /);
    }
  });

  it('a repair-hold Look around click builds a narratable packet', () => {
    const state = rpg({
      offeredPad: { turn: 22, choices: ['Talk to Hobb Rowan'], chips: [{ label: 'Talk to Hobb Rowan', actionId: 'person:hobb:talk' }] },
    });
    const packet = buildCompletedEventPacket(state, 'Look around');
    expect(packet.actionId).toBeTruthy();
    expect(checkPacketInvariants(state, packet)).toBeNull();
  });
});

describe('2 — quest stages wait for the deed', () => {
  it('Look inward does not defeat the Floor Warden or finish the exit', () => {
    const quest: Quest = {
      id: 'first-ascent',
      name: 'First Ascent',
      description: 'Clear Floor 1.',
      status: 'active',
      revealed: true,
      type: 'main',
      objectives: [
        { id: 'fa-1', description: 'Enter the Spire', completed: true },
        { id: 'fa-2', description: 'Survive Floor 1 laws', completed: true },
        { id: 'fa-3', description: 'Defeat Floor Warden', completed: false, place: 'Floor 1 Antechamber' },
        { id: 'fa-4', description: 'Exit and register', completed: false, place: 'Floor 1 Antechamber' },
      ],
    };
    let state = lit({ quests: [{ ...quest, location: 'Floor 1 Antechamber' }], currentLocation: 'Floor 1 Antechamber' });
    state = placeTabletopQuestTargets(state);
    const out = applyTabletopQuestTurn(state, 'Look inward');
    const open = out.state.quests![0]!.objectives!.filter((o) => !o.completed).map((o) => o.description);
    expect(open).toEqual(['Defeat Floor Warden', 'Exit and register']);
    expect(out.receipts.join(' ')).not.toMatch(/Defeat Floor Warden|Exit and register/);
  });

  it('asking about the plot does not finish switching the goblet', () => {
    const quest: Quest = {
      id: 'bitter-toast',
      name: 'The Bitter Toast',
      description: 'Switch the goblet.',
      status: 'active',
      revealed: true,
      type: 'main',
      objectives: [
        {
          id: 'bt-1',
          description: 'Distract the high steward long enough to switch the jeweled goblet on the high table.',
          completed: false,
          routes: [
            { id: 'bt-1-person', kind: 'person', label: 'Ask Hobb Rowan about the lead', entityId: 'npc:Hobb Rowan' },
            { id: 'bt-1-place', kind: 'place', label: 'Search the high table for signs', entityId: 'place:high table', placeId: 'Whitvale forge' },
            { id: 'bt-1-contact', kind: 'contact', label: 'Call on a standing contact for the lead', entityId: 'contact:bt-1' },
          ],
        },
      ],
    };
    const state = rpg({ quests: [quest] });
    const asked = applyStoryRpgTurn(state, 'Ask Hobb Rowan about the plot');
    expect(asked.state.quests![0]!.objectives![0]!.completed).toBe(false);
    expect(asked.receipts.join(' ')).not.toMatch(/Quest stage:.*Bitter Toast/i);
  });
});

describe('3 — a failed social check cannot be narrated as agreement', () => {
  it('nat-1 Persuasion locks the packet and the line gate', () => {
    const state = {
      ...createInitialState('Jax', 'dnd', undefined, 'soak100-verdant'),
      engineMode: 'dnd',
      character: { ...createInitialState('Jax', 'dnd').character, name: 'Jax' },
      currentLocation: 'Whitvale green',
      turn: 29,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      lastCheckResult: {
        label: 'Persuasion',
        outcome: 'failure',
        kept: 1,
        total: 2,
        dc: 10,
        spec: { skill: 'persuasion' },
      },
      sceneFacts: { crowd: 'present', noise: 'quiet', present: ['Zora Underhill'], props: [], lastBeat: '', updatedTurn: 29 },
    } as GameState;
    const packet = buildCompletedEventPacket(state, 'Persuade Zora Underhill');
    const facing = formatWriterFacingEvent(packet);
    expect(facing).toMatch(/CHECK FAILED: Persuasion/);
    expect(facing).not.toMatch(/CHECK SUCCEEDED|Persuasion succeeded/i);
    const beat = {
      refs: [],
      lines: [{ fn: 'speech' as const, text: '"Fine, I\'ll take that," Zora Underhill said.', spoken: 'Fine, I\'ll take that' }],
    };
    const verdict = classifyTokenLine(
      beat.lines[0]!,
      beat,
      packet.refEnum ?? [],
      [],
      facing.toLowerCase(),
      undefined,
      'Jax',
      'Persuade Zora Underhill',
    );
    expect(verdict.ok).toBe(false);
  });
});

describe('4 — placeholder witness names never reach chips or speakers', () => {
  it('a generic witness route binds to a named person here', () => {
    const quest: Quest = {
      id: 'lead-quest',
      name: 'The Lead',
      description: 'Find the lead.',
      status: 'active',
      revealed: true,
      type: 'main',
      objectives: [
        {
          id: 'lq-1',
          description: 'Learn who saw the theft.',
          completed: false,
          routes: [
            { id: 'lq-1-person', kind: 'person', label: 'Ask a witness who knows the lead about the lead', entityId: 'npc:a witness who knows the lead' },
            { id: 'lq-1-place', kind: 'object', label: 'Examine the clues here', entityId: 'object:clues', placeId: 'Whitvale forge' },
            { id: 'lq-1-contact', kind: 'contact', label: 'Call on a standing contact for the lead', entityId: 'contact:lq-1' },
          ],
        },
      ],
    };
    const state = rpg({ quests: [quest] });
    const chips = routeAffordanceChips(state).chips.map((c) => c.label).join(' | ');
    const leads = (openRouteView(state)?.leads ?? []).join(' | ');
    expect(chips).not.toMatch(/witness who knows the lead/i);
    expect(leads).not.toMatch(/witness who knows the lead/i);
    const packet = buildCompletedEventPacket(state, 'Look around');
    const names = [...(packet.witnesses ?? []), ...(packet.refEnum ?? []).map((r) => r.display)].join(' | ');
    expect(names).not.toMatch(/witness who knows the lead/i);
  });
});

describe('5 — debug strings stay off the page, and work asks are not a grab', () => {
  it('XP voice and tech-level rejects are not player log lines', () => {
    const state = lit();
    const chilled = { ...state, systemPersonality: 'chilled' } as GameState;
    const voice = xpGainVoiceAside(chilled, 12);
    expect(voice.line ?? '').not.toBe('XP. Nice.');
    const rejected = applyQuestAddProposals([], rpg(), [
      { title: 'Sky rail', summary: 'Ride the sky rail.', techLevel: 2 },
    ]);
    expect(playerFacingQuestNotes(rejected.notes).join(' ')).not.toMatch(/techLevel \d+ is above this world/);
    expect(playerFacingQuestNotes(['XP. Nice.', 'Voice: XP. Nice.']).join(' ')).toBe('');
  });

  it('an apprenticeship ask is talk, not take Rhea Fenwick', () => {
    const state = rpg();
    const steps = parsePlayerSteps('I take Rhea Fenwick on as an apprentice.', sheetContextFromState(state));
    expect(steps.steps.map((s) => s.action).join(' ')).not.toMatch(/\btake\b/);
    const resolved = resolveTypedFreeText(state, 'I take Rhea Fenwick on as an apprentice.');
    expect(resolved.receipts.join(' ')).not.toMatch(/done: take Rhea Fenwick/i);
  });

  it('a mute Talk turn still gets the addressed reply', async () => {
    const state = rpg();
    const packet = buildCompletedEventPacket(state, 'Talk to Rhea Fenwick');
    const turn = {
      prose: 'Jax asked Rhea Fenwick about the forge work. The room stayed quiet.',
      outcome: 'accepted',
      path: 'token',
      remaining: [],
    } as unknown as WriterTurnResult;
    const repaired = await repairMissingAnswer(turn, {
      packet,
      check: {
        state,
        playerInput: 'Talk to Rhea Fenwick',
        intent: parsePlayerIntent('Talk to Rhea Fenwick', state),
        engineFact: 'Rhea Fenwick is here.',
      } as never,
      repair: async () => '"The forge is open if you can keep the fire," Rhea Fenwick said.',
    });
    expect(repaired.prose).toMatch(/Rhea Fenwick said/);
    expect(repaired.prose).toMatch(/forge is open/);
  });
});

describe('6 — a lost fight is narrated, resources spend, and the road ends', () => {
  it('lifeline defeat stays on the sealed packet', () => {
    const state = lit({
      currentLocation: 'Spire Gate Plaza',
      lifelineFiredTurn: 75,
      lifelineFact: 'The System lifeline pulled you out. You woke later at Spire Gate Plaza, Weakened.',
      character: { ...lit().character, hp: 8, maxHp: 28, conditions: ['Weakened'] },
    });
    const packet = buildCompletedEventPacket(state, 'Attack the Floor Warden');
    const facing = formatWriterFacingEvent(packet);
    expect(facing).toMatch(/lifeline|lost the fight|defeat/i);
    expect(facing).toMatch(/Spire Gate Plaza/);
  });

  it('a LitRPG fight spends stamina', () => {
    const state = lit({
      activeEncounter: {
        name: 'Floor Warden',
        level: 2,
        hp: 18,
        maxHp: 18,
        strength: 12,
        constitution: 12,
        armorClass: 12,
        xpReward: 40,
        goldReward: 4,
      },
    });
    const before = state.character.sp ?? 0;
    const fight = resolveEngineFight(state, 'Attack the Floor Warden');
    expect(fight).toBeTruthy();
    expect(fight!.state.character.sp ?? before).toBeLessThan(before);
  });

  it('Walk on finishes a short road instead of parking the player there', () => {
    const started = commitTravel(
      lit({ currentLocation: 'Spire Gate Plaza', journey: null }),
      'Go to Floor 1 Antechamber',
    );
    expect(started.handled).toBe(true);
    let state = started.state;
    expect(started.arrived || !!state.journey).toBe(true);
    for (let i = 0; i < 6 && state.journey; i++) state = commitTravel(state, 'Walk on').state;
    expect(state.journey ?? null).toBeNull();
    expect(state.currentLocation).toMatch(/Floor 1 Antechamber/);
    const again = commitTravel(
      lit({ currentLocation: 'Spire Gate Plaza', journey: null }),
      'Go to Floor 1 Antechamber',
    );
    let loiter = again.state;
    for (let i = 0; i < 8 && loiter.journey; i++) loiter = commitTravel(loiter, 'Look around').state;
    // Pass 49: looking around passes time, but only a travel act takes the last leg.
    expect(loiter.journey?.to).toMatch(/Floor 1 Antechamber/);
    for (let i = 0; i < 6 && loiter.journey; i++) loiter = commitTravel(loiter, 'Walk on').state;
    expect(loiter.journey ?? null).toBeNull();
    expect(loiter.currentLocation).toMatch(/Floor 1 Antechamber/);
  });
});

describe('7 — consumed item, cleared weather, and full past-tense pages', () => {
  it('eating the Ration Brick is the item on the packet', () => {
    const state = lit({
      inventory: [{ id: 'draught', name: 'Minor Healing Draught', rarity: 'Common', quantity: 1, itemType: 'consumable' }],
    });
    const packet = buildCompletedEventPacket(state, 'Eat the Ration Brick', {
      priorState: lit(),
      typed: true,
    });
    const facing = formatWriterFacingEvent(packet);
    expect(facing).toMatch(/CONSUMED: Ration Brick/);
    const beat = {
      refs: [],
      lines: [{ fn: 'action' as const, text: 'Jax pulled the Minor Healing Draught out of the bag and drank it.' }],
    };
    const verdict = classifyTokenLine(beat.lines[0]!, beat, packet.refEnum ?? [], [], facing.toLowerCase(), undefined, 'Jax', 'Eat the Ration Brick');
    expect(verdict.ok).toBe(false);
  });

  it('cleared weather stays clear on the next harvest', () => {
    const prev = extractSceneFacts('The rain had stopped. The yard was overcast.', {
      crowd: 'none',
      noise: 'quiet',
      present: [],
      props: [],
      lastBeat: '',
      updatedTurn: 19,
      weather: 'rain',
      physicalLocked: true,
    }, 20);
    expect(prev.weather).not.toBe('rain');
    const next = mergeSceneFacts(prev, extractSceneFacts('Jax crossed the wet stones toward the gate.', prev, 21));
    expect(next.weather).not.toBe('rain');
  });

  it('present-tense narration outside quotes is rejected', () => {
    const beat = {
      refs: [],
      lines: [{ fn: 'react' as const, text: 'Jax is the one who came here, and the hall stays quiet.' }],
    };
    const verdict = classifyTokenLine(beat.lines[0]!, beat, [], [], '', undefined, 'Jax', 'Look around');
    expect(verdict.ok).toBe(false);
  });
});
