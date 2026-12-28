import React, { useEffect, useMemo, useState } from 'react';
import { instantiateWorldAtlas } from '@/game/worldAtlas';
import { getWorldOutlineById } from '@/data/worldOutlines';
import { worldMapLayout } from '@/game/worldMapLayout';
import { generateTownLayout } from '@/game/townLayoutGenerator';
import { instantiateBlueprint } from '@/game/interiorLayoutLibrary';
import { MAP_SKIN_PALETTE, selectMapSkin } from '@/game/mapSkin';
import { WorldMapCanvas } from './maps/WorldMapCanvas';
import { TownMapCanvas } from './maps/TownMapCanvas';
import { InteriorPlanCanvas } from './maps/InteriorPlanCanvas';
import { generateWorldGeography } from '@/game/azgaarWorld';
import { dungeonRoomsFromPlan, generateBetterDungeonPlan } from '@/game/betterDungeons';
import type { WorldAtlasState } from '@/game/types';
import type { PlayerMapMarker } from '@/game/mapMarkers';

const PREVIEW_MARKERS: PlayerMapMarker[] = [
  { id: 'preview-flag', level: 'world', scopeId: 'world', x: 500, y: 700, icon: 'flag', label: 'Camp road' },
  { id: 'preview-skull', level: 'world', scopeId: 'world', x: 300, y: 430, icon: 'skull', label: 'Danger' },
  { id: 'preview-star', level: 'world', scopeId: 'world', x: 640, y: 640, icon: 'star', label: 'Cache' },
];

/** Deterministic screenshot surface for genre-adaptive maps. Query: ?mapPreview=fantasy-world|fantasy-town|fantasy-interior|fantasy-dungeon|scifi */
export const MapPreviewPage: React.FC = () => {
  const kind = new URLSearchParams(window.location.search).get('mapPreview') ?? 'fantasy-world';
  const fantasyOutline = getWorldOutlineById('crescent-isles')!;
  const scifiOutline = getWorldOutlineById('star-lanes')!;
  const [fantasyAtlas, setFantasyAtlas] = useState<WorldAtlasState>(() => {
    const atlas = instantiateWorldAtlas(fantasyOutline);
    atlas.regions = atlas.regions.map((r, i) => ({ ...r, revealed: i < 4 }));
    return atlas;
  });
  const [scifiAtlas, setScifiAtlas] = useState<WorldAtlasState>(() => {
    const atlas = instantiateWorldAtlas(scifiOutline);
    atlas.regions = atlas.regions.map((r, i) => ({ ...r, revealed: i < 4 }));
    return atlas;
  });
  useEffect(() => {
    let live = true;
    void generateWorldGeography(fantasyAtlas, 'preview-seed').then((geography) => {
      if (!live) return;
      setFantasyAtlas((atlas) => (atlas.geography ? atlas : { ...atlas, geography }));
    });
    void generateWorldGeography(scifiAtlas, 'preview-seed').then((geography) => {
      if (!live) return;
      setScifiAtlas((atlas) => (atlas.geography ? atlas : { ...atlas, geography }));
    });
    return () => {
      live = false;
    };
  }, []);
  const fantasyLayout = worldMapLayout(fantasyAtlas)!;
  const scifiLayout = worldMapLayout(scifiAtlas)!;
  const town = useMemo(
    () =>
      generateTownLayout({
        settlementId: 'preview-town',
        name: 'Greyhollow',
        kind: 'town',
        biome: 'river',
        worldSeed: 'preview-seed',
      }),
    []
  );
  const interior = instantiateBlueprint({ familyId: 'inn-tavern', variant: 0, transform: 'none' });
  const ship = instantiateBlueprint({ familyId: 'large-ship', variant: 0, transform: 'none' });
  const dungeon = useMemo(() => generateBetterDungeonPlan('preview-seed', 'Ash Crypt', 8), []);
  const dungeonRooms = dungeonRoomsFromPlan(dungeon);
  const skin = selectMapSkin({
    bibleId: kind.startsWith('scifi') ? 'driftwake-crew' : kind.startsWith('gothic') ? 'static-house' : 'fabled-legacy',
    outlineId: kind.startsWith('scifi') ? 'star-lanes' : 'crescent-isles',
  });

  return (
    <div
      className="flex h-[100dvh] w-full flex-col"
      data-testid="map-preview"
      data-preview={kind}
      data-geography={fantasyAtlas.geography ? 'ready' : 'pending'}
      style={{ background: MAP_SKIN_PALETTE[skin].background, color: MAP_SKIN_PALETTE[skin].label, fontFamily: MAP_SKIN_PALETTE[skin].font }}
    >
      <div className="border-b border-black/10 px-4 py-2 text-sm uppercase tracking-wide">{kind}</div>
      <div className="min-h-0 flex-1">
        {kind === 'fantasy-world' && (
          <WorldMapCanvas layout={fantasyLayout} skin="fantasy" view={{ x: 0, y: 0, k: 1 }} picked={null} onPick={() => undefined} markers={PREVIEW_MARKERS} />
        )}
        {kind === 'fantasy-town' && <TownMapCanvas town={town} skin="fantasy" />}
        {kind === 'fantasy-interior' && <InteriorPlanCanvas rooms={interior} skin="fantasy" visitedIds={interior.map((r) => r.id)} />}
        {kind === 'fantasy-dungeon' && (
          <InteriorPlanCanvas
            rooms={dungeonRooms}
            skin="fantasy"
            building={false}
            corridors={dungeon.corridors}
            visitedIds={dungeonRooms.filter((r) => r.entry || r.id === 'dg-room-1').map((r) => r.id)}
          />
        )}
        {kind === 'scifi' && (
          <WorldMapCanvas layout={scifiLayout} skin="scifi" view={{ x: 0, y: 0, k: 1 }} picked={null} onPick={() => undefined} />
        )}
        {kind === 'scifi-interior' && <InteriorPlanCanvas rooms={ship} skin="scifi" ship />}
        {kind === 'modern' && (
          <WorldMapCanvas layout={fantasyLayout} skin="modern" view={{ x: 0, y: 0, k: 1 }} picked={null} onPick={() => undefined} />
        )}
        {kind === 'gothic' && (
          <WorldMapCanvas layout={fantasyLayout} skin={skin} view={{ x: 0, y: 0, k: 1 }} picked={null} onPick={() => undefined} />
        )}
      </div>
    </div>
  );
};
