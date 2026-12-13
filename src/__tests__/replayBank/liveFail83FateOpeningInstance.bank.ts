/**
 * Brief 83 S6 — Fate New Game mints the opening instance the way live New Game does.
 * LitRPG summoned-pact 56000: live attaches the instance and opens at "Selkham Foundation";
 * Fate kept the hook placeholder ("the stone outline of a building that is gone") with no instance.
 */
import { describe, expect, it } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';

describe('83 S6 — Fate New Game attaches the opening instance', () => {
  it('summoned-pact 56000: HERE is the minted place, not the hook placeholder', () => {
    const { state: raw } = buildNewGameState({
      bibleId: 'summoned-pact',
      characterName: 'Jax',
      seed: 56000,
      personality: 'chilled-gm',
      engineMode: 'litrpg',
    });
    const placeholder = resolveOpeningHookPick(getCampaignBibleById('summoned-pact')!, '56000')?.location;
    expect(placeholder).toBeTruthy();
    const opened = stampOpening(raw);
    expect(opened.currentLocation).not.toBe(placeholder);
    expect(opened.currentLocation).toBe('Selkham Foundation');
  });
});
