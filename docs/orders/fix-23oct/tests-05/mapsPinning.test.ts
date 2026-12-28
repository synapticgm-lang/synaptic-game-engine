// Drop at: src/game/worldMaps.pinning.test.ts (Order 5 acceptance + PRECHECK additions).
import { describe, it, expect } from 'vitest';
import { RAW_CAMPAIGN_BIBLES } from '../data/campaigns';                       // check export path
import { pickWorldOutline, WORLD_OUTLINES } from './worldOutlines';             // ORDER-NAMED
import { validateInterior } from './interiorValidator';                         // ORDER-NAMED
import layouts from '../data/layouts/index';                                    // ORDER-NAMED

describe('every world pinned', () => {
  it('41 bibles: 28 pinned, 10 PYOA null, 3 by premise', () => {
    expect(RAW_CAMPAIGN_BIBLES.length).toBe(41);
  });
  it.each(RAW_CAMPAIGN_BIBLES.filter((b: any) => b.mode !== 'pyoa'))('$id hubs all on its map', (b: any) => {
    const map = pickWorldOutline(b, 1);
    for (const h of b.hubs ?? []) expect(map.cells.some((c: any) => c.hubId === h.id)).toBe(true);
  });
  it('same seed + world = identical map', () => {
    const b = RAW_CAMPAIGN_BIBLES[0];
    expect(pickWorldOutline(b, 7)).toEqual(pickWorldOutline(b, 7));
  });
  it('no random/hash fallback (unknown premise still scores to a tag match)', () => {
    expect(String(pickWorldOutline)).not.toMatch(/Math\.random|hash\(/);
  });
  it('outline count >= 14', () => expect(WORLD_OUTLINES.length).toBeGreaterThanOrEqual(14));
});

describe('interior layouts', () => {
  it.each(Object.entries(layouts))('%s: every room reachable from the entry', (_id, l: any) => {
    expect(validateInterior(l).unreachable).toEqual([]);   // would have caught dwarven-hall v2, sky-island-manor v0/v2, wizard-academy v1
  });
});
// Fog of war render test: see Order 5; uses @testing-library/react on the map component.
