import { describe, expect, it } from 'vitest';
import type { OpeningPrompt } from '@/data/campaigns/types';
import { createInitialState } from './defaults';
import {
  applyHarvestedOpeningCovers,
  applyOpeningAnswer,
  applyLedgerDeficit,
  coverContinuePads,
  ensureStarterLookCharacter,
  establishmentChoices,
  harvestEarthOriginFromProse,
  isNameOriginKitCoverChoice,
  isOpeningSetupChipLabel,
  mergePreferredProfileIntoOpening,
  openingAnswerDisplay,
  resolveLockedOpeningPlace,
  seedCoverAnswers,
} from './openingEstablishment';
import { summonedPact } from '@/data/campaigns/summonedPact';
import type { GameState } from './types';
import { clampSystemHousing } from './systemHousing';
import { materializeWornClothes } from './wornGear';

const NAME_THEN_EARTH: OpeningPrompt[] = [
  { id: 'name', kind: 'name', question: 'A name. What do we call you?' },
  {
    id: 'where',
    kind: 'location',
    question: 'Origin lock. Name the Earth place you were in when the light took you.',
    suggestions: ['A city I actually know', 'Random Earth city', 'I was at home'],
  },
];

function summonedNameCover(): GameState {
  const base = createInitialState('The Summoned Pact', 'litrpg');
  return {
    ...base,
    campaignBibleId: 'summoned-pact',
    character: { ...base.character, name: 'Unknown Survivor' },
    openingEstablishment: {
      pending: NAME_THEN_EARTH,
      answers: {},
      complete: false,
      registrar: { voice: 'inworld', label: 'THE CIRCLE', startLine: 'Light, then stone.' },
      sceneWritten: true,
      mode: 'weave',
    },
  };
}

describe('establishmentChoices — location cover', () => {
  const fast = { fastSetupChips: true } as import('./types').Settings;

  it('shows Earth-city chips on the place question', () => {
    const chips = establishmentChoices(NAME_THEN_EARTH.slice(1), undefined, fast);
    const blob = chips.join(' | ').toLowerCase();
    expect(blob).toMatch(/earth city|random place/);
    expect(blob).not.toMatch(/designation/);
  });
});

describe('opening utterance — name is not taken from chat', () => {
  it.each(['somewhere on earth', 'on earth', 'a city I actually know', 'Sam', 'my name is Jax'])(
    'does not save %s as character.name',
    async (input) => {
      const { state } = await applyOpeningAnswer(summonedNameCover(), input);
      expect(state.character.name).toBe('Unknown Survivor');
      expect(state.openingEstablishment?.answers?.name).toBeUndefined();
      expect(state.openingEstablishment?.pending.some((p) => p.kind === 'name')).toBe(false);
    }
  );

  it('does not treat Random Earth city as spoken name copy', () => {
    expect(isOpeningSetupChipLabel('Random Earth city')).toBe(true);
    expect(isOpeningSetupChipLabel('somewhere on earth')).toBe(false);
  });

  it('a thought-line that mentions a name does not lock it', async () => {
    const { state } = await applyOpeningAnswer(
      summonedNameCover(),
      "Think in your head 'why does it need to know my name is Jax' search the room you are in for anything of use or intel"
    );
    expect(state.character.name).toBe('Unknown Survivor');
  });

  it('ledger deficit does not parse a name out of the typed line', () => {
    const next = applyLedgerDeficit(summonedNameCover(), 'My name is Jax');
    expect(next.character.name).toBe('Unknown Survivor');
    expect(next.openingEstablishment?.answers?.name).toBeUndefined();
  });
});

describe('harvest Earth origin from opening prose', () => {
  it('locks apartment origin and drops Earth-city chips', () => {
    const prose =
      'The cold stone of the Sevenfold Circle is a stark contrast to the last place Jax remembered: his small apartment in a bustling city.';
    expect(harvestEarthOriginFromProse(prose)?.toLowerCase()).toMatch(/apartment/);
    const next = applyHarvestedOpeningCovers(
      {
        pending: NAME_THEN_EARTH.slice(1),
        answers: {},
        complete: false,
        registrar: { voice: 'inworld', label: 'THE CIRCLE', startLine: 'Light, then stone.' },
        sceneWritten: true,
        mode: 'weave',
      },
      prose
    );
    expect(next.pending.some((p) => p.kind === 'location')).toBe(false);
    expect(establishmentChoices(next.pending, undefined, { fastSetupChips: true } as import('./types').Settings).join(' ')).not.toMatch(/Earth city|I was at home/i);
  });
});

