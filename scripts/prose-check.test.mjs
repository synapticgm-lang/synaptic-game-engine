/**
 * Brief 87b — red then green for JSONL aliases and Saturday live-check markdown.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTurnRow } from './factCheck.mjs';
import { parseLiveCheckMarkdown, structuralFlagsForTurn } from './prose-check.mjs';

describe('normalizeTurnRow (ai-player-browser aliases)', () => {
  it('fills gmText / playerInput / location / choices from gmStory / playerAction / place / chips', () => {
    const row = normalizeTurnRow({
      turn: 2,
      gmStory: 'The gatehouse squats at the northern lip of Greyhollow.',
      playerAction: 'Begin play',
      place: 'Gildmoor Gate',
      placeId: 'place_gildmoor-gate',
      chips: ['Begin play', 'Roll for HP at each level', 'Start over'],
    });
    assert.ok(String(row.gmText || '').length > 0, 'gmText filled from gmStory');
    assert.equal(row.playerInput, 'Begin play');
    assert.equal(row.location, 'Gildmoor Gate');
    assert.deepEqual(row.choices, ['Begin play', 'Roll for HP at each level', 'Start over']);
  });

  it('counts turns with only gmStory (no gmText) as > 0', () => {
    const rows = [
      { turn: 1, gmStory: '', playerAction: 'Ready-made' },
      { turn: 2, gmStory: 'Prose for turn two that is long enough to score.', playerAction: 'Begin play' },
      { turn: 3, gmStory: 'More prose on turn three.', playerAction: 'Look around', chipsSeen: ['A', 'B', 'C', 'D'] },
    ];
    const scored = rows.map(normalizeTurnRow).filter((r) => String(r.gmText || '').trim());
    assert.ok(scored.length > 0, 'non-empty gmStory rows must score');
    assert.equal(scored.length, 2);
    assert.equal(scored[1].choices?.length, 4);
  });

  it('keeps canonical fields when already present', () => {
    const row = normalizeTurnRow({
      gmText: 'Canonical prose',
      gmStory: 'Alias prose ignored',
      playerInput: 'Canonical pick',
      playerAction: 'Alias pick',
      location: 'Here',
      place: 'Elsewhere',
      choices: ['One', 'Two', 'Three', 'Four'],
      chips: ['X'],
    });
    assert.equal(row.gmText, 'Canonical prose');
    assert.equal(row.playerInput, 'Canonical pick');
    assert.equal(row.location, 'Here');
    assert.deepEqual(row.choices, ['One', 'Two', 'Three', 'Four']);
  });
});

describe('parseLiveCheckMarkdown', () => {
  it('still parses existing live-check format', () => {
    const md = `# Live-check
- **Mode:** litrpg

## Turn 1

**Options (4):** Give your name | Refuse | Random | Omar

**Pick:** Random

**GM prose:**

Omar stood in the room and waited for Idra Rudd to speak.
`;
    const { mode, turns } = parseLiveCheckMarkdown(md, 'live.md');
    assert.equal(mode, 'litrpg');
    assert.equal(turns.length, 1);
    assert.equal(turns[0].turn, 1);
    assert.equal(turns[0].pick, 'Random');
    assert.equal(turns[0].optionCount, 4);
    assert.equal(turns[0].options.length, 4);
    assert.match(turns[0].gmProse, /Omar stood/);
  });

  it('parses Saturday / brief-75 walk headings and field names', () => {
    const md = `# Brief 75 real-prose walk

## litrpg turn 1
Picked: Travel toward Cathedral Close
Chips: Search the area | Walk on | Turn back | Reach into the pocket

The back streets were narrow and dark.

<details><summary>Raw writer</summary>

\`\`\`
noise
\`\`\`
</details>

## litrpg turn 2
Picked: Reach into the pocket
Chips: Walk on | Turn back | Search the area | Look around

Jax put a hand into the pocket. Nothing had been added.
`;
    const { turns } = parseLiveCheckMarkdown(md, 'litrpg.md');
    assert.equal(turns.length, 2);
    assert.equal(turns[0].turn, 1);
    assert.equal(turns[0].pick, 'Travel toward Cathedral Close');
    assert.equal(turns[0].options.length, 4);
    assert.match(turns[0].gmProse, /back streets were narrow/);
    assert.ok(!turns[0].gmProse.includes('Raw writer'), 'prose stops before details');
    assert.equal(turns[1].pick, 'Reach into the pocket');
    assert.match(turns[1].gmProse, /hand into the pocket/);
  });

  it('maps dnd heading to tabletop 3-chip expect', () => {
    const md = `## dnd turn 1
Picked: Approach the camp
Chips: Face the camp's champion | Walk on | Approach the camp

Jax walked on down the open road toward the cookfire.
`;
    const { turns } = parseLiveCheckMarkdown(md, 'tabletop.md');
    assert.equal(turns.length, 1);
    assert.equal(turns[0].options.length, 3);
    const mode = String(turns[0].mode || '').toLowerCase();
    assert.ok(mode.includes('table') || mode === 'tabletop', `dnd maps to tabletop, got ${mode}`);
    const flags = structuralFlagsForTurn(turns[0], turns[0].mode);
    assert.ok(!flags.some((f) => f.kind === 'chip-count'), `3 chips for dnd/tabletop should not flag, got ${JSON.stringify(flags)}`);
  });
});

describe('structural detectors for DeepSeek 1214 prose faults', () => {
  it('flags nested speech-tag quotes, place+NPC splice, and present-tense drift', () => {
    const nested = structuralFlagsForTurn({
      gmProse: '"Sefa said, \'If you want to come at me with loose talk, save it.\'"',
      pick: 'Talk to Sefa Elder',
    });
    assert.ok(nested.some((f) => f.kind === 'nested-speech-tag'));

    const splice = structuralFlagsForTurn({
      gmProse: 'Greyhollow Inn Sefa Sallow stopped where she stood and waited.',
      pick: 'Look around',
    });
    assert.ok(splice.some((f) => f.kind === 'place-npc-splice'));

    const tense = structuralFlagsForTurn({
      gmProse: 'Jax keeps to the wall. She stands in the rain and waits.',
      pick: 'Wait',
    });
    assert.ok(tense.some((f) => f.kind === 'present-tense-drift'));
  });

  it('does not flag clean past-tense prose with ordinary quotes', () => {
    const flags = structuralFlagsForTurn({
      gmProse: 'Sefa looked Jax over. "If you want to come at me with loose talk, save it," she said.',
      pick: 'Talk to Sefa Elder',
    });
    assert.ok(!flags.some((f) => f.kind === 'nested-speech-tag' || f.kind === 'place-npc-splice' || f.kind === 'present-tense-drift'));
  });

  it('flags location-as-actor and item-as-anatomy', () => {
    const place = structuralFlagsForTurn({
      gmProse: 'Greyhollow Inn crouched low and ran their hands over the cobbles.',
      pick: 'Search',
      placeAfter: 'On the road between places',
      destination: 'Greyhollow Inn',
      places: ['Keep Gate', 'Greyhollow Inn'],
    });
    assert.ok(place.some((f) => f.kind === 'location-as-actor'));

    const item = structuralFlagsForTurn({
      gmProse: 'The foot of the Worn Iron Shortsword tapped at the stones.',
      pick: 'Search',
    });
    assert.ok(item.some((f) => f.kind === 'item-as-anatomy'));
  });
});
