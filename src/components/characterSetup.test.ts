import { describe, expect, it } from 'vitest';
import {
  applyUsualSelfToCharacter,
  normalizePlayerProfile,
  strictnessFromDifficulty,
} from '@/game/playerProfile';
import {
  labelWizardSteps,
  newGameProgressSteps,
  quickStartCharacterAnswers,
} from '@/components/SetupScreen';

describe('character setup before turn 1', () => {
  it('numbers step labels from the real list so they never skip', () => {
    const tester = newGameProgressSteps({ skipPresentation: true });
    expect(tester).toEqual(['system', 'character']);
    expect(labelWizardSteps(tester)).toEqual(['1 · Game System', '2 · Character / Origin']);
    expect(labelWizardSteps(tester).join(' ')).not.toMatch(/1 ·.*3 ·/);

    const full = newGameProgressSteps({ skipPresentation: false });
    expect(full).toEqual(['system', 'presentation', 'character']);
    expect(labelWizardSteps(full)).toEqual([
      '1 · Game System',
      '2 · Presentation',
      '3 · Character / Origin',
    ]);
  });

  it('Quick Start always includes Character / Origin', () => {
    expect(newGameProgressSteps({ skipPresentation: false })).toContain('character');
    expect(newGameProgressSteps({ skipPresentation: true })).toContain('character');
  });

  it('premade difficulty badge maps onto GM strictness', () => {
    expect(strictnessFromDifficulty('Easy')).toBe('forgiving');
    expect(strictnessFromDifficulty('Standard')).toBe('standard');
    expect(strictnessFromDifficulty('Hardcore')).toBe('hardcore');
    expect(strictnessFromDifficulty(undefined)).toBe('standard');
  });

  it('usual self keeps the saved setup when applied once', () => {
    const profile = normalizePlayerProfile({
      preferredName: 'Jax',
      preferredGender: 'man',
      classTitle: 'Hunter',
      appearance: 'travel coat',
      folk: 'Human',
    });
    const applied = applyUsualSelfToCharacter(
      { name: 'Adventurer', classTitle: 'Hero', appearance: '', bio: '', gender: '' },
      profile,
    );
    expect(applied.name).toBe('Jax');
    expect(applied.gender).toBe('man');
    expect(applied.classTitle).toBe('Hunter');
    expect(applied.appearance).toBe('travel coat');
    expect(applied.bio).toMatch(/Folk: Human/);
  });

  it('Quick start fills structured answers from the seed, not a second flow', () => {
    const a = quickStartCharacterAnswers({
      seed: 'setup-seed-1',
      campaignArchetype: 'isekai',
      campaignBibleId: 'summoned-pact',
    });
    const b = quickStartCharacterAnswers({
      seed: 'setup-seed-1',
      campaignArchetype: 'isekai',
      campaignBibleId: 'summoned-pact',
    });
    expect(a.name.trim().length).toBeGreaterThan(0);
    expect(a.classTitle.trim().length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });
});
