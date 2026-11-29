/**
 * Id fact gate: refs vs committed ids. No English word-set keep/cut.
 */
import { describe, expect, it } from 'vitest';
import {
  applyFactGate,
  boundIdFaults,
  estimateFactCheckTokens,
  formatFactCheckRequest,
  isFactCheckEnabled,
  isUnsureFactCheckEnabled,
  parseFactCheckReply,
} from './factGate';
import type { FactSheet } from './factSheet';
import type { LedgerRef, TokenUseRef } from './completedEventPacket';

function sheet(partial?: Partial<FactSheet>): FactSheet {
  return {
    turn: 3,
    place: { name: 'Valespire Bathhouse', exits: ['street'], features: ['cold plunge', 'furnace', 'cloak'] },
    present: [{ name: 'Mira' }],
    openLedger: [],
    gear: { worn: [], carrying: ['Bag'], inHand: 'nothing' },
    beat: {
      verb: 'spoke',
      outcome: 'spoke',
      engineResult: 'Mira answered.',
      steps: [{ outcome: 'moved', detail: 'No move this turn: at the bathhouse. Do not narrate leaving.' }],
    },
    player: { typed: 'hello Mira', claimsNotTrue: [] },
    quests: [],
    recent: [],
    settingsSlot: null,
    ...partial,
  };
}

function enumOf(...rows: Array<Pick<LedgerRef, 'id' | 'display' | 'klass'>>): LedgerRef[] {
  return rows.map((r, i) => ({ tok: `t${i + 1}`, id: r.id, display: r.display, klass: r.klass }));
}

