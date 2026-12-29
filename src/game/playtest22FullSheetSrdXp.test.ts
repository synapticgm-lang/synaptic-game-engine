/**
 * Brief 22 — pasted sheet keeps every pick; level/spell tables 1–20 and XP match SRD 5.2.1.
 */
import { describe, expect, it } from 'vitest';
import SRD from '../data/srd/srd521.json';
import { buildNewGameState } from './fateAutoplay';
import { applyCharacterXpGain } from './characterXp';
import { createInitialState } from './defaults';
import { classFeaturesAt, resolveSheet } from './tabletop/characterBuild';
import { beginTabletopCreation, stepTabletopCreation } from './tabletop/creationFlow';
import { importSheetText, validateSheet } from './tabletop/sheetLibrary';
import { casterProgression, SPELLS } from './rules/spells';
import { featureMax } from './rules/classFeatures';
import { DND_LEVEL_THRESHOLDS, dndXpToNext, milestoneXp } from './xpRules';
import { levelBar } from './rules/xpPace';

const SRD_SPELLS = SRD.spells as Record<string, { level: number; classes: string[]; concentration: boolean }>;

describe('brief 22: pasted sheet keeps every pick', () => {
  it('a pasted level-3 rogue keeps Expertise picks and every listed skill', () => {
    const raw = {
      name: 'Nix',
      class: 'Rogue',
      species: 'Halfling',
      background: 'Criminal',
      method: 'standard-array',
      level: 3,
      scores: { STR: 8, DEX: 15, CON: 14, INT: 12, WIS: 10, CHA: 13 },
      kit: 'A',
      skillProfs: ['Stealth', 'Sleight of Hand', 'Perception', 'Investigation', 'Acrobatics', 'Deception'],
      expertise: ['Stealth', 'Investigation'],
    };
    const check = validateSheet(raw);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.sheet.picks.level).toBe(3);
    expect(check.sheet.picks.skillProfs).toEqual(raw.skillProfs);
    expect(check.sheet.picks.expertise).toEqual(['Stealth', 'Investigation']);

    const sheet = resolveSheet({ ...check.sheet.picks, source: 'library' } as Parameters<typeof resolveSheet>[0]);
    expect(sheet.expertise).toEqual(['Stealth', 'Investigation']);
    expect(sheet.skillProfs).toEqual(expect.arrayContaining(raw.skillProfs));
    expect(classFeaturesAt(sheet.classId, 3).join(' ')).toMatch(/Expertise/);

    const opened = beginTabletopCreation(
      buildNewGameState({ bibleId: 'cursed-keep', characterName: 'Nix', seed: 22, personality: 'chilled-gm' }).state,
    );
    const confirmed = stepTabletopCreation(opened, JSON.stringify(raw));
    expect(confirmed.character.level).toBe(3);
    expect(confirmed.character.srd?.expertise).toEqual(['Stealth', 'Investigation']);
    expect(confirmed.character.srd?.skillProfs).toEqual(expect.arrayContaining(raw.skillProfs));
  });

  it('plain-text paste still imports; importSheetText accepts JSON with expertise', () => {
    const check = importSheetText(JSON.stringify({
      class: 'Rogue',
      species: 'Human',
      background: 'Criminal',
      STR: 10, DEX: 15, CON: 14, INT: 12, WIS: 8, CHA: 13,
      level: 3,
      expertise: ['Stealth', 'Sleight of Hand'],
      skillProfs: ['Stealth', 'Sleight of Hand', 'Perception', 'Athletics', 'Insight', 'Investigation', 'Acrobatics'],
    }));
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.sheet.picks.expertise).toEqual(['Stealth', 'Sleight of Hand']);
  });
});

