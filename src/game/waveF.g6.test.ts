/**
 * Wave F g6 — LitRPG titles earned from mechanical milestones, equipping, and save compatibility.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { settleDeeds, settleTitleChoice, titleChips } from './rules/achievements';
import { activeTitleOf, earnedTitles, titleCheckMod, TITLES } from './rules/titles';
import { applySaveRepair } from './saveMigration';
import type { GameState } from './types';

function lit(keys: string[] = []): GameState {
  const base = createInitialState('Wave F titles', 'litrpg', undefined, 'wave-f-g6');
  return { ...base, engineMode: 'litrpg', sandboxAwardKeys: keys, systemHousing: undefined };
}

describe('Wave F g6 LitRPG titles', () => {
  it('earns Sworn and Risen from companion and level milestones, never from writer text', () => {
    expect(TITLES.some((t) => t.id === 'sworn')).toBe(true);
    const none = settleDeeds(lit(), { awardKeys: [] });
    expect(none.awardKeys.includes('title:sworn')).toBe(false);
    const sworn = settleDeeds(lit(), { awardKeys: [], companionJoined: true });
    expect(sworn.awardKeys).toContain('achv:first-companion');
    expect(sworn.awardKeys).toContain('title:sworn');
    const risen = settleDeeds(lit(), { awardKeys: [], level: 5 });
    expect(risen.awardKeys).toContain('title:risen');
    const invented = settleTitleChoice(lit(['title:blooded']), 'Wear title: Dragonfriend');
    expect(invented.settled).toBe(false);
  });

  it('equips an earned title and applies its check perk, never on attacks', () => {
    const state = lit(['title:blooded', 'title:sworn']);
    expect(earnedTitles(state).map((t) => t.name)).toEqual(['Blooded', 'Sworn']);
    const worn = settleTitleChoice(state, 'Wear title: Sworn');
    expect(worn.state.character.activeTitle).toBe('Sworn');
    expect(activeTitleOf(worn.state)?.name).toBe('Sworn');
    const perk = titleCheckMod(worn.state, 'insight', 0);
    expect(perk?.value).toBe(1);
    expect(titleCheckMod(worn.state, 'insight', 0, 'attack')).toBeNull();
    expect(titleChips(worn.state).some((c) => c.label === 'Wear title: Blooded')).toBe(true);
    const byId = settleTitleChoice(worn.state, 'title:blooded');
    expect(byId.state.character.activeTitle).toBe('Blooded');
  });

  it('does not grant LitRPG titles in Story RPG or tabletop', () => {
    const rpg = { ...lit(), engineMode: 'rpg' as const };
    const deeds = settleDeeds(rpg, { awardKeys: ['achv:first-kill'], companionJoined: true, level: 5 });
    expect(deeds.awardKeys.includes('title:blooded')).toBe(false);
    expect(earnedTitles(rpg)).toEqual([]);
  });

  it('loads an older save that already wore a free-text title', () => {
    const base = createInitialState('Old title', 'litrpg');
    const old: GameState = {
      ...base,
      saveRepairRevision: 3,
      character: { ...base.character, activeTitle: 'Hearth Guard' },
    };
    const repaired = applySaveRepair(old);
    expect(repaired.state.character.activeTitle).toBe('Hearth Guard');
    expect(activeTitleOf(repaired.state)?.name).toBe('Hearth Guard');
  });
});
