import { describe, expect, it } from 'vitest';
import { QUEST_LIBRARY } from '../data/quests/questLibrary';
import { CHAIN_CHANCE_CLAMP, applyQuestChainTurn, chainBonusFor, finalChainBonus } from './questChain';
import type { GameState, NpcMemory, Quest } from './types';

describe('brief 104 — quest chains', () => {
  it('pins the chainBonus table (D-103): +0/+10/+20/+30% capped, extra roll from 3, rarity +1 (max Rare) and +1 standing from 4', () => {
    expect(chainBonusFor(1)).toMatchObject({ xpPct: 0, goldPct: 0, extraLoot: false, rarityStep: 0, standingSteps: 0 });
    expect(chainBonusFor(2)).toMatchObject({ xpPct: 0.1, goldPct: 0.1, extraLoot: false, rarityStep: 0 });
    expect(chainBonusFor(3)).toMatchObject({ xpPct: 0.2, goldPct: 0.2, extraLoot: true, rarityStep: 0, standingSteps: 0 });
    for (const n of [4, 5, 9]) {
      expect(chainBonusFor(n)).toMatchObject({ xpPct: 0.3, goldPct: 0.3, extraLoot: true, rarityStep: 1, maxRarity: 'Rare', standingSteps: 1 });
    }
  });

  it('a four-quest chain pays its +30% on the final completion only, about +7.5% over four standalone quests', () => {
    const paid = 100;
    expect((4 * paid + chainBonusFor(4).xpPct * paid) / (4 * paid)).toBeCloseTo(1.075, 5);
  });

  it('only the final quest of a chain that ended in success pays, at the chain\'s length', () => {
    const q = (id: string, step: number, status: Quest['status'], next?: 'chained' | 'ended'): Quest =>
      ({ id, name: id, status, blueprintId: 'INV-01', chain: { id: 'c1', step, ...(next ? { next } : {}) } }) as Quest;
    const quests = [q('a', 1, 'completed', 'chained'), q('b', 2, 'failed', 'chained'), q('c', 3, 'completed', 'ended')];
    expect(finalChainBonus(quests, quests[2]!)).toMatchObject({ length: 2, xpPct: 0.1 });
    expect(finalChainBonus(quests, quests[0]!)).toBeNull();
    expect(finalChainBonus([quests[0]!, { ...quests[2]!, status: 'failed' }], { ...quests[2]!, status: 'failed' })).toBeNull();
  });

  it('over 2000 seeded resolutions, with follow-ons that bind where the giver is, the chain rate matches the blueprint chainChance', () => {
    const bp = QUEST_LIBRARY.blueprints.find((b) => b.modes.includes('litrpg') && b.chain.onSuccessUnlocks.length > 0)!;
    const giver = { npcId: 'npc-gale', npcName: 'Gale', disposition: 'neutral', facts: [], lastSeenTurn: 0, location: 'Gale Hollow' } as unknown as NpcMemory;
    const places = [
      { id: 'place_gale-hollow', name: 'Gale Hollow', exits: ['Gale Ridge'] },
      { id: 'place_gale-ridge', name: 'Gale Ridge', exits: ['Gale Hollow'] },
    ];
    const active = { id: 'q1', name: 'A job', type: 'side', status: 'active', giver: 'Gale', blueprintId: bp.id, objectives: [] } as unknown as Quest;
    let chained = 0;
    for (let i = 0; i < 2000; i++) {
      const state = {
        engineMode: 'litrpg',
        seed: `rate-${i}`,
        turn: 9,
        currentLocation: 'Gale Hollow',
        places,
        quests: [{ ...active, status: 'completed' }],
        npcMemories: [giver],
      } as unknown as GameState;
      const next = applyQuestChainTurn(state, [active]);
      if (next.quests![0]!.chain?.next === 'chained') chained++;
    }
    const want = Math.max(CHAIN_CHANCE_CLAMP[0], Math.min(CHAIN_CHANCE_CLAMP[1], bp.chainChance));
    expect(Math.abs(chained / 2000 - want)).toBeLessThan(0.035);
  });
});