describe('brief 22: level tables 1–20 and spell lists match SRD data', () => {
  it('DND_LEVEL_THRESHOLDS is the SRD 5.2.1 Character Advancement table', () => {
    expect([...DND_LEVEL_THRESHOLDS]).toEqual([
      0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000,
      85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000,
    ]);
    expect(dndXpToNext(1)).toBe(300);
    expect(dndXpToNext(19)).toBe(50000);
    expect(dndXpToNext(20)).toBe(1_000_000);
  });

  it('defaults.ts reads dndXpToNext / levelBar — no hard-coded 300/150', () => {
    const dnd = createInitialState('Test', 'dnd');
    const lit = createInitialState('Test', 'litrpg');
    expect(dnd.character.xpToNext).toBe(dndXpToNext(1));
    expect(lit.character.xpToNext).toBe(levelBar('litrpg', 1));
  });

  it('every SRD spell is in SPELLS with matching level, classes and Concentration', () => {
    for (const [name, srd] of Object.entries(SRD_SPELLS)) {
      const spell = SPELLS[name];
      expect(spell, name).toBeDefined();
      expect(spell!.level).toBe(srd.level);
      expect([...spell!.classes].sort()).toEqual([...srd.classes].sort());
      expect(!!spell!.concentration).toBe(!!srd.concentration);
    }
    expect(Object.keys(SPELLS).length).toBe(Object.keys(SRD_SPELLS).length);
  });

  it('full-caster and pact slot tables exist for levels 1–20', () => {
    for (let l = 1; l <= 20; l++) {
      expect(casterProgression('wizard', l)?.slots.length).toBeGreaterThan(0);
      expect(casterProgression('cleric', l)?.slots).toEqual(casterProgression('wizard', l)?.slots);
      expect(casterProgression('warlock', l)?.slots.length).toBeGreaterThan(0);
      expect(casterProgression('paladin', l)?.slots.length).toBeGreaterThan(0);
    }
    expect(casterProgression('wizard', 5)!.slots).toEqual([4, 3, 2]);
    expect(casterProgression('wizard', 9)!.slots).toEqual([4, 3, 3, 3, 1]);
    expect(casterProgression('wizard', 17)!.slots).toEqual([4, 3, 3, 3, 2, 1, 1, 1, 1]);
    expect(casterProgression('wizard', 20)!.slots).toEqual([4, 3, 3, 3, 3, 2, 2, 1, 1]);
    expect(casterProgression('warlock', 5)!.slots).toEqual([0, 0, 2]);
    expect(casterProgression('warlock', 17)!.slots).toEqual([0, 0, 0, 0, 4]);
  });

  it('rogue features include Expertise and grow through level 5; ASI at SRD levels', () => {
    expect(classFeaturesAt('rogue', 1).join(' ')).toMatch(/Expertise/);
    expect(classFeaturesAt('rogue', 5).join(' ')).toMatch(/Cunning Strike|Sneak Attack 3d6/);
    expect(classFeaturesAt('fighter', 4).join(' ')).toMatch(/Ability Score Improvement/);
    expect(classFeaturesAt('fighter', 8).join(' ')).toMatch(/Ability Score Improvement/);
    expect(classFeaturesAt('fighter', 19).join(' ')).toMatch(/Ability Score Improvement|Epic Boon/);
    expect(featureMax('barbarian', 20, 'rage')).toBeGreaterThan(featureMax('barbarian', 5, 'rage'));
  });

  it('bard Countercharm is level 7 only; no invented subclass-feature placeholders', () => {
    expect(classFeaturesAt('bard', 5).join(' ')).toMatch(/Font of Inspiration/);
    expect(classFeaturesAt('bard', 5).join(' ')).not.toMatch(/Bardic Damage|Countercharm/);
    expect(classFeaturesAt('bard', 6).join(' ')).toMatch(/Magical Discoveries/);
    expect(classFeaturesAt('bard', 6).join(' ')).not.toMatch(/Countercharm/);
    expect(classFeaturesAt('bard', 7).join(' ')).toMatch(/Countercharm/);
    expect(classFeaturesAt('wizard', 7).join(' ')).not.toMatch(/Evoker feature/);
    expect(classFeaturesAt('cleric', 9).join(' ')).not.toMatch(/Life Domain feature/);
  });
});

describe('brief 22: tabletop XP follows SRD only', () => {
  it('quest-step milestones pay 0 XP in tabletop; CR fights still pay', () => {
    expect(milestoneXp('dnd', 'questStep', { level: 3, playerLevel: 3 }).amount).toBe(0);
    expect(milestoneXp('dnd', 'questComplete', { level: 3, playerLevel: 3 }).amount).toBe(0);
    expect(milestoneXp('dnd', 'encounter', { cr: '1' }).amount).toBe(200);
  });

  it('SRD thresholds level a sheet character; surplus carries without a quest-step house bar', () => {
    const base = buildNewGameState({ bibleId: 'cursed-keep', characterName: 'Nix', seed: 22, personality: 'chilled-gm' }).state;
    const withSheet = stepTabletopCreation(
      beginTabletopCreation(base),
      JSON.stringify({
        name: 'Nix',
        class: 'Rogue',
        species: 'Halfling',
        background: 'Criminal',
        method: 'standard-array',
        level: 3,
        scores: { STR: 8, DEX: 15, CON: 14, INT: 12, WIS: 10, CHA: 13 },
        kit: 'A',
        skillProfs: ['Stealth', 'Sleight of Hand', 'Perception', 'Investigation', 'Acrobatics', 'Deception'],
        expertise: ['Stealth', 'Investigation'],
      }),
    );
    expect(withSheet.character.level).toBe(3);
    expect(withSheet.character.xp).toBe(900);
    expect(withSheet.character.xpToNext).toBe(2700);
    const up = applyCharacterXpGain(withSheet.character, dndXpToNext(3) + dndXpToNext(4), 'dnd');
    expect(up.character.level).toBe(5);
    expect(up.levelsGained).toBe(2);
    expect(up.character.xp).toBe(6500);
    expect(up.character.xpToNext).toBe(14000);
  });
});
