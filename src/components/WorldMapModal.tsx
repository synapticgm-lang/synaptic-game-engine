import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { WorldMapLayout } from '@/game/worldMapLayout';
import {
  curvedRoadPath,
  fitWorldMapViewBox,
  landmarkIconKind,
  layoutWorldMapLabels,
  readDocumentCartographyMode,
  settlementHasQuestMarker,
  type LandmarkIconKind,
  type MapCartographyMode,
  type MapViewBox,
  type WorldMapPlaceFacts,
} from '@/game/mapVisualLayout';
import { useModalShell } from './useModalShell';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  layout: WorldMapLayout | null;
  title?: string;
  outlineId?: string;
  placeFacts?: Record<string, WorldMapPlaceFacts>;
}

const BIOME_WASH: Record<string, string> = {
  forest: '#3f6b45',
  farm: '#8a9a3e',
  coast: '#3d7a8c',
  shore: '#3d7a8c',
  desert: '#b45309',
  mountain: '#6b6258',
  swamp: '#4d6a38',
  wetland: '#4d6a38',
  tundra: '#8aa4b5',
  city: '#7a6a52',
  ruin: '#6a5878',
  plains: '#7d8a45',
  hills: '#7a7264',
  river: '#3d6f86',
  mine: '#5c5348',
  town: '#8a7350',
  trade: '#8a7048',
  urban: '#4a6278',
  park: '#3f6b45',
};

function washFor(biome: string, mode: MapCartographyMode): string {
  if (mode === 'holo') return 'color-mix(in srgb, var(--sgm-accent, #22d3ee) 28%, #08202a)';
  return BIOME_WASH[biome?.toLowerCase()] ?? (mode === 'slate' ? '#4a433c' : '#7d8a52');
}

function LandmarkIcon({
  kind,
  x,
  y,
  faded,
  selected,
  mode,
}: {
  kind: LandmarkIconKind;
  x: number;
  y: number;
  faded: boolean;
  selected: boolean;
  mode: MapCartographyMode;
}) {
  const ink = mode === 'holo' ? '#d7fbff' : mode === 'slate' ? '#efe4c8' : '#2a2118';
  const fill = faded
    ? (mode === 'holo' ? '#1b3a46' : '#8a8174')
    : (mode === 'holo' ? '#0e7490' : mode === 'slate' ? '#c4b08a' : '#f3e6c4');
  const stroke = selected ? 'var(--sgm-map-here, #d97706)' : ink;
  const op = faded ? 0.55 : 1;
  const t = `translate(${x} ${y})`;
  const common = { fill, stroke, strokeWidth: 1.4, opacity: op };
  switch (kind) {
    case 'city':
      return (
        <g transform={t} {...common}>
          <rect x={-9} y={-4} width={18} height={12} rx={1} />
          <path d="M-9 -4 L-9 -10 L-5 -10 L-5 -7 L-1 -7 L-1 -10 L3 -10 L3 -7 L7 -7 L7 -10 L9 -10 L9 -4" />
        </g>
      );
    case 'fort':
      return (
        <g transform={t} {...common}>
          <rect x={-10} y={-3} width={20} height={11} />
          <path d="M-10 -3 V-9 H-6 V-6 H-2 V-9 H2 V-6 H6 V-9 H10 V-3" />
        </g>
      );
    case 'ruin':
      return (
        <g transform={t} fill="none" stroke={stroke} strokeWidth={1.6} opacity={op}>
          <path d="M-8 8 V-2 Q0 -12 8 -2 V8" />
          <path d="M-4 8 V1 Q0 -4 4 1 V8" />
        </g>
      );
    case 'tavern':
      return (
        <g transform={t} {...common}>
          <path d="M-6 -6 H5 V6 H-6 Z" />
          <path d="M5 -3 H8 Q10 -3 10 0 Q10 3 8 3 H5" fill="none" />
        </g>
      );
    case 'smithy':
      return (
        <g transform={t} {...common}>
          <path d="M-8 4 H8 L5 8 H-5 Z" />
          <rect x={-3} y={-8} width={6} height={10} />
        </g>
      );
    case 'well':
      return (
        <g transform={t} {...common}>
          <ellipse cx={0} cy={3} rx={8} ry={4} />
          <path d="M-8 3 V-2 Q0 -7 8 -2 V3" fill="none" />
        </g>
      );
    case 'camp':
      return (
        <g transform={t} {...common}>
          <path d="M0 -9 L9 8 H-9 Z" />
        </g>
      );
    case 'dungeon':
      return (
        <g transform={t} {...common}>
          <path d="M-8 8 V-1 Q0 -11 8 -1 V8 Z" />
          <rect x={-3} y={1} width={6} height={7} fill={ink} />
        </g>
      );
    case 'shore':
      return (
        <g transform={t} fill="none" stroke={stroke} strokeWidth={1.6} opacity={op}>
          <path d="M-9 2 Q-4 -3 0 2 T9 2" />
          <path d="M-9 6 Q-4 1 0 6 T9 6" />
        </g>
      );
    case 'district':
      return (
        <g transform={t} {...common}>
          <polygon points="0,-9 8,-4.5 8,4.5 0,9 -8,4.5 -8,-4.5" />
        </g>
      );
    case 'village':
      return (
        <g transform={t} {...common}>
          <path d="M-8 7 V0 L-3 -6 L2 0 V7 Z" />
          <path d="M1 7 V1 L6 -4 L10 1 V7 Z" />
        </g>
      );
    case 'town':
      return (
        <g transform={t} {...common}>
          <path d="M-9 8 V-1 L-4 -7 L1 -1 V8 Z" />
          <path d="M0 8 V0 L6 -6 L11 0 V8 Z" />
        </g>
      );
    default: {
      const _never: never = kind;
      return _never;
    }
  }
}

