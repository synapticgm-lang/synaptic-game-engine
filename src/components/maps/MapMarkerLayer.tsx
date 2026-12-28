import React from 'react';
import {
  PLAYER_MAP_MARKER_ICONS,
  PLAYER_MAP_MARKER_LABELS,
  type PlayerMapMarker,
  type PlayerMapMarkerIcon,
} from '@/game/mapMarkers';

export function MapMarkerGlyph({
  icon,
  x,
  y,
  size = 16,
}: {
  icon: PlayerMapMarkerIcon;
  x: number;
  y: number;
  size?: number;
}) {
  const s = size / 16;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} data-marker-icon={icon}>
      <circle cx={0} cy={0} r={8.2} fill="#f3e2b8" stroke="#3b2a18" strokeWidth={1.15} />
      {icon === 'flag' && (
        <>
          <path d="M-2.4 5.2 V-5.2" stroke="#3b2a18" strokeWidth={1.2} />
          <path d="M-2.2 -5 L4.4 -2.6 L-2.2 -0.2 Z" fill="#8d3b2a" stroke="#3b2a18" strokeWidth={0.7} />
        </>
      )}
      {icon === 'skull' && (
        <>
          <circle cx={0} cy={-1.1} r={3.3} fill="#efe2c0" stroke="#3b2a18" strokeWidth={0.9} />
          <rect x={-2.1} y={1.4} width={4.2} height={2.2} rx={0.4} fill="#efe2c0" stroke="#3b2a18" strokeWidth={0.8} />
          <circle cx={-1.2} cy={-1.3} r={0.7} fill="#3b2a18" />
          <circle cx={1.2} cy={-1.3} r={0.7} fill="#3b2a18" />
        </>
      )}
      {icon === 'sword' && <path d="M-3.6 4.2 L3.4 -4.4 M1.2 -4.8 L4.6 -3.2 M-4.4 2.2 L-1.6 4.8" fill="none" stroke="#3b2a18" strokeWidth={1.25} strokeLinecap="round" />}
      {icon === 'chest' && (
        <>
          <rect x={-4.2} y={-1.2} width={8.4} height={5.2} rx={0.6} fill="#c4a574" stroke="#3b2a18" strokeWidth={0.9} />
          <path d="M-4.2 -1.2 Q0 -5 4.2 -1.2" fill="#a67c4a" stroke="#3b2a18" strokeWidth={0.9} />
        </>
      )}
      {icon === 'camp' && <path d="M-4.6 4 L0 -4.6 L4.6 4 Z M0 -4.6 V4" fill="#d8c49a" stroke="#3b2a18" strokeWidth={0.95} />}
      {icon === 'coin' && (
        <>
          <circle cx={0} cy={0} r={3.6} fill="#d4b15a" stroke="#3b2a18" strokeWidth={0.9} />
          <circle cx={0} cy={0} r={1.7} fill="none" stroke="#3b2a18" strokeWidth={0.7} />
        </>
      )}
      {icon === 'star' && <path d="M0 -4.6 L1.2 -1.3 L4.6 -1.2 L1.9 0.9 L2.8 4.3 L0 2.3 L-2.8 4.3 L-1.9 0.9 L-4.6 -1.2 L-1.2 -1.3 Z" fill="#c9a24a" stroke="#3b2a18" strokeWidth={0.7} />}
      {icon === 'question' && (
        <text x={0} y={3.4} textAnchor="middle" fontSize={9} fontWeight={700} fill="#3b2a18">
          ?
        </text>
      )}
      {icon === 'heart' && <path d="M0 4.2 C-5.2 0.4 -3.4 -4.2 0 -1.8 C3.4 -4.2 5.2 0.4 0 4.2 Z" fill="#8d3b3b" stroke="#3b2a18" strokeWidth={0.7} />}
    </g>
  );
}

