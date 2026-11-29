/**
 * Brief 50 — empty [] item slots never reach the page; fact-gate cuts do not
 * glue clause fragments with ". " / ",.".
 */
import { describe, expect, it } from 'vitest';
import {
  applyFactGate,
} from './factGate';
import type { FactSheet } from './factSheet';
import type { LedgerRef, TokenUseRef } from './completedEventPacket';
import {
  isCompleteStoryPage,
  paintTokensOrDrop,
  renderTokenBeat,
  type TokenBeat,
} from './tokenProse';

function sheet(partial?: Partial<FactSheet>): FactSheet {
  return {
    turn: 2,
    place: { name: 'Caldervale Watchtower', exits: ['stair'], features: ['shutter', 'mortar'] },
    present: [],
    openLedger: [],
    gear: { worn: [], carrying: ['Bag'], inHand: 'nothing' },
    beat: {
      verb: 'searched',
      outcome: 'searched',
      engineResult: 'Search found nothing committed as kit yet.',
      steps: [{ outcome: 'searched', detail: 'Looked through the floor.' }],
    },
    player: { typed: 'Search the area', claimsNotTrue: [] },
    quests: [],
    recent: [],
    settingsSlot: null,
    ...partial,
  };
}

function enumOf(...rows: Array<Pick<LedgerRef, 'id' | 'display' | 'klass'>>): LedgerRef[] {
  return rows.map((r, i) => ({ tok: `t${i + 1}`, id: r.id, display: r.display, klass: r.klass }));
}

describe('brief 50: empty [] slots are dropped, not painted', () => {
  it('paintTokensOrDrop drops a sentence with an empty [] item slot', () => {
    const text =
      'His fingers closed around the haft of a []. Behind a shutter they found wood.';
    const out = paintTokensOrDrop(text, () => undefined);
    expect(out).not.toContain('[]');
    expect(out).not.toMatch(/haft of a\s*\.?/i);
    expect(out).toMatch(/Behind a shutter/i);
  });

  it('paintTokensOrDrop fills a bracketed token from the bound display', () => {
    const text = 'His fingers closed around the haft of a [@t1].';
    const out = paintTokensOrDrop(text, (tok) => (tok === 't1' ? 'hand axe' : undefined));
    expect(out).toContain('haft of a hand axe');
    expect(out).not.toContain('[]');
    expect(out).not.toContain('@t1');
  });

  it('paintTokensOrDrop drops a sentence when a bracketed token has no bound display', () => {
    const text = 'His fingers closed around the haft of a [@t1]. The tower stayed still.';
    const out = paintTokensOrDrop(text, () => undefined);
    expect(out).not.toContain('[]');
    expect(out).not.toContain('@t1');
    expect(out).toMatch(/tower stayed still/i);
  });

  it('renderTokenBeat never leaves [] from a blank kit display', () => {
    const beat: TokenBeat = {
      refs: [{ tok: 't1', id: 'kit:axe', use: 'prop_used' }],
      lines: [{ fn: 'action', text: 'His fingers closed around the haft of a [@t1].' }],
    };
    const refs: LedgerRef[] = [{ tok: 't1', id: 'kit:axe', display: '[]', klass: 'kit' }];
    const out = renderTokenBeat(beat, refs);
    expect(out).not.toContain('[]');
    expect(out).not.toMatch(/haft of a/i);
  });

  it('renderTokenBeat drops a line that mixes empty [] with a painted token', () => {
    const beat: TokenBeat = {
      refs: [{ tok: 't1', id: 'npc:ben', use: 'present' }],
      lines: [
        {
          fn: 'action',
          text: 'His fingers closed around the haft of a []. @t1 watched from the stair.',
        },
      ],
    };
    const refs: LedgerRef[] = [{ tok: 't1', id: 'npc:ben', display: 'Ben', klass: 'person' }];
    const out = renderTokenBeat(beat, refs);
    expect(out).not.toContain('[]');
    expect(out).not.toMatch(/haft of a/i);
  });

  it('isCompleteStoryPage rejects a page that still holds an empty [] slot', () => {
    expect(isCompleteStoryPage('His fingers closed around the haft of a [].')).toBe(false);
    expect(
      isCompleteStoryPage(
        'Ben Price stood alone and closed his fingers around the haft of a hand axe.',
      ),
    ).toBe(true);
  });
});

describe('brief 50: fact-gate cut does not glue clause fragments', () => {
  it('dropping a middle and-clause does not leave stone,. found', async () => {
    // Uncommitted kit id is bound in refs only — not listed on the enum as committed gear.
    const refEnum = enumOf({ id: 'here', display: 'Safehouse Alley', klass: 'place' });
    const refs: TokenUseRef[] = [
      { tok: 't1', id: 'here', use: 'place' },
      { tok: 't2', id: 'kit:sunblade', use: 'prop_used' },
    ];
    const out = await applyFactGate({
      prose:
        'Roger worked into the gap where wood met stone, and the sunblade flashed, and found the haft of a hand axe waiting in the dust.',
      sheet: sheet({
        place: { name: 'Safehouse Alley', exits: ['street'], features: ['shelf'] },
      }),
      refs,
      refEnum,
      pcName: 'Roger',
    });
    expect(out.prose).not.toMatch(/stone,\.\s/i);
    expect(out.prose).not.toMatch(/\.\s+and\s+/i);
    expect(out.prose).not.toMatch(/sunblade/i);
    // Kept page is whole sentences only — no lowercase continuation after a cut.
    if (out.prose.trim()) {
      expect(out.prose).not.toMatch(/[.!?]\s+[a-z]/);
    }
  });

  it('dropping the left and-clause does not leave a lowercase mid-clause stub', async () => {
    const refEnum = enumOf({ id: 'here', display: 'Caldervale Watchtower', klass: 'place' });
    const refs: TokenUseRef[] = [
      { tok: 't1', id: 'kit:sunblade', use: 'prop_used' },
      { tok: 't2', id: 'here', use: 'place' },
    ];
    const out = await applyFactGate({
      prose:
        'Ben ran his eyes over the sunblade and cold grit while his fingers closed around the shutter.',
      sheet: sheet(),
      refs,
      refEnum,
      pcName: 'Ben',
    });
    expect(out.prose).not.toMatch(/sunblade/i);
    expect(out.prose).not.toMatch(/^cold grit/i);
    expect(out.prose).not.toMatch(/\.\s+cold grit/i);
    if (out.prose.trim()) {
      expect(out.prose).toMatch(/^[A-Z]/);
      expect(out.prose).not.toMatch(/[.!?]\s+[a-z]/);
    }
  });
});
