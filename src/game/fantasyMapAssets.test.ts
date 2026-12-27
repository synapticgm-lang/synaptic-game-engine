import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FANTASY_MAP_ASSET_IDS, fantasyFloorForRoom, fantasyMapAssetUrl, fantasyRoofForRole } from '../data/fantasyMapAssets';
import { generateTownLayout, plotsForTown } from './townLayoutGenerator';
import { fantasyPropsForRoom } from '../components/maps/InteriorPlanCanvas';

const root = resolve(__dirname, '../..');
const assetDir = resolve(root, 'public/assets/maps/fantasy');

describe('fantasy map art pack', () => {
  it('ships every typed asset as a webp under public/assets/maps/fantasy', () => {
    const manifest = JSON.parse(readFileSync(resolve(assetDir, 'manifest.json'), 'utf8')) as {
      assets: Record<string, { file: string }>;
    };
    expect(Object.keys(manifest.assets).sort()).toEqual([...FANTASY_MAP_ASSET_IDS].sort());
    for (const id of FANTASY_MAP_ASSET_IDS) {
      expect(fantasyMapAssetUrl(id)).toBe(`/assets/maps/fantasy/${id}.webp`);
      expect(existsSync(resolve(assetDir, `${id}.webp`))).toBe(true);
    }
  });

  it('maps building roles and rooms onto the approved stamps', () => {
    expect(fantasyRoofForRole('inn')).toBe('roof-tavern');
    expect(fantasyRoofForRole('smithy')).toBe('roof-blacksmith');
    expect(fantasyRoofForRole('temple')).toBe('roof-temple');
    expect(fantasyFloorForRoom('Common Room')).toBe('floor-boards');
    expect(fantasyFloorForRoom('Kitchen')).toBe('floor-flagstone');
    expect(fantasyPropsForRoom('Guest Room')).toContain('prop-bed');
    expect(fantasyPropsForRoom('Stair')).toContain('prop-stairs');
  });

  it('town layouts include buildable Empty Plots', () => {
    const town = generateTownLayout({ settlementId: 'lowgate', name: 'Lowgate', kind: 'town', biome: 'town', worldSeed: 'seed-a' });
    expect(plotsForTown(town).length).toBeGreaterThan(0);
    expect(town.streets[0]!.points.length).toBeGreaterThan(2);
  });
});