export function MapMarkerLayer({
  markers,
  selectedId,
  onSelect,
}: {
  markers: PlayerMapMarker[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}) {
  return (
    <g data-testid="map-marker-layer">
      {markers.map((marker) => (
        <g
          key={marker.id}
          data-testid={`player-marker-${marker.icon}`}
          onClick={(e) => {
            e.stopPropagation();
            onSelect?.(marker.id);
          }}
          style={{ cursor: onSelect ? 'pointer' : undefined }}
        >
          <circle cx={marker.x} cy={marker.y} r={14} fill="transparent" />
          <MapMarkerGlyph icon={marker.icon} x={marker.x} y={marker.y} size={18} />
          {selectedId === marker.id && <circle cx={marker.x} cy={marker.y} r={12} fill="none" stroke="#8d3b2a" strokeWidth={1.4} />}
          {marker.label && (
            <text
              x={marker.x}
              y={marker.y + 18}
              textAnchor="middle"
              fontSize={9}
              fill="#3b2a18"
              stroke="#ead7ad"
              strokeWidth={3}
              paintOrder="stroke"
            >
              {marker.label}
            </text>
          )}
        </g>
      ))}
    </g>
  );
}

export function MapMarkerToolbar({
  placing,
  icon,
  label,
  selected,
  onTogglePlace,
  onIcon,
  onLabel,
  onSave,
  onDelete,
}: {
  placing: boolean;
  icon: PlayerMapMarkerIcon;
  label: string;
  selected: PlayerMapMarker | null;
  onTogglePlace: () => void;
  onIcon: (icon: PlayerMapMarkerIcon) => void;
  onLabel: (label: string) => void;
  onSave: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-t border-black/20 bg-[#efe2c0] px-2 py-2 text-[#3b2a18]" data-testid="map-marker-toolbar">
      <button
        type="button"
        onClick={onTogglePlace}
        aria-pressed={placing}
        className={`h-11 rounded border px-3 text-sm ${placing ? 'border-[#8d3b2a] bg-[#e4c98a]' : 'border-[#3b2a18]/40 bg-[#f6ead0]'}`}
      >
        {placing ? 'Tap map' : 'Add marker'}
      </button>
      <div className="flex max-w-full gap-1 overflow-x-auto">
        {PLAYER_MAP_MARKER_ICONS.map((id) => (
          <button
            key={id}
            type="button"
            aria-label={PLAYER_MAP_MARKER_LABELS[id]}
            aria-pressed={icon === id}
            onClick={() => onIcon(id)}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded border ${icon === id ? 'border-[#8d3b2a] bg-[#e4c98a]' : 'border-[#3b2a18]/30 bg-[#f6ead0]'}`}
          >
            <svg width="22" height="22" viewBox="-10 -10 20 20" aria-hidden>
              <MapMarkerGlyph icon={id} x={0} y={0} size={16} />
            </svg>
          </button>
        ))}
      </div>
      <input
        value={label}
        onChange={(e) => onLabel(e.target.value)}
        maxLength={28}
        placeholder="Label"
        aria-label="Marker label"
        className="h-11 min-w-[7rem] flex-1 rounded border border-[#3b2a18]/30 bg-[#f6ead0] px-2 text-sm"
      />
      {selected && (
        <>
          <button type="button" onClick={onSave} className="h-11 rounded border border-[#3b2a18]/40 bg-[#f6ead0] px-3 text-sm">
            Save
          </button>
          <button type="button" onClick={onDelete} className="h-11 rounded border border-[#8d3b2a]/50 bg-[#f6ead0] px-3 text-sm">
            Delete
          </button>
        </>
      )}
    </div>
  );
}

export function useMapMarkerSession(initial: PlayerMapMarker[] = []) {
  const [markers, setMarkers] = React.useState<PlayerMapMarker[]>(initial);
  const [placing, setPlacing] = React.useState(false);
  const [icon, setIcon] = React.useState<PlayerMapMarkerIcon>('flag');
  const [label, setLabel] = React.useState('');
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const selected = markers.find((m) => m.id === selectedId) ?? null;
  return { markers, setMarkers, placing, setPlacing, icon, setIcon, label, setLabel, selectedId, setSelectedId, selected };
}
