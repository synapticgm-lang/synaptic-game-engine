/**
 * Brief 79 fault F — LitRPG 56034 T16 `Choose Druid` gave `missing-action-id`: the System class offer owns the
 * bar but its chips were labels with no source. The 4/4/3 owner (`finalSceneOptionChips`, via `commitOfferedTurn`)
 * must commit the offer as typed chips, and a clicked offer label must resolve to a known verb.
 */
import { describe, expect, it } from 'vitest';
import { buildNewGameState } from './fateAutoplay';
import { commitOfferedTurn } from './playTranscript';
import { resolveActionIdFromState, verbFromActionId } from './completedEventPacket';
import { CLASS_QUICK_START_CHIP, classChip, isClassOfferOpen, settleClassChoice } from './rules/characterClass';

describe('brief 79 fault F — class offer chips carry action ids', () => {
  it('must-fail-first: LitRPG 56034 class offer commits typed chips that resolve to a verb', () => {
    const { state: fresh } = buildNewGameState({
      bibleId: 'summoned-pact',
      characterName: 'Jax',
      seed: 56034,
      personality: 'cold-system',
      engineMode: 'litrpg',
    });
    const ended = { ...fresh, tutorialProgress: { ...(fresh.tutorialProgress ?? {}), fullStatusUnlocked: true } } as typeof fresh;
    const offered = settleClassChoice(ended, 'Look around').state;
    expect(isClassOfferOpen(offered)).toBe(true);
    const committed = commitOfferedTurn({ ...offered, offeredPad: null });
    const choices = offered.classOffer!.choices;
    expect(committed.offeredPad?.chips?.map((c) => [c.label, c.actionId])).toEqual([
      ...choices.map((id) => [classChip(id), `class:${id}`]),
      [CLASS_QUICK_START_CHIP, 'class:quick-start'],
    ]);
    for (const label of [classChip(choices[0]!), CLASS_QUICK_START_CHIP]) {
      const id = resolveActionIdFromState(committed, label);
      expect(verbFromActionId(id)).toBe('chose');
    }
  });
});