describe('mergePreferredProfileIntoOpening', () => {
  it('skips name cover when profile has preferredName', () => {
    const state = summonedNameCover();
    const { state: next, applied } = mergePreferredProfileIntoOpening(state, {
      preferredName: 'John',
      preferredGender: '',
      classTitle: '',
      appearance: '',
      folk: '',
      updatedAt: 0,
      storiesStarted: 0,
      plateEvents: [],
      metaBadges: [],
    });
    expect(applied).toBe(true);
    expect(next.character.name).toBe('John');
    expect(next.openingEstablishment?.pending.some((p) => p.kind === 'name')).toBe(false);
    expect(next.openingEstablishment?.answers?.name).toBe('John');
  });
});

describe('opening player bubbles', () => {
  it('maps setup chips to locked canon in display text', () => {
    expect(openingAnswerDisplay('Random Earth city', 'Peterborough UK')).toBe('Peterborough UK');
    expect(openingAnswerDisplay('Travel clothes', 'Travel clothes')).toBe('Travel clothes');
  });

  it('logs resolved Earth place when Random Earth city chip is used', async () => {
    const start = {
      ...summonedNameCover(),
      openingEstablishment: {
        ...summonedNameCover().openingEstablishment!,
        pending: NAME_THEN_EARTH.slice(1),
      },
    };
    const { state } = await applyOpeningAnswer(start, 'Random Earth city');
    expect(state.openingEstablishment?.pending.some((p) => p.kind === 'location')).toBe(false);
    expect(state.character.name).toBe('Unknown Survivor');
  });

  it('treats give-them-a-name chips as cover form, not inspect follow-up', () => {
    expect(isNameOriginKitCoverChoice('Give them your name')).toBe(true);
    expect(isNameOriginKitCoverChoice('Tell them who you are')).toBe(true);
    expect(isNameOriginKitCoverChoice('Waiting for a name you will own')).toBe(true);
    expect(isNameOriginKitCoverChoice('Approach the doorway')).toBe(false);
  });

  it('defers inspect / look-around to play and never emits name-waiting prose', async () => {
    const result = await applyOpeningAnswer(summonedNameCover(), 'Inspect the immediate surroundings');
    expect(result.deferToPlay).toBe(true);
    const gm = [...result.state.log].reverse().find((e) => e.role === 'gm')?.content ?? '';
    expect(gm).not.toMatch(/They are still waiting for a name you will own/i);
    expect(result.state.openingEstablishment?.pending.some((p) => p.kind === 'name')).toBe(false);
    expect(result.state.character.name).toBe('Unknown Survivor');
  });

  it('defers in-world questions to play while covers remain after sceneWritten', async () => {
    const state = {
      ...summonedNameCover(),
      openingEstablishment: {
        ...summonedNameCover().openingEstablishment!,
        pending: [
          {
            id: 'wear',
            kind: 'appearance' as const,
            question: 'You look down. What are you wearing?',
          },
        ],
        sceneWritten: true,
      },
    };
    const result = await applyOpeningAnswer(
      state,
      "what's going on? what do you mean the mark is wrong"
    );
    expect(result.deferToPlay).toBe(true);
    expect(result.generateOpening).toBe(false);
  });

  // leftover_pocket housing correctly has no body bag (pocketOnlyKit); pin a bag-capable housing
  // so this asserts the seal path, not a random rollSystemHousing from createInitialState.
  it('seals kit cover instead of blocking with a questionnaire', async () => {
    const base = summonedNameCover();
    const state = {
      ...base,
      systemHousing: clampSystemHousing({
        housing: 'private_window',
        parts: {} as import('./systemHousing').SystemHousingConfig['parts'],
      }),
      openingEstablishment: {
        ...base.openingEstablishment!,
        pending: [
          {
            id: 'pockets',
            kind: 'kit' as const,
            question: 'Pat yourself down. What is really on you?',
          },
        ],
        sceneWritten: true,
      },
    };
    const result = await applyOpeningAnswer(state, 'look around');
    expect(result.generateOpening).toBe(true);
    expect(result.state.openingEstablishment?.complete).toBe(true);
    expect(result.state.inventory.some((i) => /^bag$/i.test(i.name))).toBe(true);
  });
});

