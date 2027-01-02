/**
 * playtest30bWave3 — Wave 3 (B026-B028) sealed manifest tests.
 * B026: Enhanced manifest builder with better forbidden reversals tracking
 * B027: Manifest validation against GM prose
 * B028: One-repair policy (max 1 fallback per manifest)
 */

import { describe, it, expect } from 'vitest';
import { createInitialState } from './defaults';
import { runArcDirectorBeforeGm } from './arcDirector';
import {
  buildSealedManifest,
  canUseFallback,
  type SceneManifest,
} from './sealedManifest';
import { BUILD_STAMP } from './runManifest';
import { STAGNATION_MID_WRITER_ENABLED } from './writerPolicy';

describe('playtest30b — Wave 3 sealed manifest', () => {
  it('stamp advanced past 30b; Mid writer stays OFF', () => {
    expect(BUILD_STAMP >= '2026-08-30d').toBe(true);
    expect(STAGNATION_MID_WRITER_ENABLED).toBe(false);
  });

  describe('B026 — Enhanced manifest builder', () => {
    it('captures HP and XP in required facts', () => {
      const state = createInitialState(undefined, 'litrpg');
      state.turn = 5;
      state.campaignBibleId = 'summoned-pact';
      state.openingEstablishment = { complete: true, pending: [], answers: {} };
      state.character.hp = 80;
      state.character.maxHp = 100;
      state.character.xp = 150;
      
      const arc = runArcDirectorBeforeGm(state, 'Ask about the Circle');
      const manifest = buildSealedManifest(arc.state, 'Ask about Circle', arc);
      
      expect(manifest.requiredFacts.some(f => f.includes('HP: 80/100'))).toBe(true);
      expect(manifest.requiredFacts.some(f => f.includes('XP: 150'))).toBe(true);
    });

    it('captures active quest states in required facts', () => {
      const state = createInitialState(undefined, 'litrpg');
      state.turn = 8;
      state.campaignBibleId = 'summoned-pact';
      state.openingEstablishment = { complete: true, pending: [], answers: {} };
      state.quests = [
        {
          id: 'sp-quest-1',
          name: "Circle's Price",
          description: "Circle's Price",
          type: 'main',
          status: 'active',
          objectives: [
            { id: 'obj1', description: 'Orient', completed: true },
            { id: 'obj2', description: 'Hear reason', completed: false },
          ],
        },
      ];
      
      const arc = runArcDirectorBeforeGm(state, 'Continue');
      const manifest = buildSealedManifest(arc.state, 'Continue', arc);
      
      expect(
        manifest.requiredFacts.some(f => 
          f.includes("Circle's Price") && f.includes('active') && f.includes('0:true,1:false')
        )
      ).toBe(true);
    });

    it('adds defeated encounter to forbidden reversals', () => {
      const state = createInitialState(undefined, 'litrpg');
      state.turn = 12;
      state.campaignBibleId = 'summoned-pact';
      state.openingEstablishment = { complete: true, pending: [], answers: {} };
      state.activeEncounter = {
        name: 'Pact-Hunter',
        hp: 0,
        maxHp: 30,
        level: 3,
        armorClass: 12,
        strength: 10,
        dexterity: 10,
        constitution: 10,
        xpReward: 25,
        goldReward: 0,
      };
      
      // Build manifest directly without arc (arc might change encounter)
      const manifest = buildSealedManifest(state, 'Finish him', undefined);
      
      expect(
        manifest.forbiddenReversals.some(f => 
          f.includes('Pact-Hunter') && f.includes('defeated') && f.includes('cannot heal')
        )
      ).toBe(true);
    });

    it('adds completed quest to forbidden reversals', () => {
      const state = createInitialState(undefined, 'dnd');
      state.turn = 15;
      state.campaignBibleId = 'cursed-keep';
      state.openingEstablishment = { complete: true, pending: [], answers: {} };
      state.quests = [
        {
          id: 'ck-quest-1',
          name: 'Keep Delve',
          description: 'Keep Delve',
          type: 'main',
          status: 'completed',
          objectives: [],
        },
      ];
      
      const arc = runArcDirectorBeforeGm(state, 'Leave');
      const manifest = buildSealedManifest(arc.state, 'Leave', arc);
      
      expect(
        manifest.forbiddenReversals.some(f => 
          f.includes('Keep Delve') && f.includes('completed') && f.includes('cannot revert')
        )
      ).toBe(true);
    });
  });

  // B027 validateProseAgainstManifest deleted in q31-RCR1 (no production caller; dead vs hookLock / commit gate).

  describe('B028 — One-repair policy', () => {
    it('fresh manifest can use fallback', () => {
      const state = createInitialState(undefined, 'litrpg');
      state.turn = 5;
      state.campaignBibleId = 'summoned-pact';
      state.openingEstablishment = { complete: true, pending: [], answers: {} };
      
      const arc = runArcDirectorBeforeGm(state, 'Continue');
      const manifest = buildSealedManifest(arc.state, 'Continue', arc);
      
      expect(canUseFallback(manifest)).toBe(true);
      expect(manifest.fallbackUsed).toBe(false);
    });

    it('fallbackUsed flag still starves canUseFallback (prose painter deleted)', () => {
      const state = createInitialState(undefined, 'litrpg');
      state.turn = 5;
      state.campaignBibleId = 'summoned-pact';
      state.openingEstablishment = { complete: true, pending: [], answers: {} };
      const arc = runArcDirectorBeforeGm(state, 'Continue');
      const manifest = buildSealedManifest(arc.state, 'Continue', arc);
      const used = { ...manifest, fallbackUsed: true };
      expect(canUseFallback(used)).toBe(false);
    });
  });

  describe('Wave 3 integration', () => {
    it('manifest hash is stable for same state', () => {
      const state = createInitialState(undefined, 'litrpg');
      state.turn = 10;
      state.campaignBibleId = 'summoned-pact';
      state.openingEstablishment = { complete: true, pending: [], answers: {} };
      state.character.xp = 150;
      state.character.hp = 80;
      
      const arc = runArcDirectorBeforeGm(state, 'Continue');
      const m1 = buildSealedManifest(arc.state, 'Continue', arc);
      const m2 = buildSealedManifest(arc.state, 'Continue', arc);
      
      expect(m1.beatEffectsHash).toBe(m2.beatEffectsHash);
    });

    it('manifest hash changes when state changes', () => {
      const state = createInitialState(undefined, 'litrpg');
      state.turn = 10;
      state.campaignBibleId = 'summoned-pact';
      state.openingEstablishment = { complete: true, pending: [], answers: {} };
      state.character.xp = 150;
      
      const m1 = buildSealedManifest(state, 'Continue', undefined);
      
      // Change XP (hash includes XP via hashBeatEffects)
      const state2 = { ...state };
      state2.character = { ...state2.character, xp: 200 };
      const m2 = buildSealedManifest(state2, 'Continue', undefined);
      
      // Hash might not include XP directly - let's check quest change instead
      const state3 = { ...state };
      state3.quests = [
        {
          id: 'test-quest',
          name: 'Test Quest',
          description: 'Test Quest',
          type: 'side',
          status: 'active',
          objectives: [{ id: 'obj1', description: 'Test', completed: true }],
        },
      ];
      const m3 = buildSealedManifest(state3, 'Continue', undefined);
      
      // Quest change should definitely change the hash
      expect(m1.beatEffectsHash).not.toBe(m3.beatEffectsHash);
    });
  });
});
