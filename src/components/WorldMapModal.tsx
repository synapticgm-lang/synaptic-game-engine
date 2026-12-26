import React, { useRef, useState } from 'react';
import type { WorldMapLayout } from '@/game/worldMapLayout';
import type { MapSkinId } from '@/game/mapSkin';
import { WorldMapCanvas } from './maps/WorldMapCanvas';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  layout: WorldMapLayout | null;
  title?: string;
  skin?: MapSkinId;
  onOpenTown?: (settlementId: string) => void;
}

/** World map: genre-skinned SVG. Pan with a drag, zoom with the wheel or two fingers. */
export const WorldMapModal: React.FC<Props> = ({ isOpen, onClose, layout, title, skin = 'fantasy', onOpenTown }) => {
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [picked, setPicked] = useState<string | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  if (!isOpen) return null;
  const zoom = (f: number) => setView((v) => ({ ...v, k: Math.min(4, Math.max(0.5, v.k * f)) }));
  const onDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinch.current) zoom(d / pinch.current);
      pinch.current = d;
      return;
    }
    setView((v) => ({ ...v, x: v.x + (e.clientX - prev.x) / v.k, y: v.y + (e.clientY - prev.y) / v.k }));
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const pickedNode = layout?.settlements.find((s) => s.id === picked) ?? layout?.regions.find((r) => r.id === picked);
  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4" data-testid="world-map">
      <div className="sgm-turn-frame sgm-info-panel relative flex h-[100dvh] w-full flex-col overflow-hidden shadow-2xl sm:h-[min(85vh,100dvh)] sm:max-w-4xl sm:rounded-xl">
        <div className="flex items-center justify-between border-b border-slate-800/80 bg-black/20 px-4 py-3">
          <h2 className="sgm-info-heading text-lg font-bold uppercase tracking-wide">{title ?? 'World Map'}</h2>
          <div className="flex items-center gap-2">
            <button onClick={() => zoom(1.25)} aria-label="Zoom in" className="h-11 w-11 rounded border border-slate-700 text-slate-200">+</button>
            <button onClick={() => zoom(0.8)} aria-label="Zoom out" className="h-11 w-11 rounded border border-slate-700 text-slate-200">-</button>
            <button onClick={onClose} aria-label="Close map" className="h-11 w-11 rounded text-slate-400 hover:text-white">X</button>
          </div>
        </div>
        {!layout ? (
          <p className="p-6 text-sm text-slate-400">This story has no world map.</p>
        ) : (
          <div
            className="flex min-h-0 flex-1"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onWheel={(e) => zoom(e.deltaY < 0 ? 1.1 : 0.9)}
          >
            <WorldMapCanvas
              layout={layout}
              skin={skin}
              view={view}
              picked={picked}
              onPick={(id) => {
                setPicked(id);
                if (layout.settlements.some((s) => s.id === id)) onOpenTown?.(id);
              }}
            />
          </div>
        )}
        {pickedNode && (
          <div className="border-t border-slate-800 bg-black/30 px-4 py-2 text-sm text-slate-200">{pickedNode.name}</div>
        )}
      </div>
    </div>
  );
};
