/**
 * Brief 79 fault G — s79: the open card offer had no `opening:accept` chip on the committed pad, so a click never
 * reached `applyOpeningOfferChoice`. The 4/4/3 owner (`finalSceneOptionChips`, via `commitOfferedTurn`) must carry
 * the offer's accept / refuse as typed chips from their builder.
 */
import { describe, expect, it } from 'vitest';
import { buildNewGameState, stampOpening } from './fateAutoplay';
import { openOpeningOffer } from './openingEstablishment';
import { applyOpeningOfferChoice } from './openingOffer';
import { commitOfferedTurn } from './playTranscript';

describe('brief 79 fault G — opening offer chips carry action ids', () => {
  it('must-fail-first: seed 79 commits accept / refuse chips and the accept click takes the offer', () => {
    const s = stampOpening(buildNewGameState({ bibleId: 'summoned-pact', characterName: 'Jax', seed: 79, personality: 'cold-system' }).state);
    const offer = openOpeningOffer(s)!;
    expect(offer).toBeTruthy();
    const committed = commitOfferedTurn({ ...s, offeredPad: null });
    const chips = (committed.offeredPad?.chips ?? []).map((c) => [c.label, c.actionId]);
    expect(chips).toContainEqual([offer.accept, 'opening:accept']);
    expect(chips).toContainEqual([offer.refuse, 'opening:refuse']);
    expect(applyOpeningOfferChoice(committed, 'opening:accept').state.openingEstablishment?.offerTaken).toBe('accepted');
  });
});
