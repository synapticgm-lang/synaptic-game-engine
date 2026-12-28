import { describe, expect, it } from 'vitest';
import { getWorldOutlineById } from '@/data/worldOutlines';
import { instantiateWorldAtlas } from './worldAtlas';
import { generateWorldGeography } from './azgaarWorld';

describe('azgaar world generation', () => {
  it('generates a coastline, downhill rivers, and stable anchors', async () => {
    const atlas = instantiateWorldAtlas(getWorldOutlineById('crescent-isles')!);
    const geography = await generateWorldGeography(atlas, 'preview-seed');
    expect(geography.source).toBe('azgaar');
    expect(geography.coasts[0]!.length).toBeGreaterThan(12);
    expect(geography.rivers.length).toBeGreaterThan(0);
    const coast = geography.coasts[0]!;
    const xs = coast.map((p) => p.x);
    const ys = coast.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(900);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(900);
    expect(Object.keys(geography.regionAnchors)).toHaveLength(atlas.regions.length);
    const again = await generateWorldGeography(atlas, 'preview-seed');
    expect(again.coasts[0]).toEqual(geography.coasts[0]);
  }, 30000);
});
