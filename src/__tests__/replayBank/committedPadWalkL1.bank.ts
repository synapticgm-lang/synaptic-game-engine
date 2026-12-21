/**
 * Queue l job l1 — the committed-pad real-prose walk must give the opening page the real opening writer.
 * The k3 and k6 temporary harnesses passed no liveOpeningWriter, so writeLiveOpening used the vitest mock.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { openingInstanceOf } from '../../game/openingInstance';
import { openingWriterFacing } from '../../game/openingRequest';
import { paintLiveOpeningPage } from '../../game/resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { committedPadHostOptions, committedPadNewGame, committedPadOpeningWriter } from './committedPadWalk.bank';
import type { Settings } from '../../game/types';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

describe('l1 committed-pad opening writer', () => {
  it('with the real-writer flag on, the opening writer handed to the host is callOpeningGm, not the mock', async () => {
    const { callOpeningGm } = await import('../../game/aiService');
    const { mockLiveOpeningStructuredReply } = await import('../../game/liveOpening');
    const writer = committedPadOpeningWriter(true);
    expect(writer).toBe(callOpeningGm);
    expect(writer).not.toBe(mockLiveOpeningStructuredReply);
    const opts = committedPadHostOptions(true);
    expect(opts.liveOpeningWriter).toBe(callOpeningGm);
  });
});

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

describe('l1 writer notes stay off the opening page', () => {
  beforeAll(() => {
    installNodeShims();
    enableAutoplayTestLab('free');
  });

  for (const c of [
    { mode: 'litrpg' as const, bibleId: 'summoned-pact', seed: 56000 },
    { mode: 'rpg' as const, bibleId: 'salt-road-heist', seed: 56001 },
    { mode: 'dnd' as const, bibleId: 'cursed-keep', seed: 56002 },
  ]) {
    it(`${c.mode}: the how and pressing facts are writer notes, and the page keeps the writer's own prose`, async () => {
      let state = await committedPadNewGame(c);
      const before = openingInstanceOf(state);
      const notes = openingWriterFacing(state) ?? '';
      const written = 'The writer returned this sentence for the opening page.';
      const writer = async () => JSON.stringify({
        prose: written,
        options: [],
        journalTitle: 'Opening',
      });
      if (c.mode === 'rpg') {
        state = await resolveTurnHeadless(state, settings(), ORIGIN_QUICK_START_CHIP, { dryRun: false, liveOpeningWriter: writer });
      } else {
        const painted = await paintLiveOpeningPage(state, settings(), writer);
        expect(painted.failed).toBe(false);
        state = painted.state;
      }
      const inst = before ?? openingInstanceOf(state);
      const gm = [...(state.log ?? [])].reverse().find((e) => e.role === 'gm');
      const page = gm?.content ?? '';
      expect(page).toContain(written);
      const privateFacts = [inst?.how, inst?.pressing].filter((v): v is string => !!v && v.trim().length > 0);
      expect(privateFacts.length).toBeGreaterThan(0);
      for (const fact of privateFacts) {
        expect(page).not.toContain(fact.trim());
      }
      expect(notes.length).toBeGreaterThan(0);
      for (const fact of privateFacts) expect(notes).toContain(fact.trim());
    });
  }
});
