/**
 * Brief 53 — Ask chips use agenda.topic only (never motive lines or want-sentence targets).
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { agendaFromRole, ensureNpcAgenda, seedBibleNpcRoster } from './npcMemory';
import { npcChipWant } from './openThreadUtils';
import { collectSceneAffordances } from './sceneAffordances';
import type { GameState, NpcMemory } from './types';
import { getCampaignBibleById } from '@/data/campaigns';

function memory(partial: Partial<NpcMemory> & Pick<NpcMemory, 'npcName'>): NpcMemory {
  return {
    npcId: partial.npcId ?? `npc:${partial.npcName}`,
    disposition: 'neutral',
    facts: [],
    lastSeenTurn: 1,
    ...partial,
  } as NpcMemory;
}

describe('brief 53 Ask chips use agenda topic', () => {
  it('npcChipWant reads only goal.topic — never motive lines or want-sentence targets', () => {
    const withTopic = memory({
      npcName: 'Father Aldous',
      goal: {
        motivation: 'Protection',
        target: 'the town',
        topic: 'the town',
      },
      motiveLines: ['I only want this town to sleep easy again, myself included'],
      need: 'a buyer who pays',
    });
    expect(npcChipWant(withTopic)).toBe('the town');

    const motiveOnly = memory({
      npcName: 'Greta the Hunter',
      goal: { motivation: 'Knowledge', target: 'to know what is getting at the livestock' },
      motiveLines: ['I need to know what is getting at the livestock'],
      need: 'the job they need done',
    });
    expect(npcChipWant(motiveOnly)).toBe('');
  });

  it('role templates seed a short topic; never job-they-need / secret-worth-selling chip text', () => {
    const patron = agendaFromRole({ role: 'quest-patron', disposition: 'friendly' });
    expect(patron.goal.topic).toBeTruthy();
    expect(patron.goal.topic).not.toMatch(/the job they need done/i);
    expect(npcChipWant({ npcName: 'Edda', goal: patron.goal } as NpcMemory)).toBe(patron.goal.topic);

    const informant = agendaFromRole({ role: 'informant', disposition: 'neutral' });
    expect(informant.goal.topic).toBeTruthy();
    expect(informant.goal.topic).not.toMatch(/a secret worth selling/i);
    expect(informant.goal.target).not.toMatch(/a secret worth selling/i);
    expect(npcChipWant({ npcName: 'Hobb', goal: informant.goal } as NpcMemory)).toBe(
      informant.goal.topic,
    );
  });

  it('ensureNpcAgenda backfills topic from the role template, not an old want-sentence target', () => {
    const stale = memory({
      npcName: 'Edda Cinder',
      roleHint: 'quest-patron',
      goal: { motivation: 'Protection', target: 'the job they need done' },
      need: 'someone to take the job',
      offer: 'a paid job',
      attitude: 'indifferent',
      traits: ['urgent', 'direct'],
      speechRegister: 'plain-orders',
    });
    // Roster fill used to pass goal.target as bindTarget, which copied the want sentence into topic.
    const filled = ensureNpcAgenda(stale, {
      role: 'quest-patron',
      disposition: 'friendly',
      bindTarget: stale.goal!.target,
    });
    expect(filled.goal?.topic).toBe('their job');
    expect(filled.goal?.topic).not.toMatch(/the job they need done/i);
    expect(npcChipWant(filled)).toBe('their job');
  });

  it('seedBibleNpcRoster does not promote prior want-sentence targets into topic', () => {
    const bible = getCampaignBibleById('cursed-keep');
    let state = createInitialState(undefined, 'dnd') as GameState;
    state = {
      ...state,
      engineMode: 'dnd',
      campaignBibleId: 'cursed-keep',
      npcMemories: [
        memory({
          npcName: 'Father Aldous',
          roleHint: 'informant',
          goal: { motivation: 'Knowledge', target: 'a secret worth selling' },
          need: 'a buyer who pays',
          offer: 'a tip for coin or favour',
          attitude: 'indifferent',
          traits: ['wary', 'curious'],
          speechRegister: 'low-voice',
          motiveLines: ['I only want this town to sleep easy again, myself included'],
        }),
      ],
    };
    state = seedBibleNpcRoster(state, bible);
    const aldous = state.npcMemories!.find((m) => /Aldous/i.test(m.npcName))!;
    expect(aldous.goal?.topic).toBeTruthy();
    expect(aldous.goal?.topic).not.toMatch(/secret worth selling|sleep easy|I only want/i);
    expect(npcChipWant(aldous)).not.toMatch(/secret worth selling|sleep easy|I only want/i);
  });

  it('Ask affordance is Ask {name} about {topic} from the agenda field', () => {
    const mira = memory({
      npcName: 'Mira the Apothecary',
      npcId: 'npc:Mira the Apothecary',
      present: true,
      location: 'Greyhollow Inn',
      met: true,
      roleHint: 'artisan',
      goal: {
        motivation: 'Equipment',
        target: 'their craft',
        topic: 'remedies',
      },
      need: 'materials',
      motiveLines: ['I keep the town in remedies'],
    });
    let state = createInitialState(undefined, 'dnd') as GameState;
    state = {
      ...state,
      engineMode: 'dnd',
      turn: 8,
      currentLocation: 'Greyhollow Inn',
      openingEstablishment: { pending: [], answers: { name: 'Jax' }, complete: true },
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Mira the Apothecary'],
        props: [],
        lastBeat: '',
        updatedTurn: 8,
      },
      npcMemories: [mira],
    };
    const labels = collectSceneAffordances(state).map((a) => a.label);
    expect(labels.some((l) => l === 'Ask Mira the Apothecary about remedies')).toBe(true);
    expect(labels.join('\n')).not.toMatch(/I keep the town|the job they need done|secret worth selling/i);
  });
});
