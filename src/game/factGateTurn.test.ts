/**
 * Turn wiring for the id fact gate. A clean page makes no AI check call.
 * UNSURE is not produced by English word sets; when ids cannot decide the line stays.
 */
import { renderCheckRequest } from './gmSideRequests';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyFactGate,
  factCheckDefault,
  isFactCheckEnabled,
  makeUnsureFactChecker,
} from './factGate';
import { fileKeptRoomProps } from './roomProps';
import type { FactSheet } from './factSheet';
import type { FactSpan } from './factGate';
import type { GameState } from './types';
import type { LedgerRef, TokenUseRef } from './completedEventPacket';

function sheet(): FactSheet {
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
  };
}

function enumOf(...rows: Array<Pick<LedgerRef, 'id' | 'display' | 'klass'>>): LedgerRef[] {
  return rows.map((r, i) => ({ tok: `t${i + 1}`, id: r.id, display: r.display, klass: r.klass }));
}

describe('turn fact model', () => {
  it('keeps the hosted candidate check off unless SGM_FACT_CHECK=on', () => {
    expect(factCheckDefault(undefined, false)).toBe(false);
    expect(factCheckDefault(undefined, true)).toBe(false);
    expect(factCheckDefault('off', false)).toBe(false);
    expect(factCheckDefault('on', false)).toBe(true);
    const previous = process.env.SGM_FACT_CHECK;
    delete process.env.SGM_FACT_CHECK;
    try {
      expect(isFactCheckEnabled()).toBe(false);
    } finally {
      if (previous === undefined) delete process.env.SGM_FACT_CHECK;
      else process.env.SGM_FACT_CHECK = previous;
    }
  });

  it('makes no call for an empty unsure list, and sends only those spans when asked', async () => {
    const seen: string[] = [];
    const check = makeUnsureFactChecker(sheet(), async (payload) => {
      seen.push(renderCheckRequest(payload));
      return '[{"n":1,"verdict":"keep"}]';
    });
    expect(await check([])).toEqual([]);
    expect(seen).toEqual([]);
    const span: FactSpan = {
      id: 's2',
      text: 'Folks there trade in things they should not.',
      verdict: 'UNSURE',
      route: 'candidate',
      reason: 'ids could not decide',
    };
    expect(await check([span])).toEqual([{ id: 's2', verdict: 'allowed' }]);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain('Folks there trade');
  });

  it('does not call a model when ids already decided every span', async () => {
    let calls = 0;
    const refEnum = enumOf({ id: 'here', display: 'Valespire Bathhouse', klass: 'place' });
    const refs: TokenUseRef[] = [{ tok: 't1', id: 'here', use: 'place' }];
    const out = await applyFactGate({
      prose: 'Steam curls off the cold plunge.',
      sheet: sheet(),
      refs,
      refEnum,
      factCheckEnabled: false,
      factCheck: async () => {
        calls += 1;
        return [];
      },
      unsureCheckEnabled: true,
      unsureCheck: makeUnsureFactChecker(sheet(), async () => {
        calls += 1;
        return '[]';
      }),
    });
    expect(calls).toBe(0);
    expect(out.prose).toMatch(/Steam curls/);
  });

  it('keeps lines when ids cannot decide and does not call the unsure checker', async () => {
    let calls = 0;
    const out = await applyFactGate({
      prose: 'Mira stays by the door. Folks there trade in things they should not.',
      sheet: sheet(),
      factCheckEnabled: false,
      unsureCheckEnabled: true,
      unsureCheck: makeUnsureFactChecker(sheet(), async () => {
        calls += 1;
        return '[{"n":1,"verdict":"keep"}]';
      }),
    });
    expect(calls).toBe(0);
    expect(out.prose).toMatch(/trade/i);
    expect(out.prose).toContain('Mira stays by the door');
  });

  it('resolveTurn wires refs and logs id rejections; no whole-draft clause check', () => {
    const turn = readFileSync(resolve(__dirname, './resolveTurn.ts'), 'utf8');
    expect(turn).toContain('applyFactGate');
    expect(turn).toContain('refs: writerTurn.refs');
    expect(turn).toContain('refEnum:');
    expect(turn).toContain('factGateIdRepairPayload');
    expect(turn).toContain('factGateIdRejectionRepairs');
    expect(turn).toContain('isUnsureFactCheckEnabled');
    expect(turn).toContain('makeUnsureFactChecker');
    expect(turn).toContain('factCheckEnabled: false');
    expect(turn).not.toContain('checkAndRepairProse');
    expect(turn).not.toContain('makeHostedFactChecker');
  });

  it('files a kept sword from a kept span when the fact check is off', async () => {
    const room = {
      turn: 4,
      seed: 'room-props',
      currentLocation: 'Valespire Bathhouse',
      engineMode: 'dnd',
      character: { name: 'Jax', hp: 10, maxHp: 12, level: 1, xp: 0, xpToNext: 300, attributes: { DEX: 10 }, conditions: [] },
      inventory: [],
      sceneFacts: { present: ['Mira'], props: [], crowd: 'sparse', noise: 'quiet', lastBeat: '', updatedTurn: 4 },
    } as unknown as GameState;
    const filed = async (prose: string) => {
      const gate = await applyFactGate({
        prose,
        sheet: sheet(),
        pcName: 'Jax',
        factCheckEnabled: false,
      });
      return fileKeptRoomProps(room, gate.objectNotes).sceneFacts?.roomProps ?? [];
    };
    const sword = await filed('An old rusty sword hung on the wall.');
    expect(sword.some((prop) => /sword/i.test(prop.label))).toBe(true);
    const ring = await filed('A ring of guards stood in the yard.');
    expect(ring).toEqual([]);
  });
});
