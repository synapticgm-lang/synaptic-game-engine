/**
 * Queue i job i6 — brief 110, the filler-family cap left over from H3.
 * H3 (John, 27 Nov): repeats stay on screen and are ranked lower. No cap removes an option.
 * `enforceFillerFamilyCap` dropped a filler label once its family had been offered twice
 * at the current place. On the live path the opening offers "Search the area"; after one
 * turn at the same place the next pad must still offer it.
 * Live path: paintLiveOpeningPage, resolveTurnHeadless and the committed offered pad.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const OPENING_WRITER = async (s: GameState) => mockLiveOpeningStructuredReply(s);
const HEADLESS = { dryRun: false, liveOpeningWriter: OPENING_WRITER };

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  if (!g.window) g.window = { localStorage: g.localStorage };
}

function settings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

async function opening(bibleId: string, engineMode: 'litrpg' | 'rpg', seed: number): Promise<GameState> {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId,
    characterName: 'Jax',
    seed,
    personality: 'cold-system',
    engineMode,
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  const fresh = { ...attached, openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false } };
  const host = createHeadlessTurnHost(fresh, settings(), HEADLESS);
  const out = await host.paintLiveOpeningPage(fresh, settings());
  expect(out.failed).toBe(false);
  return out.state;
}

function labels(s: GameState): string[] {
  return (s.offeredPad?.chips ?? []).filter((c) => c.kind !== 'system').map((c) => c.label);
}

function searchChip(s: GameState): string | undefined {
  return (s.offeredPad?.chips ?? []).find((c) => c.label === 'Search the area')?.actionId;
}

describe('i6 — a repeated Search-family chip stays on the pad at the same place (H3)', () => {
  beforeAll(() => installNodeShims());
  afterEach(() => {
    vi.restoreAllMocks();
    resetWriterQueue();
  });

  it('LitRPG: Search the area is still offered on the turn after the opening at the same place', async () => {
    resetWriterQueue();
    const opened = await opening('summoned-pact', 'litrpg', 56000);
    const openingSearch = searchChip(opened);
    expect(openingSearch, labels(opened).join(' | ')).toBeTruthy();
    const look = labels(opened).find((l) => /^look around/i.test(l));
    expect(look).toBeTruthy();

    const next = await resolveTurnHeadless(opened, settings(), look!, HEADLESS);
    expect(next.currentLocation).toBe(opened.currentLocation);
    expect(searchChip(next), `pad: ${labels(next).join(' | ')}`).toBe(openingSearch);
    expect(labels(next)).toHaveLength(4);
  });

  it('RPG: Search the area and Look around stay offered after repeated offers at the same place', async () => {
    resetWriterQueue();
    let s = await opening('salt-road-heist', 'rpg', 56001);
    const place = s.currentLocation;
    const openingSearch = searchChip(s);
    expect(openingSearch, labels(s).join(' | ')).toBeTruthy();
    const seen: string[] = [];
    for (const want of [/^look around/i, /^look around/i, /^wait/i, /^look around/i]) {
      const pick = labels(s).find((l) => want.test(l)) ?? labels(s).find((l) => /^wait/i.test(l))!;
      s = await resolveTurnHeadless(s, settings(), pick, HEADLESS);
      seen.push(`picked ${pick} @ ${s.currentLocation}: ${labels(s).join(' | ')}`);
      expect(s.currentLocation).toBe(place);
      expect(searchChip(s), seen.join('\n')).toBe(openingSearch);
      expect(labels(s)).toHaveLength(4);
    }
  });
});
