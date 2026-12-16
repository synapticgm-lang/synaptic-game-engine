import { describe, expect, it } from 'vitest';
import { QUEST_LIBRARY } from '../data/quests/questLibrary';
import { QUEST_OFFER_CLASS_ROWS } from '../data/quests/questOfferClasses';
import { ambientOfferBase, npcOfferClass, npcPoolRole, TALK_CUE_CHANCE } from './questOffers';
import type { NpcMemory } from './types';

const person = (over: Partial<NpcMemory>): NpcMemory => ({
  npcId: 'town-test',
  npcName: 'Test Person',
  disposition: 'neutral',
  facts: [],
  lastSeenTurn: 0,
  ...over,
});

describe('brief 103 — offer classes and numbers (D-103, D-104, D-106)', () => {
  it('every role pool except system has exactly one offer class', () => {
    const listed = QUEST_OFFER_CLASS_ROWS.map(([role]) => role);
    expect(new Set(listed).size).toBe(listed.length);
    const pools = Object.keys(QUEST_LIBRARY.npcRolePools).filter((k) => k !== 'system');
    expect([...listed].sort()).toEqual([...pools].sort());
  });

  it('the ambient chances are the data file\'s; the talk cue is 20%', () => {
    expect([ambientOfferBase('giver'), ambientOfferBase('colour'), ambientOfferBase('none')]).toEqual([0.35, 0.1, 0]);
    expect(TALK_CUE_CHANCE).toBe(0.2);
  });

  it('the role hint wins, then the sheet job; an unknown role or the System panel offers nothing', () => {
    expect(npcOfferClass(person({ roleHint: 'Mayor' }))).toBe('giver');
    expect(npcOfferClass(person({ roleHint: 'wandering oddity', sheet: { job: 'innkeeper' } as NpcMemory['sheet'] }))).toBe('colour');
    expect(npcOfferClass(person({ roleHint: 'child' }))).toBe('none');
    expect(npcPoolRole(person({ roleHint: 'system' }))).toBeNull();
    expect(npcOfferClass(person({ roleHint: 'informant' }))).toBe('none');
  });
});
