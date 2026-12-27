import React, { useMemo } from 'react';
import { instantiateWorldAtlas } from '@/game/worldAtlas';
import { getWorldOutlineById } from '@/data/worldOutlines';
import { worldMapLayout } from '@/game/worldMapLayout';
import { generateTownLayout } from '@/game/townLayoutGenerator';
import { instantiateBlueprint } from '@/game/interiorLayoutLibrary';
import { MAP_SKIN_PALETTE, selectMapSkin } from '@/game/mapSkin';
import { WorldMapCanvas } from './maps/WorldMapCanvas';
import { TownMapCanvas } from './maps/TownMapCanvas';
import { InteriorPlanCanvas } from './maps/InteriorPlanCanvas';

/** Deterministic screenshot surface for genre-adaptive maps. Query: ?mapPreview=fantasy-world|fantasy-town|fantasy-interior|scifi */
export const MapPreviewPage: React.FC = () => {
  const kind = new URLSearchParams(window.location.search).get('mapPreview') ?? 'fantasy-world';
  const fantasyOutline = getWorldOutlineById('crescent-isles')!;
  const scifiOutline = getWorldOutlineById('star-lanes')!;
  const fantasyAtlas = instantiateWorldAtlas(fantasyOutline);
  fantasyAtlas.regions = fantasyAtlas.regions.map((r, i) => ({ ...r, revealed: i < 4 }));
  const scifiAtlas = instantiateWorldAtlas(scifiOutline);
  scifiAtlas.regions = scifiAtlas.regions.map((r, i) => ({ ...r, revealed: i < 4 }));
  const fantasyLayout = worldMapLayout(fantasyAtlas)!;
  const scifiLayout = worldMapLayout(scifiAtlas)!;
  const town = useMemo(
    () =>
      generateTownLayout({
        settlementId: 'preview-town',
        name: 'Greyhollow',
        kind: 'town',
        biome: 'forest',
        worldSeed: 'preview-seed',
      }),
    []
  );
  const interior = instantiateBlueprint({ familyId: 'inn-tavern', variant: 0, transform: 'none' });
  const ship = instantiateBlueprint({ familyId: 'large-ship', variant: 0, transform: 'none' });
  const skin = selectMapSkin({
    bibleId: kind.startsWith('scifi') ? 'driftwake-crew' : kind.startsWith('gothic') ? 'static-house' : 'fabled-legacy',
    outlineId: kind.startsWith('scifi') ? 'star-lanes' : 'crescent-isles',
  });

  return (
    <div
      className="flex h-[100dvh] w-full flex-col"
      data-testid="map-preview"
      data-preview={kind}
      style={{ background: MAP_SKIN_PALETTE[skin].background, color: MAP_SKIN_PALETTE[skin].label, fontFamily: MAP_SKIN_PALETTE[skin].font }}
    >
      <div className="border-b border-black/10 px-4 py-2 text-sm uppercase tracking-wide">{kind}</div>
      <div className="min-h-0 flex-1">
        {kind === 'fantasy-world' && (
          <WorldMapCanvas layout={fantasyLayout} skin="fantasy" view={{ x: 0, y: 0, k: 1 }} picked={null} onPick={() => undefined} />
        )}
        {kind === 'fantasy-town' && <TownMapCanvas town={town} skin="fantasy" />}
        {kind === 'fantasy-interior' && <InteriorPlanCanvas rooms={interior} skin="fantasy" visitedIds={interior.map((r) => r.id)} />}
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