function CompassRose({ x, y, mode }: { x: number; y: number; mode: MapCartographyMode }) {
  const ink = mode === 'holo' ? 'var(--sgm-accent, #67e8f9)' : 'var(--sgm-map-gold, #c9a227)';
  const face = mode === 'holo' ? 'rgba(4, 18, 28, 0.72)' : 'rgba(42, 33, 24, 0.55)';
  return (
    <g transform={`translate(${x}, ${y})`} aria-hidden>
      <circle cx="0" cy="0" r="26" fill={face} stroke={ink} strokeWidth="1.4" />
      <circle cx="0" cy="0" r="18" fill="none" stroke={ink} strokeWidth="0.6" opacity="0.7" />
      <polygon points="0,-16 4.5,-2 0,0 -4.5,-2" fill={ink} />
      <polygon points="0,16 4.5,2 0,0 -4.5,2" fill={mode === 'holo' ? '#155e75' : '#5c4a32'} />
      <polygon points="16,0 2,4.5 0,0 2,-4.5" fill={mode === 'holo' ? '#67e8f9' : '#e8d5a3'} opacity="0.85" />
      <polygon points="-16,0 -2,4.5 0,0 -2,-4.5" fill={mode === 'holo' ? '#155e75' : '#5c4a32'} />
      <text x="0" y="-30" textAnchor="middle" fill={ink} fontSize="10" fontFamily="var(--sgm-font-story, Cinzel, serif)">
        N
      </text>
    </g>
  );
}

function YouAreHereToken({ x, y, mode }: { x: number; y: number; mode: MapCartographyMode }) {
  const ring = mode === 'holo' ? '#67e8f9' : '#f43f5e';
  return (
    <g data-testid="world-map-marker" className="sgm-map-you-pulse">
      <circle cx={x} cy={y} r={16} fill="none" stroke={ring} strokeWidth={3} />
      <circle cx={x} cy={y} r={6} fill={ring} />
      <polygon points={`${x},${y - 20} ${x + 6},${y - 8} ${x - 6},${y - 8}`} fill={ring} />
    </g>
  );
}

function defaultViewBox(layout: WorldMapLayout | null): MapViewBox {
  if (!layout) return { x: 0, y: 0, width: 1000, height: 1000 };
  return fitWorldMapViewBox(layout, layoutWorldMapLabels(layout), { width: 1280, height: 800 });
}

