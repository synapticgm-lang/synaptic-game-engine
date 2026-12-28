import React from 'react';
import type { TownLayout } from '@/game/townLayoutGenerator';
import type { MapSkinId } from '@/game/mapSkin';
import type { GameState } from '@/game/types';
import { TownMapCanvas } from './maps/TownMapCanvas';
import { MapMarkerToolbar } from './maps/MapMarkerLayer';
import { usePersistedMapMarkers } from './maps/usePersistedMapMarkers';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  town: TownLayout | null;
  skin: MapSkinId;
  gameState?: GameState | null;
  onStateChange?: (state: GameState) => void;
}

export const TownMapModal: React.FC<Props> = ({ isOpen, onClose, town, skin, gameState, onStateChange }) => {
  const markers = usePersistedMapMarkers(gameState, 'town', town?.settlementId ?? 'town', onStateChange);
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/80 sm:items-center sm:p-4" data-testid="town-map">
      <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-black sm:h-[min(85vh,100dvh)] sm:max-w-4xl sm:rounded-xl">
        <div className="flex items-center justify-between px-4 py-3 text-slate-100">
          <h2 className="text-lg font-bold uppercase tracking-wide">{town?.name ?? 'Town Map'}</h2>
          <button onClick={onClose} aria-label="Close town map" className="h-11 w-11">X</button>
        </div>
        <div className="min-h-0 flex-1">
          {town ? (
            <TownMapCanvas
              town={town}
              skin={skin}
              markers={markers.markers}
              selectedMarkerId={markers.selectedId}
              onMarkerPick={markers.pick}
              onMapClick={(point) => {
                if (markers.placing) markers.placeAt(point);
              }}
            />
          ) : (
            <p className="p-6 text-slate-400">No town layout yet.</p>
          )}
        </div>
        {gameState && onStateChange && town && (
          <MapMarkerToolbar
            placing={markers.placing}
            icon={markers.icon}
            label={markers.label}
            selected={markers.selected}
            onTogglePlace={() => markers.setPlacing((v) => !v)}
            onIcon={markers.setIcon}
            onLabel={markers.setLabel}
            onSave={markers.saveSelected}
            onDelete={markers.deleteSelected}
          />
        )}
      </div>
    </div>
  );
};
