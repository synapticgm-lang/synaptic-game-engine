import { useMemo, useState } from 'react';
import type { GameState } from '@/game/types';
import { addMapMarker, removeMapMarker, updateMapMarker } from '@/game/mapMutations';
import { markersForScope, type PlayerMapLevel, type PlayerMapMarkerIcon } from '@/game/mapMarkers';

export function usePersistedMapMarkers(
  state: GameState | null | undefined,
  level: PlayerMapLevel,
  scopeId: string,
  onStateChange?: (state: GameState) => void
) {
  const [placing, setPlacing] = useState(false);
  const [icon, setIcon] = useState<PlayerMapMarkerIcon>('flag');
  const [label, setLabel] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const markers = useMemo(() => markersForScope(state?.mapMarkers, level, scopeId), [state?.mapMarkers, level, scopeId]);
  const selected = markers.find((marker) => marker.id === selectedId) ?? null;

  const placeAt = (point: { x: number; y: number }) => {
    if (!state || !onStateChange || !placing) return;
    const next = addMapMarker(state, { level, scopeId, x: point.x, y: point.y, icon, label });
    onStateChange(next);
    const added = next.mapMarkers?.[next.mapMarkers.length - 1];
    setSelectedId(added?.id ?? null);
    setPlacing(false);
    setLabel(added?.label ?? '');
  };

  const saveSelected = () => {
    if (!state || !onStateChange || !selected) return;
    onStateChange(updateMapMarker(state, selected.id, { icon, label }));
  };

  const deleteSelected = () => {
    if (!state || !onStateChange || !selected) return;
    onStateChange(removeMapMarker(state, selected.id));
    setSelectedId(null);
    setLabel('');
  };

  const pick = (id: string) => {
    const marker = markers.find((item) => item.id === id);
    setSelectedId(id);
    if (marker) {
      setIcon(marker.icon);
      setLabel(marker.label ?? '');
    }
  };

  return {
    markers,
    placing,
    setPlacing,
    icon,
    setIcon,
    label,
    setLabel,
    selectedId,
    selected,
    placeAt,
    saveSelected,
    deleteSelected,
    pick,
  };
}

export type MapMarkerSession = ReturnType<typeof usePersistedMapMarkers>;
