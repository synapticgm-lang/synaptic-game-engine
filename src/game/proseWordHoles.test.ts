/**
 * Live salt-road-heist 2026-11-28T04-48-33: scrubInternalRefIds blanked bare tN
 * mid-sentence. Arrival stamp used placeholder "Adventurer".
 * Live 28 Nov random-pick runs: empty room / blank paint / capped "the newcomer".
 */
import { describe, expect, it } from 'vitest';
import { scrubInternalRefIds, applyProseWarden } from './proseWarden';
import { paintTokensOrDrop, renderTokenBeat, type TokenBeat } from './tokenProse';
import { withMoveDestination } from './writerTurn';
import { createInitialState } from './defaults';
import { compileRefEnum, type LedgerRef } from './completedEventPacket';
import { proseRoomPlace } from './locationName';
import { dungeonHereLabel } from './mapEngine';
import { pcPov, pcStorySubject } from './narrativePov';

/** Real GM strings from scripts/ai-player-browser/runs/2026-11-28T04-48-33/play-log.md */
const T2_HOLE = "Brack's hand stayed closed around a scrap of cloth map,.";
const T3_HOLES =
  'Adventurer reached Salt Road Waystation. The was long, and the last of it ran uphill toward the in Lislestead Hollow. The newcomer came off the under the waystation\'s big wooden gate and stopped in the open yard while the gate behind them swung shut. A wooden sign nailed to the waystation post pointed the way with one arrow toward the, another toward, a third to the, and a last one to the.';
const T6_ARRIVAL = 'Adventurer reached Lislestead Hollow.';

describe('GM prose never has words cut out', () => {
  it('scrubInternalRefIds is a no-op (does not blank bare tN into holes)', () => {
    const withBareToks =
      "Brack's hand stayed closed around a scrap of cloth map, t8. The t1 was long, and the last of it ran uphill toward the t2 in Lislestead Hollow. The newcomer came off the t3 under the waystation's big wooden gate. A wooden sign pointed with one arrow toward the t4, another toward t5, a third to the t6, and a last one to the t7.";
    expect(scrubInternalRefIds(withBareToks)).toBe(withBareToks);
    expect(scrubInternalRefIds(withBareToks)).not.toBe(T2_HOLE);
    expect(scrubInternalRefIds(withBareToks)).not.toContain('The was long');
    expect(scrubInternalRefIds(withBareToks)).not.toContain('toward the,');
    expect(scrubInternalRefIds(withBareToks)).not.toContain('off the under');
  });

  it('applyProseWarden does not cut words out of the live hole strings', () => {
    const intact =
      "Brack's hand stayed closed around a scrap of cloth map of the coast. The Salt Road was long, and the last of it ran uphill toward the mill in Lislestead Hollow.";
    const out = applyProseWarden(intact, {
      currentLocation: 'Salt Road Waystation',
      presentNames: ['Hale Brack'],
    } as never);
    expect(out).toContain('map of the coast');
    expect(out).toContain('Salt Road was long');
    expect(out).not.toContain(T2_HOLE);
    expect(out).not.toContain('The was long');
  });

  it('paintTokensOrDrop drops sentences with unresolved bare tN instead of blanking slots', () => {
    const text =
      "Brack's hand stayed closed around a scrap of cloth map, t8. The t1 was long toward the t2.";
    expect(paintTokensOrDrop(text, () => undefined)).toBe('');
    const painted = paintTokensOrDrop(text, (tok) =>
      tok === 't1' ? 'Salt Road' : tok === 't2' ? 'mill' : tok === 't8' ? 'Folded' : undefined
    );
    expect(painted).toContain('Salt Road was long');
    expect(painted).toContain('map, Folded');
    expect(painted).not.toContain('map,.');
    expect(painted).not.toContain('The was long');
  });

  it('renderTokenBeat drops lines with unresolved bare tN (no empty-slot holes)', () => {
    const beat: TokenBeat = {
      refs: [{ tok: 't1', id: 'place_salt', use: 'place' }],
      lines: [{ fn: 'action', text: 'The t1 was long toward the t2.' }],
    };
    const refs: LedgerRef[] = [{ tok: 't1', id: 'place_salt', display: 'Salt Road', klass: 'place' }];
    expect(renderTokenBeat(beat, refs)).toBe('');
    expect(renderTokenBeat(beat, refs)).not.toContain('The was long');
  });
});

