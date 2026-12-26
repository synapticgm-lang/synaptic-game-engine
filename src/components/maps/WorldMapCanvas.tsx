import React from 'react';
import type { WorldMapLayout } from '@/game/worldMapLayout';
import { MAP_SKIN_PALETTE, type MapSkinId } from '@/game/mapSkin';

interface Props {
  layout: WorldMapLayout;
  skin: MapSkinId;
  view: { x: number; y: number; k: number };
  picked: string | null;
  onPick: (id: string) => void;
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function coastPath(layout: WorldMapLayout): string {
  const pts = layout.regions.map((r) => ({ x: r.x, y: r.y }));
  if (!pts.length) return '';
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const ring: Array<{ x: number; y: number }> = [];
  const steps = 36;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    let reach = 180;
    for (const p of pts) {
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d = Math.hypot(dx, dy) + 110;
      const pa = Math.atan2(dy, dx);
      const da = Math.abs(Math.atan2(Math.sin(a - pa), Math.cos(a - pa)));
      if (da < 0.9) reach = Math.max(reach, d * (1 - da * 0.35));
    }
    const wobble = 18 * Math.sin(a * 3 + 0.4) + 10 * Math.cos(a * 5);
    ring.push({ x: cx + Math.cos(a) * (reach + wobble), y: cy + Math.sin(a) * (reach * 0.86 + wobble) });
  }
  return ring.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z';
}

function mountains(x: number, y: number, ink: string, seed: number) {
  const peaks = [0, 1, 2].map((i) => {
    const ox = (i - 1) * 16;
    const h = 16 + hash(seed + i) * 10;
    return `${x + ox},${y - h} ${x + ox - 12},${y + 8} ${x + ox + 12},${y + 8}`;
  });
  return (
    <g opacity={0.9}>
      {peaks.map((pts, i) => (
        <polygon key={i} points={pts} fill="none" stroke={ink} strokeWidth={1.3} />
      ))}
      <path d={`M ${x - 8} ${y - 6} L ${x - 2} ${y - 14} L ${x + 2} ${y - 8}`} fill="none" stroke={ink} strokeWidth={0.8} />
    </g>
  );
}

function forest(x: number, y: number, ink: string, seed: number) {
  return (
    <g opacity={0.85}>
      {[0, 1, 2, 3, 4].map((i) => {
        const ox = (hash(seed + i) - 0.5) * 28;
        const oy = (hash(seed + i + 9) - 0.5) * 16;
        return (
          <g key={i}>
            <polygon points={`${x + ox},${y + oy - 9} ${x + ox - 6},${y + oy + 4} ${x + ox + 6},${y + oy + 4}`} fill="none" stroke={ink} strokeWidth={1} />
            <line x1={x + ox} y1={y + oy + 4} x2={x + ox} y2={y + oy + 8} stroke={ink} strokeWidth={1} />
          </g>
        );
      })}
    </g>
  );
}