/** World map: illustrated SVG cartography. Pan, zoom, pinch. Read-only (no fast travel in v1). */
export const WorldMapModal: React.FC<Props> = ({ isOpen, onClose, layout, title, outlineId, placeFacts }) => {
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [picked, setPicked] = useState<string | null>(null);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const { shellRef, dialogProps, titleId } = useModalShell({
    onClose,
    open: isOpen,
    titleId: 'world-map-title',
  });

  const labels = useMemo(() => (layout ? layoutWorldMapLabels(layout) : []), [layout]);
  const mode = readDocumentCartographyMode(outlineId);
  const fitted = useMemo(
    () => (layout ? fitWorldMapViewBox(layout, labels, frame.width > 0 && frame.height > 0 ? frame : undefined) : defaultViewBox(layout)),
    [layout, labels, frame]
  );

  useLayoutEffect(() => {
    if (!isOpen) return;
    const el = svgRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setFrame({ width: r.width, height: r.height });
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [isOpen, layout]);

  useEffect(() => {
    if (!isOpen) return;
    setView({ x: 0, y: 0, k: 1 });
    setPicked(null);
  }, [isOpen, layout]);

  if (!isOpen) return null;

  const regionName = (id: string) => layout?.regions.find((r) => r.id === id);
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

  const currentId = layout?.settlements.find((s) => layout.marker && s.x === layout.marker.x && s.y === layout.marker.y)?.id
    ?? layout?.regions.find((r) => r.current)?.id
    ?? null;
  const pickedFacts = picked ? placeFacts?.[picked] : undefined;
  const pickedSettlement = layout?.settlements.find((s) => s.id === picked);
  const pickedRegion = layout?.regions.find((r) => r.id === picked);
  const listed = (layout?.settlements ?? []).filter((s) => s.fog === 'visited' || s.fog === 'seen');
  const cx = fitted.x + fitted.width / 2;
  const cy = fitted.y + fitted.height / 2;
  const ink = mode === 'holo' ? '#d7fbff' : mode === 'slate' ? '#efe6d2' : '#2a2118';
  const muted = mode === 'holo' ? '#7dd3fc' : mode === 'slate' ? '#c4b8a0' : '#5c4a32';

  return (
    <div
      ref={shellRef}
      className="fixed inset-0 z-50 flex items-stretch justify-center overflow-x-hidden bg-black/80 backdrop-blur-sm sm:items-center sm:p-2"
      data-testid="world-map"
      {...dialogProps}
    >
      <div className={`sgm-turn-frame sgm-info-panel sgm-world-map-shell sgm-world-map-shell--${mode} relative flex h-[100dvh] w-full max-w-full flex-col overflow-hidden shadow-2xl sm:h-[min(98dvh,100dvh)] sm:max-w-5xl sm:rounded-xl`}>
        <div className="sgm-world-map-header flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2">
          <div className="min-w-0 flex-1">
            <p className="sgm-world-map-kicker text-[10px] uppercase tracking-[0.18em]">
              {mode === 'holo' ? 'Tactical chart' : 'Illustrated chart'}
            </p>
            <h2 id={titleId} className="sgm-info-heading text-[15px] font-bold uppercase leading-tight tracking-wide sm:text-lg">{title ?? 'World Map'}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => zoom(1.25)} aria-label="Zoom in" className="sgm-world-map-zoom h-11 w-11 rounded border">+</button>
            <button type="button" onClick={() => zoom(0.8)} aria-label="Zoom out" className="sgm-world-map-zoom h-11 w-11 rounded border">-</button>
            <button type="button" onClick={onClose} aria-label="Close map" data-dismiss="" data-modal-initial-focus="" className="sgm-world-map-zoom h-11 w-11 rounded">X</button>
          </div>
        </div>
        {!layout ? (
          <p className="p-6 text-sm text-slate-400">This story has no world map.</p>
        ) : (
          <>
            <div className="relative min-h-0 flex-1">
            <svg
              ref={svgRef}
              className={`sgm-world-map-canvas sgm-world-map-canvas--${mode} absolute inset-0 h-full w-full touch-none select-none`}
              viewBox={`${fitted.x} ${fitted.y} ${fitted.width} ${fitted.height}`}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onWheel={(e) => zoom(e.deltaY < 0 ? 1.1 : 0.9)}
              role="img"
              aria-label={`World map${layout.currentLabel ? `. You are at ${layout.currentLabel}` : ''}`}
            >
              <defs>
                <filter id="sgm-world-map-grain" x="0" y="0" width="100%" height="100%">
                  <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch" result="n" />
                  <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.34  0 0 0 0 0.22  0 0 0 0.28 0" />
                </filter>
                <radialGradient id="sgm-world-map-vignette" cx="50%" cy="45%" r="70%">
                  <stop offset="55%" stopColor="#000" stopOpacity="0" />
                  <stop offset="100%" stopColor="#000" stopOpacity="0.38" />
                </radialGradient>
                {mode === 'holo' && (
                  <pattern id="sgm-world-map-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                    <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(103,232,249,0.18)" strokeWidth="0.8" />
                  </pattern>
                )}
              </defs>
              <rect x={fitted.x} y={fitted.y} width={fitted.width} height={fitted.height} className="sgm-world-map-sea" />
              {mode !== 'holo' && (
                <rect x={fitted.x} y={fitted.y} width={fitted.width} height={fitted.height} filter="url(#sgm-world-map-grain)" opacity="0.35" />
              )}
              {mode === 'holo' && (
                <rect x={fitted.x} y={fitted.y} width={fitted.width} height={fitted.height} fill="url(#sgm-world-map-grid)" />
              )}
              <g transform={`translate(${cx} ${cy}) scale(${view.k}) translate(${-cx + view.x} ${-cy + view.y})`}>
                {layout.regions.filter((r) => r.revealed).map((r) => {
                  const biome = layout.settlements.find((s) => s.regionId === r.id)?.biome ?? '';
                  return (
                    <g key={`terrain-${r.id}`}>
                      <ellipse cx={r.x} cy={r.y + 8} rx={78} ry={58} fill={washFor(biome, mode)} opacity={mode === 'holo' ? 0.28 : 0.42} />
                      <ellipse cx={r.x - 28} cy={r.y + 18} rx={36} ry={22} fill={washFor(biome, mode)} opacity={0.28} />
                      {mode !== 'holo' && (
                        <path
                          d={`M ${r.x - 50} ${r.y + 30} Q ${r.x - 20} ${r.y + 8} ${r.x + 10} ${r.y + 26} T ${r.x + 54} ${r.y + 22}`}
                          fill="none"
                          stroke={muted}
                          strokeWidth={1.1}
                          opacity={0.45}
                        />
                      )}
                    </g>
                  );
                })}
                {layout.roads.map((r) => {
                  const a = regionName(r.from)!;
                  const b = regionName(r.to)!;
                  return (
                    <path
                      key={`${r.from}-${r.to}`}
                      d={curvedRoadPath(a.x, a.y, b.x, b.y)}
                      fill="none"
                      stroke={mode === 'holo' ? 'var(--sgm-accent, #67e8f9)' : muted}
                      strokeWidth={mode === 'holo' ? 2.2 : 3}
                      strokeDasharray={r.known ? undefined : '10 8'}
                      opacity={r.known ? 0.9 : 0.55}
                    />
                  );
                })}
                {(layout.routes ?? []).map((r) => {
                  const a = layout.settlements.find((s) => s.id === r.from);
                  const b = layout.settlements.find((s) => s.id === r.to);
                  if (!a || !b) return null;
                  return (
                    <path
                      key={`route-${r.from}-${r.to}`}
                      d={curvedRoadPath(a.x, a.y, b.x, b.y, 0.12)}
                      fill="none"
                      stroke={mode === 'holo' ? '#67e8f9' : '#2f6f8f'}
                      strokeWidth={2}
                      opacity={0.9}
                    />
                  );
                })}
                {labels.filter((l) => l.kind === 'region').map((l) => (
                  <text
                    key={l.id}
                    x={l.x}
                    y={l.y}
                    textAnchor={l.anchor}
                    fill={muted}
                    fontSize={l.fontSize}
                    letterSpacing="0.16em"
                    fontFamily="var(--sgm-font-story, Cinzel, serif)"
                  >
                    {l.text}
                  </text>
                ))}
                {layout.settlements.map((s) => {
                  const selected = s.id === picked;
                  const icon = landmarkIconKind(s.kind, s.biome);
                  return (
                    <g
                      key={s.id}
                      onClick={() => setPicked(s.id)}
                      data-fog={s.fog}
                      data-current={s.id === currentId ? 'true' : undefined}
                      role="button"
                      tabIndex={0}
                      aria-label={`${s.name}${s.fog === 'visited' ? ', visited' : ', seen'}${s.id === currentId ? ', you are here' : ''}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setPicked(s.id);
                        }
                      }}
                    >
                      <circle cx={s.x} cy={s.y} r={22} fill="transparent" />
                      {selected && (
                        <circle
                          cx={s.x}
                          cy={s.y}
                          r={26}
                          fill="none"
                          stroke="#fde68a"
                          strokeWidth={4.5}
                          data-testid="world-map-selection-ring"
                        />
                      )}
                      <LandmarkIcon kind={icon} x={s.x} y={s.y} faded={s.fog !== 'visited'} selected={selected} mode={mode} />
                      {settlementHasQuestMarker(placeFacts, s.id) && (
                        <polygon
                          points={`${s.x + 12},${s.y - 16} ${s.x + 15},${s.y - 9} ${s.x + 22},${s.y - 9} ${s.x + 16.5},${s.y - 5} ${s.x + 18.5},${s.y + 2} ${s.x + 12},${s.y - 2} ${s.x + 5.5},${s.y + 2} ${s.x + 7.5},${s.y - 5} ${s.x + 2},${s.y - 9} ${s.x + 9},${s.y - 9}`}
                          fill="#facc15"
                          stroke="#854d0e"
                          strokeWidth={0.6}
                        />
                      )}
                    </g>
                  );
                })}
                {labels.filter((l) => l.kind === 'place').map((l) => {
                  const boxX = l.anchor === 'middle' ? l.x - l.w / 2 : l.anchor === 'end' ? l.x - l.w : l.x;
                  const boxY = l.y - l.h + 2;
                  return (
                    <g key={l.id}>
                      <rect
                        x={boxX}
                        y={boxY}
                        width={l.w}
                        height={l.h}
                        rx={7}
                        className="sgm-world-map-pill"
                      />
                      <text
                        x={l.x}
                        y={l.y}
                        textAnchor={l.anchor}
                        fill={ink}
                        fontSize={l.fontSize}
                        fontFamily="var(--sgm-font-ui, Inter, sans-serif)"
                      >
                        {l.text}
                      </text>
                    </g>
                  );
                })}
                {layout.marker && <YouAreHereToken x={layout.marker.x} y={layout.marker.y} mode={mode} />}
              </g>
              <CompassRose x={fitted.x + fitted.width - 42} y={fitted.y + 46} mode={mode} />
              <rect x={fitted.x} y={fitted.y} width={fitted.width} height={fitted.height} fill="url(#sgm-world-map-vignette)" pointerEvents="none" />
              <rect
                x={fitted.x + 8}
                y={fitted.y + 8}
                width={fitted.width - 16}
                height={fitted.height - 16}
                fill="none"
                className="sgm-world-map-frame"
                pointerEvents="none"
              />
            </svg>
            {(pickedFacts || pickedSettlement || pickedRegion || layout?.currentLabel) && (
              <div className="sgm-world-map-card pointer-events-auto absolute inset-x-2 bottom-2 z-10 max-h-[38%] overflow-y-auto rounded-lg border px-3 py-2 text-sm shadow-lg sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-3 sm:max-h-[70%] sm:w-64" data-testid="world-map-caption">
                {pickedFacts ? (
                  <div>
                    <p className="font-semibold">{pickedFacts.name}</p>
                    <p className="text-xs opacity-80">
                      {pickedFacts.kind}
                      {pickedFacts.region ? ` · ${pickedFacts.region}` : ''}
                      {` · ${pickedFacts.status}`}
                    </p>
                    {pickedFacts.npcs.length > 0 && (
                      <p className="mt-1 text-xs">Known here: {pickedFacts.npcs.join(', ')}</p>
                    )}
                    {pickedFacts.quests.length > 0 && (
                      <p className="mt-1 text-xs">Quest: {pickedFacts.quests.join(', ')}</p>
                    )}
                    {pickedFacts.routes.length > 0 && (
                      <p className="mt-1 text-xs">Routes: {pickedFacts.routes.join(', ')}</p>
                    )}
                  </div>
                ) : pickedSettlement ? (
                  <p>{pickedSettlement.name} · {pickedSettlement.fog === 'visited' ? 'Visited' : 'Seen / Rumoured'}</p>
                ) : pickedRegion ? (
                  <p>{pickedRegion.name}</p>
                ) : (
                  <p>You are here: {layout?.currentLabel}</p>
                )}
              </div>
            )}
            </div>
            {listed.length > 0 && (
              <div className="sgm-world-map-places shrink-0 border-t px-3 pt-2" data-testid="world-map-places">
                <p className="mb-1 text-[10px] uppercase tracking-wider opacity-70">Places</p>
                <div className="flex flex-wrap gap-1.5">
                  {listed.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setPicked(s.id)}
                      aria-current={s.id === currentId ? 'true' : undefined}
                      className={`min-h-[44px] shrink-0 rounded-lg border px-3 py-2 text-left text-xs ${
                        s.id === picked || s.id === currentId
                          ? 'sgm-world-map-place--here'
                          : s.fog === 'visited'
                            ? 'sgm-world-map-place--visited'
                            : 'sgm-world-map-place--seen'
                      }`}
                    >
                      {s.name}
                      {s.id === currentId ? ' · here' : s.fog === 'visited' ? ' · visited' : ' · seen'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
