import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FANTASY_MAP_ASSET_IDS, fantasyFloorForRoom, fantasyMapAssetUrl, fantasyRoofForRole } from '../data/fantasyMapAssets';
import { generateTownLayout, plotsForTown } from './townLayoutGenerator';
import { fantasyPropsForRoom, layoutRoomProps } from './interiorPropLayout';
import { organicCoastPath } from './fantasyCartography';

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
    expect(fantasyPropsForRoom('Tavern Door')).toEqual([]);
    expect(fantasyPropsForRoom('Cellar Trapdoor')).toContain('prop-barrels');
    expect(fantasyPropsForRoom('Cellar Trapdoor')).not.toContain('prop-table');
  });

  it('town layouts include buildable Empty Plots', () => {
    const town = generateTownLayout({ settlementId: 'lowgate', name: 'Lowgate', kind: 'town', biome: 'town', worldSeed: 'seed-a' });
    expect(plotsForTown(town).length).toBeGreaterThan(0);
    expect(town.streets[0]!.points.length).toBeGreaterThan(2);
  });

  it('places hearths on a wall and draws a smooth organic coast', () => {
    const hearth = layoutRoomProps(
      { x: 0, y: 0, w: 180, h: 160, label: 'Taproom' },
      [{ side: 'bottom', t: 0.5 }],
      { top: true, right: false, bottom: false, left: true }
    ).find((p) => p.id === 'prop-hearth');
    expect(hearth).toBeTruthy();
    expect(hearth!.x <= 12 || hearth!.y <= 12 || hearth!.x + hearth!.w >= 168 || hearth!.y + hearth!.h >= 148).toBe(true);
    const taproom = layoutRoomProps(
      { x: 0, y: 0, w: 220, h: 200, label: 'Taproom' },
      [{ side: 'left', t: 0.4 }],
      { top: true, right: false, bottom: true, left: false }
    );
    const bar = taproom.find((p) => p.id === 'prop-bar');
    const fire = taproom.find((p) => p.id === 'prop-hearth');
    expect(bar && fire).toBeTruthy();
    expect(fire!.x + fire!.w < bar!.x + 8 || bar!.x + bar!.w < fire!.x + 8 || fire!.y + fire!.h < bar!.y + 8 || bar!.y + bar!.h < fire!.y + 8).toBe(true);
    const coast = organicCoastPath(
      [
        { x: 300, y: 300 },
        { x: 700, y: 320 },
        { x: 500, y: 680 },
      ],
      1000,
      1000
    );
    expect(coast.startsWith('M ')).toBe(true);
    expect(coast.split('L').length).toBeGreaterThan(80);
  });
});