describe('fact gate by ids', () => {
  it('keeps colour when no refs are bound (ids cannot decide)', async () => {
    const out = await applyFactGate({
      prose: 'Steam curls off the cold plunge. A dragon lands on the furnace.',
      sheet: sheet(),
    });
    expect(out.withheld).toBe(false);
    expect(out.prose).toMatch(/Steam curls/i);
    expect(out.prose).toMatch(/dragon/i);
    expect(out.spans.every((s) => s.verdict === 'colour' || s.verdict === 'allowed')).toBe(true);
  });

  it('drops a span that binds an id the engine did not commit', async () => {
    const refEnum = enumOf(
      { id: 'present:mira', display: 'Mira', klass: 'person' },
      { id: 'here', display: 'Valespire Bathhouse', klass: 'place' },
    );
    const refs: TokenUseRef[] = [
      { tok: 't1', id: 'present:mira', use: 'speaker' },
      { tok: 't2', id: 'kit:sunblade', use: 'prop_used' },
    ];
    const out = await applyFactGate({
      prose: 'Mira stays by the furnace. She hands you the sunblade.',
      sheet: sheet(),
      refs,
      refEnum,
      pcName: 'Jax',
    });
    expect(out.prose).toMatch(/Mira stays/i);
    expect(out.prose).not.toMatch(/sunblade/i);
    expect(out.spans.some((s) => s.verdict === 'new/wrong' && /not committed|inventory id/i.test(s.reason))).toBe(true);
  });

  it('keeps an inventory line when the kit id is granted', async () => {
    const refEnum = enumOf(
      { id: 'kit:cloak', display: 'cloak', klass: 'carried' },
      { id: 'here', display: 'Valespire Bathhouse', klass: 'place' },
    );
    const refs: TokenUseRef[] = [{ tok: 't1', id: 'kit:cloak', use: 'prop_used' }];
    const out = await applyFactGate({
      prose: 'You pocket the cloak.',
      sheet: sheet({ granted: ['cloak'], place: { name: 'Valespire Bathhouse', exits: ['street'], features: ['cloak'] } }),
      refs,
      refEnum,
      pcName: 'Jax',
    });
    expect(out.prose).toMatch(/cloak/i);
    expect(out.spans.filter((s) => s.verdict === 'new/wrong')).toEqual([]);
  });

  it('flags a knife pop-in bound as a kit id that is not on gear or grant', () => {
    const refEnum = enumOf(
      { id: 'here', display: 'Valespire Bathhouse', klass: 'place' },
      { id: 'kit:bag', display: 'Bag', klass: 'carried' },
    );
    const refs: TokenUseRef[] = [{ tok: 't1', id: 'kit:knife', use: 'prop_used' }];
    const faults = boundIdFaults(refs, sheet(), refEnum);
    expect(faults.some((f) => /not committed|inventory id/i.test(f.reason))).toBe(true);
  });

  it('drops a move span when a place id is bound while the beat says no move', async () => {
    const refEnum = enumOf(
      { id: 'here', display: 'Valespire Bathhouse', klass: 'place' },
      { id: 'place:street', display: 'street', klass: 'place' },
      { id: 'present:mira', display: 'Mira', klass: 'person' },
    );
    const refs: TokenUseRef[] = [
      { tok: 't1', id: 'present:mira', use: 'actor' },
      { tok: 't2', id: 'place:street', use: 'place' },
    ];
    const out = await applyFactGate({
      prose: 'Mira stays by the furnace. You set out for the street.',
      sheet: sheet(),
      refs,
      refEnum,
    });
    expect(out.prose).toMatch(/Mira stays/i);
    expect(out.prose).not.toMatch(/set out for the street/i);
    expect(out.spans.some((s) => /no move/i.test(s.reason))).toBe(true);
  });

  it('drops a dead id used as speaker', async () => {
    const refEnum = enumOf(
      { id: 'corpse:sera', display: 'Sera', klass: 'corpse' },
      { id: 'here', display: 'Valespire Bathhouse', klass: 'place' },
    );
    const refs: TokenUseRef[] = [{ tok: 't1', id: 'corpse:sera', use: 'speaker' }];
    const out = await applyFactGate({
      prose: 'Sera smiled at the furnace. The bathhouse waits.',
      sheet: sheet(),
      refs,
      refEnum,
    });
    expect(out.prose).not.toMatch(/Sera smiled/i);
    expect(out.prose).toMatch(/bathhouse waits/i);
  });

  it('repairs a new/wrong span once, then drops it if the repair is still wrong', async () => {
    const refEnum = enumOf(
      { id: 'present:mira', display: 'Mira', klass: 'person' },
      { id: 'here', display: 'Valespire Bathhouse', klass: 'place' },
    );
    const badRefs: TokenUseRef[] = [
      { tok: 't1', id: 'present:mira', use: 'actor' },
      { tok: 't2', id: 'kit:vault-key', use: 'prop_used' },
    ];
    const once = await applyFactGate({
      prose: 'Mira watches. The vault key shines.',
      sheet: sheet(),
      refs: badRefs,
      refEnum,
      repair: async () => 'Mira watches the furnace.',
    });
    expect(once.prose).toMatch(/Mira watches the furnace/i);
    expect(once.prose).not.toMatch(/vault key/i);

    const still = await applyFactGate({
      prose: 'Mira watches. The vault key shines.',
      sheet: sheet(),
      refs: badRefs,
      refEnum,
      repair: async () => 'The vault key shines brighter.',
    });
    expect(still.prose).not.toMatch(/vault key/i);
  });

  it('keeps a colour sentence and does not call a checker or a repair', async () => {
    let checks = 0;
    let repairs = 0;
    const refEnum = enumOf({ id: 'here', display: 'Valespire Bathhouse', klass: 'place' });
    const out = await applyFactGate({
      prose: 'Steam curls off the cold plunge.',
      sheet: sheet(),
      refs: [{ tok: 't1', id: 'here', use: 'place' }],
      refEnum,
      unsureCheck: async () => {
        checks += 1;
        return [];
      },
      repair: async () => {
        repairs += 1;
        return 'nope';
      },
    });
    expect(out.prose).toMatch(/Steam curls/i);
    expect(checks).toBe(0);
    expect(repairs).toBe(0);
    expect(isUnsureFactCheckEnabled()).toBe(false);
  });

  it('keeps an undecided span when the unsure flag is off (no delete-on-doubt)', async () => {
    let checks = 0;
    const out = await applyFactGate({
      prose: 'Mira stays by the door. Folks there trade in things they should not.',
      sheet: sheet(),
      // Force an UNSURE mark via a custom path: no refs → colour. Simulate by empty refs.
      unsureCheck: async () => {
        checks += 1;
        return [];
      },
    });
    expect(checks).toBe(0);
    expect(out.prose).toContain('Mira stays by the door');
    expect(out.prose).toMatch(/trade/i);
  });

  it('drops one exact repeated sentence and keeps the other', async () => {
    const out = await applyFactGate({
      prose: 'Steam curls off the cold plunge. Mira answers you.',
      sheet: sheet(),
      recentProse: ['Steam curls off the cold plunge.'],
    });
    expect(out.prose).toContain('Mira answers you');
    expect(out.prose).not.toMatch(/Steam curls/i);
  });

  it('uses the engine page path only when nothing remains', async () => {
    const refEnum = enumOf({ id: 'here', display: 'Valespire Bathhouse', klass: 'place' });
    const out = await applyFactGate({
      prose: 'The sunblade flashes.',
      sheet: sheet(),
      refs: [{ tok: 't1', id: 'kit:sunblade', use: 'prop_used' }],
      refEnum,
    });
    expect(out.withheld).toBe(true);
    expect(out.prose).toBe('');
  });

  it('removes narrator you in third person', async () => {
    const out = await applyFactGate({
      prose: 'You open the shutters slowly. Mira stays.',
      sheet: sheet(),
      thirdPerson: true,
    });
    expect(out.prose).not.toMatch(/\bYou open/i);
    expect(out.prose).toMatch(/Mira stays/i);
  });

  it('keeps quoted you in third person', async () => {
    const out = await applyFactGate({
      prose: 'Mira said, "You open the shutters." The furnace ticks.',
      sheet: sheet(),
      thirdPerson: true,
    });
    expect(out.prose).toMatch(/You open the shutters/i);
  });

  it('reads a numbered checker reply and estimates the extra call', () => {
    expect(parseFactCheckReply('note [{"n":1,"verdict":"keep"},{"n":2,"verdict":"repair-once","text":"Steam."}]')).toEqual([
      { n: 1, verdict: 'keep', text: undefined, objects: undefined },
      { n: 2, verdict: 'repair-once', text: 'Steam.', objects: undefined },
    ]);
    expect(parseFactCheckReply('not json')).toEqual([]);
    const estimate = estimateFactCheckTokens(sheet(), ['Jax considered the quiet.']);
    expect(estimate.input).toBeGreaterThan(0);
    expect(estimate.output).toBeGreaterThan(0);
    expect(formatFactCheckRequest({ sheet: sheet(), lines: [{ n: 1, text: 'A cloak hung on the peg.' }] })).toMatch(/nothing is filed/i);
  });

  it('reports fact-check flags off in test unless explicitly on', () => {
    expect(isFactCheckEnabled()).toBe(false);
  });

  it('files placed object tags from a kept span without using them to cut', async () => {
    const out = await applyFactGate({
      prose: 'An old rusty sword hung on the wall.',
      sheet: sheet(),
    });
    expect(out.prose).toMatch(/sword hung/i);
    expect(out.objectNotes.some((n) => n.objects.some((o) => /sword/i.test(o.label)))).toBe(true);
  });
});
