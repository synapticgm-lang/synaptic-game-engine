import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FANTASY_MAP_ASSET_IDS, fantasyFloorForRoom, fantasyMapAssetUrl, fantasyRoofForRole } from '../data/fantasyMapAssets';
import { generateTownLayout, plotsForTown } from './townLayoutGenerator';
import { dungeonPropsForRoom, layoutInteriorRoomProps, layoutRoomProps } from './interiorPropLayout';
import { catmullRom, organicCoastPath } from './fantasyCartography';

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
    expect(fantasyFloorForRoom('Taproom')).toBe('floor-boards');
    expect(fantasyFloorForRoom('Kitchen')).toBe('floor-flagstone');
    expect(dungeonPropsForRoom('Last Daylight')).toEqual([]);
    expect(dungeonPropsForRoom('Grave Under the Crossing')).toEqual([]);
    expect(
      layoutInteriorRoomProps(
        { id: 'dg-1', label: 'Last Daylight', x: 0, y: 0, z: 0, w: 4, h: 4, links: [] },
        [],
        { x: 0, y: 0, w: 180, h: 160 },
        false
      )
    ).toEqual([]);
    const interiorSrc = readFileSync(resolve(root, 'src/components/maps/InteriorPlanCanvas.tsx'), 'utf8');
    const modalSrc = readFileSync(resolve(root, 'src/components/DungeonMapModal.tsx'), 'utf8');
    expect(interiorSrc).not.toMatch(/layoutInteriorRoomProps|prop-table|prop-bar|prop-bed|prop-hearth|prop-stairs|FantasyStamp/);
    expect(modalSrc).not.toMatch(/layoutInteriorRoomProps|layoutRoomProps|prop-table|prop-bar|prop-bed|prop-hearth|prop-stairs/);
    expect(interiorSrc).toContain('interior-fantasy-boards');
    expect(interiorSrc).toContain('rgba(42, 28, 14, 0.62)');
  });

  it('town layouts include buildable Empty Plots', () => {
    const town = generateTownLayout({ settlementId: 'lowgate', name: 'Lowgate', kind: 'town', biome: 'town', worldSeed: 'seed-a' });
    expect(plotsForTown(town).length).toBeGreaterThan(0);
    expect(town.streets[0]!.points.length).toBeGreaterThan(2);
  });

  it('keeps town buildings and plots off roads, river, and the compass corner', () => {
    const town = generateTownLayout({
      settlementId: 'preview-town',
      name: 'Greyhollow',
      kind: 'town',
      biome: 'river',
      worldSeed: 'preview-seed',
    });
    const samples = town.streets.flatMap((street) =>
      catmullRom(
        street.points.map(([x, y]) => ({ x, y })),
        12,
        false
      ).map((p) => [p.x, p.y] as [number, number])
    );
    const river = catmullRom(
      (town.river ?? []).map(([x, y]) => ({ x, y })),
      12,
      false
    ).map((p) => [p.x, p.y] as [number, number]);
    const hits = (x: number, y: number, w: number, h: number, pts: Array<[number, number]>, pad: number) =>
      pts.some(([sx, sy]) => sx > x - pad && sx < x + w + pad && sy > y - pad && sy < y + h + pad);
    expect(town.buildings.length).toBeGreaterThan(6);
    for (const b of town.buildings) {
      expect(hits(b.x, b.y, b.footprint.width, b.footprint.height, samples, 11)).toBe(false);
      expect(hits(b.x, b.y, b.footprint.width, b.footprint.height, river, 11)).toBe(false);
      expect(b.x + b.footprint.width > town.width - 34 && b.y + b.footprint.height > town.height - 34).toBe(false);
    }
    for (const plot of plotsForTown(town)) {
      expect(hits(plot.x, plot.y, plot.w, plot.h, samples, 11)).toBe(false);
      expect(hits(plot.x, plot.y, plot.w, plot.h, river, 11)).toBe(false);
    }
    expect(town.river![0]![0]).toBeGreaterThan(6);
    expect(town.river![town.river!.length - 1]![0]).toBeLessThan(town.width - 6);
    const riverPts = catmullRom(
      town.river!.map(([x, y]) => ({ x, y })),
      16,
      false
    );
    const crossings = town.streets.flatMap((street) => {
      const road = catmullRom(
        street.points.map(([x, y]) => ({ x, y })),
        16,
        false
      );
      const hits: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < road.length - 1; i++) {
        for (let r = 0; r < riverPts.length - 1; r++) {
          const a1 = road[i]!;
          const a2 = road[i + 1]!;
          const b1 = riverPts[r]!;
          const b2 = riverPts[r + 1]!;
          const den = (a1.x - a2.x) * (b1.y - b2.y) - (a1.y - a2.y) * (b1.x - b2.x);
          if (Math.abs(den) < 1e-4) continue;
          const t = ((a1.x - b1.x) * (b1.y - b2.y) - (a1.y - b1.y) * (b1.x - b2.x)) / den;
          const u = ((a1.x - b1.x) * (a1.y - a2.y) - (a1.y - b1.y) * (a1.x - a2.x)) / den;
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1) hits.push({ x: a1.x + t * (a2.x - a1.x), y: a1.y + t * (a2.y - a1.y) });
        }
      }
      return hits.map((hit) => ({ id: street.id, ...hit }));
    });
    const unique = crossings.filter((hit, i, all) => all.findIndex((other) => Math.hypot(other.x - hit.x, other.y - hit.y) < 8) === i);
    expect(unique.length).toBeGreaterThan(0);
    expect(unique.some((hit) => hit.id === 'cross' || hit.id === 'main' || hit.id.startsWith('street-'))).toBe(true);
  });

  it('places hearths on a wall and draws a smooth organic coast', () => {
    const hearth = layoutRoomProps(
      { x: 0, y: 0, w: 180, h: 160, label: 'Hearth' },
      [{ side: 'bottom', t: 0.5 }],
      { top: true, right: false, bottom: false, left: true }
    ).find((p) => p.id === 'prop-hearth');
    expect(hearth).toBeTruthy();
    expect(hearth!.x <= 12 || hearth!.y <= 12 || hearth!.x + hearth!.w >= 168 || hearth!.y + hearth!.h >= 148).toBe(true);
    const bottomFire = layoutRoomProps(
      { x: 0, y: 0, w: 180, h: 160, label: 'Hearth' },
      [{ side: 'left', t: 0.5 }],
      { top: false, right: false, bottom: true, left: false }
    ).find((p) => p.id === 'prop-hearth');
    expect(bottomFire).toBeTruthy();
    expect(bottomFire!.w).toBeGreaterThan(bottomFire!.h);
    expect(bottomFire!.rotate).toBe(180);
    expect(bottomFire!.y + bottomFire!.h).toBeGreaterThan(158);
    const kitchenProps = layoutRoomProps(
      { x: 0, y: 0, w: 180, h: 160, label: 'Kitchen' },
      [{ side: 'left', t: 0.5 }],
      { top: false, right: true, bottom: true, left: false }
    );
    expect(kitchenProps.some((p) => p.id === 'prop-hearth')).toBe(false);
    const topFire = layoutRoomProps(
      { x: 0, y: 0, w: 180, h: 160, label: 'Hearth' },
      [{ side: 'bottom', t: 0.5 }],
      { top: true, right: false, bottom: false, left: false }
    ).find((p) => p.id === 'prop-hearth');
    expect(topFire).toBeTruthy();
    expect(topFire!.w).toBeGreaterThan(topFire!.h);
    expect(topFire!.rotate).toBe(0);
    expect(topFire!.y).toBeLessThan(20);
    const taproom = layoutRoomProps(
      { x: 0, y: 0, w: 220, h: 200, label: 'Taproom' },
      [{ side: 'left', t: 0.4 }],
      { top: true, right: false, bottom: true, left: false }
    );
    const bar = taproom.find((p) => p.id === 'prop-bar');
    expect(bar).toBeTruthy();
    expect(taproom.some((p) => p.id === 'prop-hearth')).toBe(false);
    expect(bar!.x).toBeLessThan(24);
    expect(bar!.y).toBeLessThan(8);
    expect(bar!.rotate).toBe(180);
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
