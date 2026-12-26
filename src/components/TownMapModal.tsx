import React from 'react';
import type { TownLayout } from '@/game/townLayoutGenerator';
import type { MapSkinId } from '@/game/mapSkin';
import { TownMapCanvas } from './maps/TownMapCanvas';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  town: TownLayout | null;
  skin: MapSkinId;
}

export const TownMapModal: React.FC<Props> = ({ isOpen, onClose, town, skin }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/80 sm:items-center sm:p-4" data-testid="town-map">
      <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-black sm:h-[min(85vh,100dvh)] sm:max-w-4xl sm:rounded-xl">
        <div className="flex items-center justify-between px-4 py-3 text-slate-100">
          <h2 className="text-lg font-bold uppercase tracking-wide">{town?.name ?? 'Town Map'}</h2>
          <button onClick={onClose} aria-label="Close town map" className="h-11 w-11">X</button>
        </div>
        <div className="min-h-0 flex-1">{town ? <TownMapCanvas town={town} skin={skin} /> : <p className="p-6 text-slate-400">No town layout yet.</p>}</div>
      </div>
    </div>
  );
};