describe('opening place lock — card vs bible startingLocation', () => {
  it('does not seed Sevenfold Circle when a hook card place exists', () => {
    const answers = seedCoverAnswers(
      summonedPact,
      createInitialState('x', 'litrpg').character,
      'Pellane war camp beyond Valespire walls'
    );
    expect(answers.where).toMatch(/war camp/i);
    expect(answers.where).not.toMatch(/Sevenfold/i);
  });

  it('keeps war-camp currentLocation when answers still hold cathedral default', () => {
    const base = createInitialState('The Summoned Pact', 'litrpg');
    const state: GameState = {
      ...base,
      campaignBibleId: 'summoned-pact',
      seed: 'war-camp-seed',
      currentLocation: 'Pellane war camp beyond Valespire walls',
      openingEstablishment: {
        pending: [],
        answers: { where: 'The Sevenfold Circle under Valespire Cathedral' },
        complete: true,
        registrar: { voice: 'inworld', label: 'THE CIRCLE', startLine: 'Light.' },
        sceneWritten: true,
        mode: 'weave',
        pickedHookFallback:
          'Light, then mud. You are on your back in a war-camp circle outside Valespire’s walls.',
      },
    };
    const locked = resolveLockedOpeningPlace(state, {
      where: 'The Sevenfold Circle under Valespire Cathedral',
    });
    expect(locked).toMatch(/war camp/i);
    expect(locked).not.toMatch(/Sevenfold/i);
  });
});

describe('opening kit vs clothes', () => {
  it('does not glue bag kit onto street-clothes chest name', () => {
    const look = 'everyday street clothes a bag with everyday stuff';
    const inv = materializeWornClothes([], look);
    const chest = inv.find((i) => i.slot === 'Chest' || i.slot === 'Body');
    expect(chest?.name ?? '').not.toMatch(/bag/i);
    expect(inv.some((i) => /bag/i.test(i.name))).toBe(true);
  });
});

describe('name cover — refuse / give chip / no canned book page', () => {
  function nameOnlyBeforeLive(): GameState {
    const base = summonedNameCover();
    return {
      ...base,
      log: [],
      choices: establishmentChoices([{ id: 'name', kind: 'name', question: 'What name?' }], base),
      openingEstablishment: {
        ...base.openingEstablishment!,
        pending: [{ id: 'name', kind: 'name', question: 'What name?' }],
        sceneWritten: false,
        complete: false,
      },
    };
  }

  it('LitRPG name step offers four real distinct choices, not a focus-only Give your name', () => {
    const before = nameOnlyBeforeLive();
    const chips = establishmentChoices(
      [{ id: 'name', kind: 'name', question: 'What name?' }],
      before
    );
    // Live tape 2026-11-28T04-46-51 T1 wasted a slot on Give your name beside Jax.
    expect(chips).toHaveLength(4);
    expect(chips).not.toContain('Give your name');
    expect(chips).toContain('Refuse to give a name');
    expect(chips).toContain('Random designation');
    const lowers = chips.map((c) => c.toLowerCase());
    expect(new Set(lowers).size).toBe(chips.length);
    const namePicks = chips.filter(
      (c) => c !== 'Refuse to give a name' && c !== 'Random designation'
    );
    expect(namePicks.length).toBeGreaterThanOrEqual(1);
    for (const n of namePicks) {
      expect(n.trim().length).toBeGreaterThan(0);
      expect(n).not.toMatch(/give your name|refuse to give/i);
    }
  });

  it('refusing a leftover name step does not keep a name question', async () => {
    const before = nameOnlyBeforeLive();
    const result = await applyOpeningAnswer(before, 'Refuse to give a name');
    expect(result.state.openingEstablishment?.pending.some((p) => p.kind === 'name')).toBe(false);
    expect(result.state.character.name).toBe('Unknown Survivor');
    const pads = coverContinuePads(result.state).join(' | ');
    expect(pads).not.toMatch(/Give your name/i);
    expect(pads).not.toMatch(/Refuse to give a name/i);
  });

  it('an empty look becomes everyday street clothes', () => {
    const c = ensureStarterLookCharacter({
      ...createInitialState('x', 'litrpg').character,
      appearance: '',
    });
    expect(c.appearance).toMatch(/everyday street clothes/i);
  });
});