describe('arrival line never stamps placeholder Adventurer', () => {
  it('withMoveDestination uses They when character.name is Adventurer', () => {
    const s = createInitialState();
    s.character = { ...s.character, name: 'Adventurer' };
    s.currentLocation = 'Salt Road Waystation';
    s.turn = 3;
    s.circling = { movedTurn: 3 } as never;
    const out = withMoveDestination(s, 'The newcomer walked in.');
    expect(out.startsWith('They reached Salt Road Waystation.')).toBe(true);
    expect(out).not.toContain(T6_ARRIVAL);
    expect(out).not.toContain('Adventurer reached');
  });

  it('withMoveDestination keeps a real locked name', () => {
    const s = createInitialState();
    s.character = { ...s.character, name: 'Jax' };
    s.currentLocation = 'Lislestead Hollow';
    s.turn = 6;
    s.circling = { movedTurn: 6 } as never;
    const out = withMoveDestination(s, 'What they found was the town itself.');
    expect(out.startsWith('Jax reached Lislestead Hollow.')).toBe(true);
  });

  it('live hole strings are not equality targets for arrival', () => {
    expect(T3_HOLES.startsWith('Adventurer reached')).toBe(true);
  });
});

describe('empty room / blank paint never mid-sentence holes', () => {
  it('proseRoomPlace refuses empty room tails (no "the in {title}")', () => {
    expect(proseRoomPlace('Muxholt Loft —   ', 'Muxholt Loft')).toBe('Muxholt Loft');
    expect(proseRoomPlace('Hewescroft Loft —', 'Hewescroft Loft')).toBe('Hewescroft Loft');
    expect(proseRoomPlace('Yarrowfen Loft —  ', 'Yarrowfen Loft')).not.toMatch(/^the\s+in\b/i);
    expect(proseRoomPlace('Muxholt Loft — Narrow Lane', 'Muxholt Loft')).toBe('the Narrow Lane in Muxholt Loft');
  });

  it('dungeonHereLabel never stamps "title — " with a blank room', () => {
    expect(dungeonHereLabel('Muxholt Loft', '')).toBe('Muxholt Loft');
    expect(dungeonHereLabel('Muxholt Loft', '   ')).toBe('Muxholt Loft');
    expect(dungeonHereLabel('Muxholt Loft', 'Narrow Lane')).toBe('Muxholt Loft — Narrow Lane');
  });

  it('renderTokenBeat keeps the token when paintDisplay would blank an article-only row', () => {
    const beat: TokenBeat = {
      refs: [{ tok: 't1', id: 'here', use: 'place' }],
      lines: [{ fn: 'action', text: 'The @t1 in Muxholt Loft runs narrow.' }],
    };
    const refs: LedgerRef[] = [{ tok: 't1', id: 'here', display: 'the ', klass: 'place' }];
    const out = renderTokenBeat(beat, refs);
    // Drop the broken line rather than paint "The in Muxholt Loft".
    expect(out).not.toMatch(/\bThe\s+in\s+Muxholt\b/);
    expect(out).not.toMatch(/\bthe\s+in\s+Muxholt\b/i);
  });

  it('paintTokensOrDrop treats blank display as unresolved (drops the sentence)', () => {
    const text = 'Their road clothes were dusty, and the t1 sat cold in their pocket.';
    expect(paintTokensOrDrop(text, () => '   ')).toBe('');
    expect(paintTokensOrDrop(text, () => '')).toBe('');
    const painted = paintTokensOrDrop(text, (tok) => (tok === 't1' ? 'crew token' : undefined));
    expect(painted).toContain('the crew token sat cold');
    expect(painted).not.toMatch(/\bthe\s+sat\s+cold\b/);
  });

  it('compileRefEnum refuses article-only kit / place displays', () => {
    const s = createInitialState();
    s.currentLocation = 'Safehouse Alley';
    s.inventory = [{ id: 'kit-1', name: 'the', quantity: 1 } as never];
    const refs = compileRefEnum(s);
    expect(refs.every((r) => !/^(?:the|a|an)$/i.test(r.display.trim()))).toBe(true);
    expect(refs.every((r) => r.display.replace(/^(?:the|a|an)\s+/i, '').trim().length > 0)).toBe(true);
  });
});

describe('unnamed PC label stays mid-sentence friendly', () => {
  it('pcStorySubject does not force-cap "the newcomer"', () => {
    const pov = pcPov({ name: null }, 'hybrid');
    expect(pcStorySubject(pov)).toBe('the newcomer');
    expect(pcStorySubject(pov)).not.toBe('The newcomer');
    // Engine-assembled mid-sentence shape from tabletop look (28 Nov T5).
    expect(`Nobody ${pcStorySubject(pov)} knew by name stood close.`).toBe(
      'Nobody the newcomer knew by name stood close.'
    );
  });

  it('pcStorySubject still caps a locked proper name', () => {
    expect(pcStorySubject(pcPov({ name: 'jax' }, 'hybrid'))).toBe('Jax');
  });
});