/** Genre-skinned world cartography. Geometry comes from WorldMapLayout only. */
export const WorldMapCanvas: React.FC<Props> = ({ layout, skin, view, picked, onPick }) => {
  const p = MAP_SKIN_PALETTE[skin];
  const regionName = (id: string) => layout.regions.find((r) => r.id === id);
  const coast = coastPath(layout);
  const painted = skin === 'fantasy' || skin === 'gothic';
  return (
    <svg
      className="h-full w-full touch-none select-none"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="World map"
      data-skin={skin}
      data-testid="world-map-canvas"
      style={{ background: p.background, fontFamily: p.font }}
    >
      <defs>
        <pattern id={`parchment-${skin}`} width="22" height="22" patternUnits="userSpaceOnUse">
          <rect width="22" height="22" fill={p.background} />
          <circle cx="4" cy="6" r="0.7" fill={p.muted} opacity="0.28" />
          <circle cx="15" cy="14" r="0.5" fill={p.ink} opacity="0.14" />
          <path d="M0 18 Q6 16 12 19 T22 17" fill="none" stroke={p.muted} strokeWidth="0.4" opacity="0.25" />
        </pattern>
        <pattern id={`hatch-${skin}`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <line x1="0" y1="0" x2="0" y2="8" stroke={p.ink} strokeWidth="0.7" opacity="0.35" />
        </pattern>
        <filter id={`paper-${skin}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" result="n" />
          <feColorMatrix type="saturate" values="0" />
          <feBlend in="SourceGraphic" in2="n" mode="multiply" />
        </filter>
        <radialGradient id={`fog-${skin}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={p.fog} stopOpacity="0.05" />
          <stop offset="100%" stopColor={p.fog} stopOpacity="0.55" />
        </radialGradient>
      </defs>
      <rect width={layout.width} height={layout.height} fill={skin === 'scifi' ? p.background : `url(#parchment-${skin})`} filter={painted ? `url(#paper-${skin})` : undefined} />
      {skin === 'scifi' && (
        <g opacity={0.28} stroke={p.road} strokeWidth={0.6}>
          {Array.from({ length: 21 }, (_, i) => (
            <line key={`gx-${i}`} x1={i * 50} y1={0} x2={i * 50} y2={layout.height} />
          ))}
          {Array.from({ length: 21 }, (_, i) => (
            <line key={`gy-${i}`} x1={0} y1={i * 50} x2={layout.width} y2={i * 50} />
          ))}
        </g>
      )}
      {skin === 'modern' && (
        <g opacity={0.18} stroke={p.ink} strokeWidth={0.5}>
          {Array.from({ length: 11 }, (_, i) => (
            <line key={`mx-${i}`} x1={i * 100} y1={0} x2={i * 100} y2={layout.height} />
          ))}
          {Array.from({ length: 11 }, (_, i) => (
            <line key={`my-${i}`} x1={0} y1={i * 100} x2={layout.width} y2={i * 100} />
          ))}
        </g>
      )}
      <g transform={`translate(${layout.width / 2} ${layout.height / 2}) scale(${view.k}) translate(${-layout.width / 2 + view.x} ${-layout.height / 2 + view.y})`}>
        <rect width={layout.width} height={layout.height} fill={p.water} opacity={skin === 'scifi' ? 0.45 : 0.72} />
        {painted && <rect width={layout.width} height={layout.height} fill={`url(#hatch-${skin})`} opacity="0.55" />}
        {coast && (
          <>
            <path d={coast} fill={p.land} stroke={p.ink} strokeWidth={painted ? 3.2 : 1.6} />
            {painted && <path d={coast} fill="none" stroke={p.ink} strokeWidth={8} opacity="0.12" />}
          </>
        )}
        {layout.roads.map((r) => {
          const a = regionName(r.from);
          const b = regionName(r.to);
          if (!a || !b) return null;
          const mx = (a.x + b.x) / 2 + (a.y - b.y) * 0.12;
          const my = (a.y + b.y) / 2 + (b.x - a.x) * 0.12;
          return (
            <path
              key={`${r.from}-${r.to}`}
              d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
              fill="none"
              stroke={p.road}
              strokeWidth={skin === 'scifi' ? 2 : 3.2}
              strokeDasharray={r.known ? undefined : '10 8'}
              opacity={r.known ? 0.95 : 0.4}
            />
          );
        })}
        {layout.regions.map((r, i) => (
          <g key={r.id} onClick={() => onPick(r.id)} opacity={r.revealed ? 1 : 0.42}>
            {r.revealed && painted && mountains(r.x - 46, r.y + 8, p.ink, i + 1)}
            {r.revealed && painted && forest(r.x + 42, r.y + 16, p.ink, i + 4)}
            {r.revealed && skin === 'scifi' && (
              <circle cx={r.x} cy={r.y} r={54} fill="none" stroke={p.accent} strokeWidth={1} opacity={0.45} />
            )}
            <circle
              cx={r.x}
              cy={r.y}
              r={r.revealed ? 18 : 14}
              fill={r.current ? p.accent : p.land}
              stroke={r.current ? p.accent : p.ink}
              strokeWidth={r.current ? 3 : 1.4}
            />
            <text x={r.x} y={r.y - 28} textAnchor="middle" fill={r.revealed ? p.label : p.muted} fontSize={20} fontWeight={600}>
              {r.revealed ? r.name : 'Unknown'}
            </text>
            {!r.revealed && <circle cx={r.x} cy={r.y} r={92} fill={`url(#fog-${skin})`} />}
          </g>
        ))}
        {layout.settlements.map((s) => (
          <g key={s.id} onClick={() => onPick(s.id)} data-fog={s.fog}>
            <circle cx={s.x} cy={s.y} r={22} fill="transparent" />
            {s.kind === 'city' || s.kind === 'fort' ? (
              <g>
                <rect x={s.x - 10} y={s.y - 8} width={20} height={14} fill={s.fog === 'visited' ? p.visited : p.muted} stroke={p.ink} strokeWidth={1.4} />
                <polygon points={`${s.x - 12},${s.y - 8} ${s.x},${s.y - 18} ${s.x + 12},${s.y - 8}`} fill={p.road} stroke={p.ink} strokeWidth={1} />
              </g>
            ) : (
              <g>
                <rect x={s.x - 7} y={s.y - 5} width={14} height={10} fill={s.fog === 'visited' ? p.visited : p.muted} stroke={p.ink} strokeWidth={1.2} />
                <polygon points={`${s.x - 8},${s.y - 5} ${s.x},${s.y - 12} ${s.x + 8},${s.y - 5}`} fill={p.road} opacity={0.85} />
              </g>
            )}
            <text x={s.x} y={s.y + 22} textAnchor="middle" fill={s.fog === 'visited' ? p.label : p.muted} fontSize={14}>
              {s.name}
            </text>
          </g>
        ))}
        {layout.marker && (
          <g data-testid="world-map-marker">
            <circle cx={layout.marker.x} cy={layout.marker.y} r={13} fill="none" stroke={p.accent} strokeWidth={4} />
            <circle cx={layout.marker.x} cy={layout.marker.y} r={5} fill={p.accent} />
          </g>
        )}
        {picked && null}
      </g>
    </svg>
  );
};
