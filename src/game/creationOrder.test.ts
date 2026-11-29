/**
 * Brief 21 — tabletop sheet is final before the page-1 opening request (HISTORY.md H15).
 * Sanity only; person-read live check is acceptance.
 */
import { describe, expect, it } from 'vitest';
import { attachOpeningInstance, type OpeningHookSnapshot } from './openingInstance';
import { buildOpeningRequest, formatOpeningRequest } from './openingRequest';
import { isUnwrittenLiveOpening } from './openingWriterNotes';
import { createInitialState } from './defaults';
import { finalSceneOptions } from './finalOptions';
import {
  beginTabletopCreation,
  creationChips,
  stepTabletopCreation,
  tabletopCreationPending,
  tabletopSheetIsFinal,
} from './tabletop/creationFlow';
import type { GameState } from './types';

const hook: OpeningHookSnapshot = {
  place: { id: 'ck-inn', kind: 'inn' },
  cast: [{ id: 'ck-cast-edd', role: 'innkeep', pronouns: 'she/her', durability: 'durable' }],
  offer: { items: [{ id: 'ck-key', label: 'room key', carryable: true }] },
  rite: { steps: [{ id: 'ck-rite-name', label: 'Give a name' }] },
  beatOrder: ['wake', 'offer'],
  location: 'the Greyhollow inn',
  whoHere: 'an innkeep',
  openingOffer: 'a room key',
  page1: 'Rain ticks the shutters. You stand in the common room.',
};

function dndUnwritten(name = 'Jax'): GameState {
  const base = createInitialState('Cursed Keep', 'dnd');
  const attached = attachOpeningInstance(
    {
      ...base,
      seed: 'creation-order-1',
      campaignBibleId: 'cursed-keep',
      engineMode: 'dnd',
      character: { ...base.character, name },
      pendingGeneratedOpening: true,
    },
    hook,
    hook.page1,
  );
  return {
    ...attached,
    openingEstablishment: {
      ...attached.openingEstablishment!,
      sceneWritten: false,
      complete: true,
      pending: [],
      pickedHookId: hook.place!.id,
      castNpcIds: hook.cast!.map((c) => c.id),
    },
  };
}

function finishWizard(state: GameState): GameState {
  let s = beginTabletopCreation(state);
  for (const pick of ['Build my own', 'Wizard', 'Human', 'Sage', 'Standard array', 'Keep these scores']) {
    s = stepTabletopCreation(s, pick);
  }
  // Kit A for wizard includes dagger / quarterstaff / spellbook — not a greatsword.
  s = stepTabletopCreation(s, creationChips(s)[0]!);
  expect(s.tabletopCreation?.stage).toBe('confirm');
  expect(s.character.srd?.classId).toBe('wizard');
  expect(tabletopSheetIsFinal(s)).toBe(false);
  expect(buildOpeningRequest(s)).toBeNull();
  return stepTabletopCreation(s, 'Begin play');
}

describe('creation order (brief 21)', () => {
  it('opening request is null until the tabletop sheet is final', () => {
    const raw = dndUnwritten();
    expect(isUnwrittenLiveOpening(raw)).toBe(false);
    expect(buildOpeningRequest(raw)).toBeNull();
    expect(tabletopSheetIsFinal(raw)).toBe(false);

    const creating = beginTabletopCreation(raw);
    expect(tabletopCreationPending(creating)).toBe(true);
    expect(buildOpeningRequest(creating)).toBeNull();
    expect(isUnwrittenLiveOpening(creating)).toBe(false);

    const done = finishWizard(raw);
    expect(tabletopCreationPending(done)).toBe(false);
    expect(tabletopSheetIsFinal(done)).toBe(true);
    expect(isUnwrittenLiveOpening(done)).toBe(true);

    const req = buildOpeningRequest(done);
    expect(req).not.toBeNull();
    if (!req) return;
    expect(req.pcClass).toMatch(/wizard/i);
    expect(req.pcGear.length).toBeGreaterThan(0);
    expect(req.pcGear.join(' ')).toMatch(/Spellbook|Quarterstaff|Dagger/i);
    expect(req.pcGear.join(' ')).not.toMatch(/Greatsword|Longsword/i);

    const text = formatOpeningRequest(req);
    expect(text).toMatch(/PC GEAR/i);
    expect(text).toMatch(/wizard/i);
    expect(text).toMatch(/Spellbook|Quarterstaff|Dagger/i);
  });

  it('setup creation chips never appear among final scene options', () => {
    const creating = beginTabletopCreation(dndUnwritten());
    const chips = creationChips(creating);
    expect(chips.length).toBeGreaterThan(0);
    const scene = finalSceneOptions(creating, [...chips, 'Look around', 'Talk to Edda', 'Search the area']);
    for (const c of chips) {
      expect(scene.map((s) => s.toLowerCase())).not.toContain(c.toLowerCase());
    }
  });

  it('Begin play clears confirm chips so they cannot leak into the scene pad', () => {
    const done = finishWizard(dndUnwritten());
    expect(tabletopSheetIsFinal(done)).toBe(true);
    expect(tabletopCreationPending(done)).toBe(false);
    // Confirm chips must not linger after the sheet closes (resolveTurn paints or hands covers next).
    expect(done.choices ?? []).toEqual([]);
    expect(done.offeredPad?.choices ?? []).toEqual([]);
  });
});
