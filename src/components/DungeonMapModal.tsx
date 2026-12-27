import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  fitViewport,
  MAP_SYMBOL_GLYPH,
  MAP_SYMBOL_LABEL,
  panViewport,
  roomSymbols,
  zoomViewportAt,
  type MapSymbol,
  type MapSymbolContext,
  type MapViewport,
} from '../game/mapView';
import type { ActiveDungeonState, MapNode } from '../game/mapEngine';
import {
  interiorDoorAnchor,
  interiorFloorLabel,
  interiorFloorName,
  interiorRoomFillKind,
  isInteriorSecretUnlocked,
  listInteriorZLevels,
  nodesOnInteriorFloor,
  presentLocalAreaMap,
  resolveInteriorEdgeKind,
  resolvePlayAreaMap,
  roomHasVerticalLink,
} from '../game/mapEngine';
import type { InteriorEdgeKind } from '../game/mapEngine';
import { isGenericMapPlace } from '../game/questPlay';
import { isInteriorMap, isInteriorPlace, isStreetMap, mapScaleLabel } from '../game/placeAuthority';
import type { Location3D } from '../game/types';
import { exteriorDoor, exteriorWalls, isShipPlan, planRoomOf, shipHullOutline, windowMarks } from '../game/floorPlan';
import type { MapSkinId } from '../game/mapSkin';
import { fantasyFloorForRoom, fantasyMapAssetUrl } from '../data/fantasyMapAssets';
import { layoutInteriorRoomProps, layoutRoomProps, orientedStampBox, patronStoolsForBar } from '@/game/interiorPropLayout';
import { FantasyMapDefs, FantasyStamp, useFantasyMapArt } from './maps/fantasyMapArt';

interface DungeonMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeDungeon: ActiveDungeonState | null;
  currentCoordinates?: Location3D;
  currentLocation?: string;
  mapFocusPlace?: string | null;
  combatLocked?: boolean;
  /** Empty ruin / Summoned Pact alone arrival — pending copy must not invent crowds. */
  aloneArrival?: boolean;
  /** People the ledger places with the player right now (person symbol on your room). */
  peopleHereCount?: number;
  skin?: MapSkinId;
  onMoveNode: (nodeId: string) => void;
  onExitDungeon: () => void;
  onEnsureLocalMap?: () => void;
  onLoadDungeon?: (
    blueprintId: string,
    dungeonName: string,
    isProcedural: boolean,
    tier: number,
    nodeCount: number
  ) => void;
}

/** Original player marker — not a licensed minimap icon. */
function YouAreHereMarker({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="sgm-map-you-pulse shrink-0"
      aria-hidden
    >
      <circle cx="12" cy="12" r="10" fill="rgba(217,119,6,0.25)" stroke="#fbbf24" strokeWidth="1.5" />
      <polygon points="12,4 18,18 12,15 6,18" fill="#f59e0b" stroke="#78350f" strokeWidth="0.8" />
    </svg>
  );
}

const SYMBOL_COLOR: Record<MapSymbol | 'door', string> = {
  here: 'text-amber-300',
  door: 'text-[#e8d5a3]',
  stairs: 'text-amber-200',
  person: 'text-sky-300',
  quest: 'text-yellow-300',
  danger: 'text-rose-400',
};

function SymbolRow({ symbols }: { symbols: MapSymbol[] }) {
  const shown = symbols.filter((s) => s !== 'here' && s !== 'stairs');
  if (shown.length === 0) return null;
  return (
    <span className="mt-0.5 flex items-center gap-1 text-[11px] font-bold leading-none" aria-label={shown.map((s) => MAP_SYMBOL_LABEL[s]).join(', ')}>
      {shown.map((s) => (
        <span key={s} className={SYMBOL_COLOR[s]} title={MAP_SYMBOL_LABEL[s]}>
          {MAP_SYMBOL_GLYPH[s]}
        </span>
      ))}
    </span>
  );
}

function MapLegend({ street }: { street: boolean }) {
  const keys: (MapSymbol | 'door')[] = street ? ['here', 'person', 'quest', 'danger'] : ['here', 'door', 'stairs', 'person', 'quest', 'danger'];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400" aria-label="Map key">
      {keys.map((k) => (
        <span key={k} className="flex items-center gap-1">
          <span className={`font-bold ${SYMBOL_COLOR[k]}`}>{MAP_SYMBOL_GLYPH[k]}</span>
          {MAP_SYMBOL_LABEL[k]}
        </span>
      ))}
    </div>
  );
}

function MapCompass({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x}, ${y})`} aria-hidden>
      <circle cx="0" cy="0" r="22" fill="rgba(20,16,12,0.55)" stroke="#c9a227" strokeWidth="1.2" />
      <circle cx="0" cy="0" r="16" fill="none" stroke="#8a7a5e" strokeWidth="0.6" opacity="0.7" />
      <polygon points="0,-14 4,-2 0,0 -4,-2" fill="#e8d5a3" />
      <polygon points="0,14 4,2 0,0 -4,2" fill="#5c4a32" />
      <text x="0" y="-26" textAnchor="middle" fill="#e8d5a3" fontSize="10" fontFamily="Cinzel, serif">
        N
      </text>
    </g>
  );
}

export const DungeonMapModal: React.FC<DungeonMapModalProps> = ({
  isOpen,
  onClose,
  activeDungeon,
  currentCoordinates,
  currentLocation,
  mapFocusPlace,
  combatLocked = false,
  aloneArrival = false,
  peopleHereCount = 0,
  skin = 'fantasy',
  onMoveNode,
  onExitDungeon,
  onEnsureLocalMap,
  onLoadDungeon,
}) => {
  useEffect(() => {
    if (isOpen) onEnsureLocalMap?.();
  }, [isOpen, activeDungeon, onEnsureLocalMap]);

  const displayDungeon = useMemo(() => {
    const raw = (() => {
      if (activeDungeon) return activeDungeon;
      const place = currentLocation?.trim();
      if (!place || isGenericMapPlace(place)) return null;
      return resolvePlayAreaMap(null, place, [], currentCoordinates);
    })();
    if (!raw) return null;
    if (isStreetMap(raw)) return presentLocalAreaMap(raw, currentLocation);
    return raw;
  }, [activeDungeon, currentLocation, currentCoordinates]);

  const playerZ = displayDungeon?.currentZLevel ?? 0;
  const floorLevels = useMemo(
    () => (displayDungeon && isInteriorMap(displayDungeon) ? listInteriorZLevels(displayDungeon) : []),
    [displayDungeon]
  );
  const [viewZ, setViewZ] = useState(playerZ);

  useEffect(() => {
    if (!isOpen || !displayDungeon || !isInteriorMap(displayDungeon)) return;
    const z = displayDungeon.currentZLevel ?? 0;
    setViewZ(floorLevels.includes(z) ? z : floorLevels[0] ?? 0);
  }, [isOpen, displayDungeon?.currentNodeId, displayDungeon?.blueprintId, floorLevels.join(',')]);

  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<MapViewport>({ scale: 1, x: 0, y: 0 });
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);

  const fitView = useCallback(() => {
    const frame = frameRef.current;
    const content = contentRef.current;
    if (!frame || !content) return;
    setView(fitViewport(content.offsetWidth, content.offsetHeight, frame.clientWidth, frame.clientHeight));
  }, []);

  useLayoutEffect(() => {
    if (isOpen && displayDungeon) fitView();
  }, [isOpen, displayDungeon?.blueprintId, viewZ, fitView]);

  const zoomBy = (factor: number, clientX?: number, clientY?: number) => {
    const frame = frameRef.current;
    if (!frame) return;
    const r = frame.getBoundingClientRect();
    const px = clientX != null ? clientX - r.left : r.width / 2;
    const py = clientY != null ? clientY - r.top : r.height / 2;
    setView((v) => zoomViewportAt(v, factor, px, py));
  };

  useEffect(() => {
    const frame = frameRef.current;
    if (!isOpen || !frame) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY);
    };
    frame.addEventListener('wheel', onWheel, { passive: false });
    return () => frame.removeEventListener('wheel', onWheel);
  });

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    if (!d.moved) {
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    d.x = e.clientX;
    d.y = e.clientY;
    setView((v) => panViewport(v, dx, dy));
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    justDragged.current = d.moved;
    drag.current = null;
  };

  if (!isOpen) return null;

  if (!displayDungeon) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
        <div className="sgm-turn-frame sgm-info-panel sgm-adventure-map-shell relative w-full max-w-lg rounded-xl border shadow-2xl p-6">
          <div className="sgm-turn-frame-bar h-1 w-full -mx-6 -mt-6 mb-4 rounded-t-xl" />
          <div className="sgm-adventure-map-header flex items-start justify-between gap-3 pb-4 border-b border-slate-800/80">
            <div>
              <p className="sgm-adventure-map-scale text-[10px] mb-1">Adventure map</p>
              <h2 className="sgm-info-heading sgm-adventure-map-title text-xl font-bold">Local map pending</h2>
            </div>
            <button
              data-dismiss=""
              onClick={onClose}
              className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-sm transition"
            >
              Close
            </button>
          </div>
          <p className="mt-4 text-sm text-slate-300 leading-relaxed">
            You are in <span className="font-medium sgm-info-accent">{currentLocation?.trim() || 'an unmapped place'}</span>.
            {mapFocusPlace?.trim() ? (
              <> Main quest pin: <span className="font-medium text-amber-300">{mapFocusPlace.trim()}</span>.</>
            ) : null}
            {aloneArrival
              ? ' The System sketches this empty structure — no crowds, no people on the map until the ledger places someone here.'
              : isInteriorPlace(currentLocation)
              ? ' The System sketches a full floor plan for this interior. Visited rooms stay open; unvisited rooms stay shaded until you walk them.'
              : ' The System builds a local area map from wherever you said you are — a market square, a Kyoto alley, anywhere in the world.'}
          </p>
          <p className="mt-3 text-xs sgm-adventure-map-scale opacity-80">
            {aloneArrival
              ? ' Empty ruin: rooms and passages only. Names wait for you to walk them.'
              : isInteriorPlace(currentLocation)
              ? ' Doors mark normal room links; dashed/broken marks are damaged gaps or sealed secrets — you still have to find secrets in play.'
              : 'Name the street or store in play if this is still empty.'}
          </p>
        </div>
      </div>
    );
  }

  const currentNode = displayDungeon.nodes.find((n) => n.id === displayDungeon.currentNodeId);
  const isStreet = isStreetMap(displayDungeon);
  const isHallPlan = isInteriorMap(displayDungeon);

  const symbolCtx: MapSymbolContext = {
    currentNodeId: displayDungeon.currentNodeId,
    peopleHereCount: aloneArrival ? 0 : peopleHereCount,
    questPlace: mapFocusPlace ?? undefined,
    liveFight: combatLocked,
  };

  const mapScaleStreet = mapScaleLabel('street');
  const mapScaleInterior = isHallPlan ? mapScaleLabel('interior') : mapScaleLabel('dungeon');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="sgm-turn-frame sgm-info-panel sgm-adventure-map-shell relative w-full max-w-4xl rounded-xl border p-6 shadow-2xl flex flex-col max-h-[90vh]">
        <div className="sgm-turn-frame-bar h-1 w-full -mx-6 -mt-6 mb-4 rounded-t-xl" />

        <div className="sgm-adventure-map-header flex justify-between items-center pb-4 border-b border-slate-700/80">
          <div>
            <div className="sgm-adventure-map-scale flex items-center gap-2 text-[10px] font-semibold mb-1">
              <span>{isStreet ? mapScaleStreet : mapScaleInterior}</span>
              {!isStreet && !isHallPlan && displayDungeon.dangerTier != null && (
                <span className="rounded bg-rose-950/60 px-2 py-0.5 text-rose-200 border border-rose-800/40 normal-case tracking-normal">
                  Danger Tier {displayDungeon.dangerTier}
                </span>
              )}
              {currentCoordinates && !isStreet && !isHallPlan && (
                <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300 normal-case tracking-normal">
                  q: {currentCoordinates.q}, r: {currentCoordinates.r} | Floor: {displayDungeon.currentZLevel}
                </span>
              )}
            </div>
            <h2 className="sgm-info-heading sgm-adventure-map-title text-xl font-bold flex items-center gap-2">
              {displayDungeon.dungeonName}
            </h2>
            <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-0.5">
              <YouAreHereMarker size={14} />
              <span>
                {isStreet ? 'You are here: ' : 'Current room: '}
                <span className="text-amber-300 font-semibold">{currentNode?.name || 'Unknown'}</span>
                {mapFocusPlace?.trim() ? (
                  <span className="text-slate-400"> · Main pin: <span className="text-amber-200">{mapFocusPlace.trim()}</span></span>
                ) : null}
                {isHallPlan && floorLevels.length > 1 && (
                  <span className="text-slate-500"> · {interiorFloorName(displayDungeon, playerZ)}</span>
                )}
              </span>
            </p>
            {combatLocked && (
              <p className="mt-1 text-xs text-rose-300 font-medium">
                Combat in progress — resolve the fight or flee before moving.
              </p>
            )}
          </div>
          <button
            data-dismiss=""
            onClick={onClose}
            className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600 text-sm transition"
          >
            Close
          </button>
        </div>

        {isHallPlan && floorLevels.length > 1 && (
          <div
            className="mt-3 flex flex-wrap items-center gap-2"
            role="tablist"
            aria-label="Building floors"
          >
            <span className="text-[10px] uppercase tracking-wide text-slate-500 mr-1">Floor</span>
            {floorLevels.map((z) => {
              const onPlayer = z === playerZ;
              const selected = z === viewZ;
              return (
                <button
                  key={z}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setViewZ(z)}
                  className={`px-2.5 py-1 rounded border text-xs font-semibold transition ${
                    selected
                      ? 'border-amber-500/80 bg-amber-950/50 text-amber-100'
                      : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {interiorFloorName(displayDungeon, z)}
                  {onPlayer ? ' · you' : ''}
                </button>
              );
            })}
            {viewZ !== playerZ && (
              <span className="text-[10px] text-slate-500">Inspecting — tap a connected stair to move</span>
            )}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <MapLegend street={isStreet} />
          <div className="flex items-center gap-1" role="group" aria-label="Map zoom">
            <button type="button" onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out" className="h-7 w-7 rounded border border-slate-700 bg-slate-900/80 text-slate-200 hover:border-slate-500 text-sm">−</button>
            <button type="button" onClick={() => zoomBy(1.25)} aria-label="Zoom in" className="h-7 w-7 rounded border border-slate-700 bg-slate-900/80 text-slate-200 hover:border-slate-500 text-sm">+</button>
            <button type="button" onClick={fitView} className="h-7 rounded border border-slate-700 bg-slate-900/80 px-2 text-xs text-slate-200 hover:border-slate-500">
              {isHallPlan ? 'Fit floor' : 'Fit map'}
            </button>
          </div>
        </div>

        <div
          ref={frameRef}
          data-testid="map-pan-frame"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onClickCapture={(e) => {
            if (justDragged.current) {
              justDragged.current = false;
              e.stopPropagation();
              e.preventDefault();
            }
          }}
          className={`relative flex-1 my-3 h-[55vh] min-h-[360px] overflow-hidden touch-none cursor-grab active:cursor-grabbing rounded-lg sgm-adventure-map-canvas ${
            isStreet ? 'sgm-adventure-map-canvas--zone' : 'sgm-adventure-map-canvas--interior'
          }`}
        >
          <div
            ref={contentRef}
            className="absolute left-0 top-0"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, transformOrigin: '0 0' }}
          >
          {isStreet ? (
            <StreetMapCanvas
              dungeon={displayDungeon}
              currentNodeId={displayDungeon.currentNodeId}
              onMoveNode={onMoveNode}
              combatLocked={combatLocked}
              symbolCtx={symbolCtx}
              onEnterSite={
                onLoadDungeon
                  ? (siteName) => {
                      onLoadDungeon('grid', siteName, true, 1, 6);
                      onClose();
                    }
                  : undefined
              }
            />
          ) : (
            <InteriorFloorPlan
              dungeon={displayDungeon}
              currentNodeId={displayDungeon.currentNodeId}
              viewZ={isHallPlan ? viewZ : displayDungeon.currentZLevel}
              onMoveNode={(nodeId) => {
                onMoveNode(nodeId);
                const dest = displayDungeon.nodes.find((n) => n.id === nodeId);
                if (dest && typeof dest.zLevel === 'number') setViewZ(dest.zLevel);
              }}
              building={isHallPlan}
              combatLocked={combatLocked}
              symbolCtx={symbolCtx}
              skin={skin}
            />
          )}
          </div>
        </div>

        <div className="sgm-adventure-map-footer border rounded-lg p-3 text-sm">
          <div className="flex justify-between items-start mb-1">
            <p className="font-semibold text-amber-200/95 sgm-map-poi">{currentNode?.name}</p>
            {currentNode?.features?.primary && !isStreet && (
              <span className="text-[10px] bg-slate-900 border border-amber-900/40 px-2 py-0.5 rounded text-amber-300">
                Primary: {currentNode.features.primary}
              </span>
            )}
          </div>
          <p className="text-slate-300 text-xs mb-3">{currentNode?.description}</p>

          <div className="flex justify-between items-center pt-2 border-t border-amber-900/25">
            <span className="text-xs text-slate-400">
              {isStreet
                ? `Places: ${displayDungeon.nodes.length}`
                : (() => {
                    const floorNodes = isHallPlan
                      ? nodesOnInteriorFloor(displayDungeon, viewZ)
                      : displayDungeon.nodes.filter(
                          (n) => (n.zLevel ?? 0) === (displayDungeon.currentZLevel ?? 0)
                        );
                    const visitedOnFloor = floorNodes.filter((n) =>
                      displayDungeon.visitedNodeIds.includes(n.id)
                    ).length;
                    const floorTag = isHallPlan && floorLevels.length > 1
                      ? ` · ${interiorFloorName(displayDungeon, viewZ)}`
                      : '';
                    return isHallPlan
                      ? `Explored: ${visitedOnFloor} / ${floorNodes.length} rooms${floorTag}`
                      : `Rooms: ${visitedOnFloor} mapped / ${floorNodes.length} on this floor`;
                  })()}
            </span>
            <button
              onClick={onExitDungeon}
              className="px-3 py-1 rounded bg-rose-900/60 hover:bg-rose-800 text-rose-200 border border-rose-700/50 text-xs transition"
            >
              {isStreet ? 'Close Map' : 'Exit Map Mode'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

function InteriorFloorPlan({
  dungeon,
  currentNodeId,
  viewZ,
  onMoveNode,
  building = false,
  combatLocked = false,
  symbolCtx,
  skin = 'fantasy',
}: {
  dungeon: ActiveDungeonState;
  currentNodeId: string;
  viewZ: number;
  onMoveNode: (nodeId: string) => void;
  /** Building plan (shared walls, doors, windows, stairs) — otherwise cave/dungeon chambers and tunnels. */
  building?: boolean;
  combatLocked?: boolean;
  symbolCtx: MapSymbolContext;
  skin?: MapSkinId;
}) {
  const fantasyPaint = skin === 'fantasy' && building;
  useFantasyMapArt(fantasyPaint);
  const nodes = nodesOnInteriorFloor(dungeon, viewZ);
  const organic = building;
  const unit = building ? 92 : 84;
  const pad = building ? 40 : 32;
  const toPx = (x: number, y: number) => ({ x: pad + x * unit, y: pad + y * unit });
  const roomBox = (node: MapNode) => {
    const gx = node.coordinates?.x ?? 0;
    const gy = node.coordinates?.y ?? 0;
    const fw = node.footprint?.w ?? 1;
    const fh = node.footprint?.h ?? 1;
    if (building) {
      return { x: pad + gx * unit, y: pad + gy * unit, w: fw * unit, h: fh * unit };
    }
    return {
      x: pad + gx * unit + 5,
      y: pad + gy * unit + 5,
      w: Math.max(44, fw * unit - 10),
      h: Math.max(40, fh * unit - 10),
    };
  };
  const floorRooms = nodes.map(planRoomOf);
  const outerWalls = building ? exteriorWalls(floorRooms) : [];
  const frontDoor = building ? exteriorDoor(dungeon) : null;
  const doorOnFloor = frontDoor && nodes.some((n) => n.id === frontDoor.roomId) ? frontDoor : null;
  const windows = building ? windowMarks(dungeon, viewZ) : [];
  const boxes = nodes.map((n) => ({ id: n.id, box: roomBox(n) }));
  const maxRight = Math.max(...boxes.map((b) => b.box.x + b.box.w), pad + unit);
  const maxBottom = Math.max(...boxes.map((b) => b.box.y + b.box.h), pad + unit);
  const width = maxRight + pad;
  const height = maxBottom + pad;
  const current = dungeon.nodes.find((n) => n.id === currentNodeId);
  const playerOnThisFloor = (current?.zLevel ?? 0) === viewZ;

  const verticalHint = (node: MapNode) => {
    if (!roomHasVerticalLink(dungeon, node)) return null;
    const z = node.zLevel ?? 0;
    const targets = node.connections
      .map((id) => dungeon.nodes.find((n) => n.id === id))
      .filter((t): t is MapNode => !!t && (t.zLevel ?? 0) !== z);
    const up = targets.some((t) => (t.zLevel ?? 0) > z);
    const down = targets.some((t) => (t.zLevel ?? 0) < z);
    if (up && down) return '↕';
    if (up) return '↑';
    if (down) return '↓';
    return '↕';
  };

  const drawConnection = (node: MapNode, target: MapNode, kind: InteriorEdgeKind) => {
    const a = roomBox(node);
    const b = roomBox(target);
    const anchor = interiorDoorAnchor(a, b);
    const eitherVisited =
      dungeon.visitedNodeIds.includes(node.id) || dungeon.visitedNodeIds.includes(target.id);
    const key = `${node.id}-${target.id}`;

    if (kind === 'stairs') return null;

    if (!building) {
      // Cave / dungeon: chambers joined by a worn tunnel, drawn under the rooms.
      const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
      const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      const mx = (ca.x + cb.x) / 2 + (ca.y - cb.y) * 0.12;
      const my = (ca.y + cb.y) / 2 + (cb.x - ca.x) * 0.12;
      const secret = kind === 'secret';
      return (
        <path
          key={key}
          d={`M ${ca.x} ${ca.y} Q ${mx} ${my} ${cb.x} ${cb.y}`}
          fill="none"
          stroke={secret ? '#2a2a24' : eitherVisited ? '#3b3a2c' : '#23241f'}
          strokeWidth={secret ? 6 : kind === 'damaged' ? 11 : 16}
          strokeLinecap="round"
          strokeDasharray={secret ? '4 6' : undefined}
          opacity={secret ? 0.5 : 1}
        />
      );
    }

    if (kind === 'door') {
      const doorW = organic ? 14 : 12;
      const doorD = organic ? 7 : 6;
      const isV = anchor.orient === 'v';
      return (
        <g key={key} opacity={eitherVisited ? 1 : 0.7}>
          {/* Wall jambs — clear doorway mark, not a thin crack line */}
          {isV ? (
            <>
              <rect
                x={anchor.x - doorD / 2}
                y={anchor.y - doorW / 2}
                width={doorD}
                height={doorW}
                fill={eitherVisited ? '#3d3428' : '#2a241c'}
                stroke={eitherVisited ? '#c4b08a' : '#6b5a45'}
                strokeWidth={1.4}
                rx={1}
              />
              <line
                x1={anchor.x}
                y1={anchor.y - doorW / 2 + 2}
                x2={anchor.x}
                y2={anchor.y + doorW / 2 - 2}
                stroke={eitherVisited ? '#e8d5a3' : '#8a7a5e'}
                strokeWidth={1.2}
              />
            </>
          ) : (
            <>
              <rect
                x={anchor.x - doorW / 2}
                y={anchor.y - doorD / 2}
                width={doorW}
                height={doorD}
                fill={eitherVisited ? '#3d3428' : '#2a241c'}
                stroke={eitherVisited ? '#c4b08a' : '#6b5a45'}
                strokeWidth={1.4}
                rx={1}
              />
              <line
                x1={anchor.x - doorW / 2 + 2}
                y1={anchor.y}
                x2={anchor.x + doorW / 2 - 2}
                y2={anchor.y}
                stroke={eitherVisited ? '#e8d5a3' : '#8a7a5e'}
                strokeWidth={1.2}
              />
            </>
          )}
        </g>
      );
    }

    // Damaged gap or secret sealed edge — dashed / broken wall, never the default door look.
    const len = organic ? 22 : 18;
    const isV = anchor.orient === 'v';
    const secret = kind === 'secret';
    return (
      <g key={key} opacity={secret ? 0.4 : eitherVisited ? 0.85 : 0.55}>
        <line
          x1={isV ? anchor.x : anchor.x - len / 2}
          y1={isV ? anchor.y - len / 2 : anchor.y}
          x2={isV ? anchor.x : anchor.x + len / 2}
          y2={isV ? anchor.y + len / 2 : anchor.y}
          stroke={secret ? '#4a4034' : '#6b5340'}
          strokeWidth={secret ? 2.2 : 3}
          strokeDasharray={secret ? '3 5' : '5 4 2 4'}
          strokeLinecap="round"
        />
        {!secret && (
          <line
            x1={isV ? anchor.x - 3 : anchor.x - 2}
            y1={isV ? anchor.y - 4 : anchor.y - 3}
            x2={isV ? anchor.x + 3 : anchor.x + 2}
            y2={isV ? anchor.y + 4 : anchor.y + 3}
            stroke="#5c4a32"
            strokeWidth={1.2}
            strokeDasharray="2 3"
            opacity={0.7}
          />
        )}
      </g>
    );
  };

  const connectionMarks = nodes.map((node) =>
    node.connections.map((targetId) => {
      if (node.id >= targetId) return null;
      const target = nodes.find((n) => n.id === targetId);
      if (!target) return null;
      return drawConnection(node, target, resolveInteriorEdgeKind(node, target));
    })
  );

  if (nodes.length === 0) {
    return (
      <p className="text-sm text-slate-400 py-8 text-center">
        No rooms mapped on {interiorFloorName(dungeon, viewZ)}.
      </p>
    );
  }

  return (
    <div className="relative" style={{ minWidth: width, minHeight: height }}>
      <svg className="absolute inset-0" width={width} height={height} aria-hidden>
        <defs>
          {fantasyPaint && <FantasyMapDefs prefix="dungeon-fantasy" floor={42} parchment={220} />}
          <pattern id="sgm-stone-hatch" width="8" height="8" patternUnits="userSpaceOnUse">
            <path d="M0 8 L8 0" stroke="#3a4a4a" strokeWidth="0.6" opacity="0.35" />
          </pattern>
          <pattern id="sgm-unvisited-hatch" width="6" height="6" patternUnits="userSpaceOnUse">
            <path d="M0 6 L6 0" stroke="#1a2024" strokeWidth="1" opacity="0.55" />
          </pattern>
          <radialGradient id="sgm-room-fog" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#0c0e12" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#0c0e12" stopOpacity="0.82" />
          </radialGradient>
          {fantasyPaint && (
            <radialGradient id="dungeon-hearth-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffb24a" stopOpacity="0.38" />
              <stop offset="36%" stopColor="#ffb24a" stopOpacity="0.12" />
              <stop offset="64%" stopColor="#ffb24a" stopOpacity="0" />
              <stop offset="100%" stopColor="#ffb24a" stopOpacity="0" />
            </radialGradient>
          )}
          {fantasyPaint &&
            nodes.map((node) => {
              const box = roomBox(node);
              return (
                <clipPath key={`clip-${node.id}`} id={`dungeon-room-clip-${node.id}`}>
                  <rect x={box.x} y={box.y} width={box.w} height={box.h} />
                </clipPath>
              );
            })}
        </defs>
        <rect width={width} height={height} fill="#0e1012" opacity="1" />
        {fantasyPaint && (
          <image href={fantasyMapAssetUrl('parchment')} x={0} y={0} width={width} height={height} preserveAspectRatio="none" />
        )}
        <rect width={width} height={height} fill="url(#sgm-stone-hatch)" opacity={fantasyPaint ? 0 : 0.2} />
        {building && isShipPlan(dungeon.dungeonName) && (
          <polygon
            points={shipHullOutline(floorRooms).map((pt) => `${pad + pt.x * unit},${pad + pt.y * unit}`).join(' ')}
            fill="none"
            stroke="#c4b08a"
            strokeWidth={3}
          />
        )}
        {!building && connectionMarks}
        {nodes.map((node) => {
          const box = roomBox(node);
          const fill = interiorRoomFillKind(dungeon, node);
          const isCurrent = playerOnThisFloor && node.id === currentNodeId;
          const isVisited = fill === 'visited';
          const isSecret = fill === 'secret';
          const cornerR = building ? 0 : Math.min(box.w, box.h) * 0.42;
          return (
            <g key={`floor-${node.id}`}>
              {!building && (
                <rect
                  x={box.x - 3}
                  y={box.y - 3}
                  width={box.w + 6}
                  height={box.h + 6}
                  rx={cornerR + 3}
                  fill="none"
                  stroke={isCurrent ? '#8a9a6a' : isVisited ? '#4a5a3e' : isSecret ? '#3a4a4a' : '#3e4448'}
                  strokeWidth={isCurrent ? 2 : 1}
                  strokeDasharray={isSecret ? '4 5' : '9 3 4 3'}
                  opacity={1}
                />
              )}
              <rect
                x={box.x}
                y={box.y}
                width={box.w}
                height={box.h}
                rx={cornerR}
                className={
                  isVisited
                    ? 'sgm-map-room--visited'
                    : isSecret
                      ? 'sgm-map-room--secret'
                      : 'sgm-map-room--unvisited'
                }
                fill={isCurrent ? '#4a5a3a' : isVisited ? '#2a3428' : isSecret ? '#0a0c0e' : '#0e1214'}
                stroke={isCurrent ? '#8a9a6a' : isVisited ? '#4a6a4a' : isSecret ? '#3a4a4a' : '#5a6a7a'}
                strokeWidth={isCurrent ? 2.5 : isVisited ? 2.0 : 1.5}
                strokeDasharray={isSecret ? '4 4' : undefined}
                opacity={1}
              />
              {fantasyPaint && isVisited && (
                <rect
                  x={box.x}
                  y={box.y}
                  width={box.w}
                  height={box.h}
                  fill={fantasyFloorForRoom(node.name) === 'floor-boards' ? 'url(#dungeon-fantasy-boards)' : 'url(#dungeon-fantasy-flags)'}
                  pointerEvents="none"
                />
              )}
              {fantasyPaint && isVisited && (() => {
                const roomProps = layoutInteriorRoomProps(
                  {
                    id: node.id,
                    label: node.name,
                    x: node.coordinates?.x ?? 0,
                    y: node.coordinates?.y ?? 0,
                    z: viewZ,
                    w: node.footprint?.w ?? 1,
                    h: node.footprint?.h ?? 1,
                    links: node.connections,
                  },
                  nodes.map((n) => ({
                    id: n.id,
                    label: n.name,
                    x: n.coordinates?.x ?? 0,
                    y: n.coordinates?.y ?? 0,
                    z: viewZ,
                    w: n.footprint?.w ?? 1,
                    h: n.footprint?.h ?? 1,
                    links: n.connections,
                  })),
                  box
                );
                const hearth = roomProps.find((prop) => prop.id === 'prop-hearth');
                return (
                  <g pointerEvents="none" clipPath={`url(#dungeon-room-clip-${node.id})`}>
                    {hearth && (
                      <ellipse
                        cx={hearth.x + hearth.w / 2 + (box.x + box.w / 2 - (hearth.x + hearth.w / 2)) * 0.28}
                        cy={hearth.y + hearth.h / 2 + (box.y + box.h / 2 - (hearth.y + hearth.h / 2)) * 0.42}
                        rx={Math.min(box.w, box.h) * 0.15}
                        ry={Math.min(box.w, box.h) * 0.12}
                        fill="url(#dungeon-hearth-glow)"
                      />
                    )}
                    <g filter="url(#dungeon-fantasy-cast)">
                      {roomProps.map((prop, i) => {
                        const draw = orientedStampBox(prop.x, prop.y, prop.w, prop.h, prop.rotate);
                        return (
                          <FantasyStamp
                            key={`${node.id}-${prop.id}-${i}`}
                            id={prop.id}
                            x={draw.x}
                            y={draw.y}
                            w={draw.w}
                            h={draw.h}
                            rotate={prop.rotate}
                            stretch={prop.id === 'prop-hearth' || prop.id === 'prop-bar'}
                          />
                        );
                      })}
                      {roomProps
                        .filter((prop) => prop.id === 'prop-bar')
                        .flatMap((bar) => patronStoolsForBar(bar))
                        .filter((stool) => stool.x > box.x + 6 && stool.x < box.x + box.w - 6 && stool.y > box.y + 6 && stool.y < box.y + box.h - 6)
                        .map((stool, i) => (
                          <g key={`${node.id}-stool-${i}`}>
                            <circle cx={stool.x} cy={stool.y} r={stool.r} fill="#c48a3a" stroke="#5a3414" strokeWidth={0.8} />
                            <circle cx={stool.x} cy={stool.y} r={stool.r * 0.45} fill="#e0b15a" />
                          </g>
                        ))}
                    </g>
                  </g>
                );
              })()}
              {!isVisited && !isSecret && (
                <rect
                  x={box.x + 2}
                  y={box.y + 2}
                  width={Math.max(0, box.w - 4)}
                  height={Math.max(0, box.h - 4)}
                  rx={Math.max(0, cornerR - 2)}
                  fill="rgba(42, 36, 28, 0.38)"
                  pointerEvents="none"
                />
              )}
              {building && roomHasVerticalLink(dungeon, node) && fantasyPaint && isVisited && !/stair|ladder|hatch|lift/i.test(node.name) && (
                <>
                  {layoutRoomProps(
                    { ...box, label: 'Stairs' },
                    [],
                    { top: true, right: true, bottom: true, left: true }
                  ).map((prop, i) => (
                    <FantasyStamp key={`${node.id}-stair-${i}`} id={prop.id} x={prop.x} y={prop.y} w={prop.w} h={prop.h} rotate={prop.rotate} />
                  ))}
                </>
              )}
              {building && roomHasVerticalLink(dungeon, node) && (
                <g pointerEvents="none" opacity={fantasyPaint ? 0 : isVisited ? 0.85 : 0.45}>
                  {[0, 1, 2, 3, 4].map((i) => {
                    const along = box.w >= box.h;
                    const t = 6 + i * 6;
                    return along ? (
                      <line key={i} x1={box.x + box.w - t} y1={box.y + 5} x2={box.x + box.w - t} y2={box.y + box.h - 5} stroke="#b8a77f" strokeWidth={1.2} />
                    ) : (
                      <line key={i} x1={box.x + 5} y1={box.y + box.h - t} x2={box.x + box.w - 5} y2={box.y + box.h - t} stroke="#b8a77f" strokeWidth={1.2} />
                    );
                  })}
                </g>
              )}
            </g>
          );
        })}
        {building && (
          <g pointerEvents="none">
            {outerWalls.map((w, i) => {
              const p1 = toPx(w.x1, w.y1);
              const p2 = toPx(w.x2, w.y2);
              return <line key={`ow-${i}`} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#c9b98f" strokeWidth={5} strokeLinecap="square" />;
            })}
            {windows.map((w, i) => {
              const c = toPx(w.cx, w.cy);
              const vertical = w.x1 === w.x2;
              const half = 8;
              return (
                <g key={`win-${i}`}>
                  <rect
                    x={vertical ? c.x - 3 : c.x - half}
                    y={vertical ? c.y - half : c.y - 3}
                    width={vertical ? 6 : half * 2}
                    height={vertical ? half * 2 : 6}
                    fill="#0e1012"
                  />
                  <line x1={vertical ? c.x - 2 : c.x - half} y1={vertical ? c.y - half : c.y - 2} x2={vertical ? c.x - 2 : c.x + half} y2={vertical ? c.y + half : c.y - 2} stroke="#8fb3c4" strokeWidth={1.2} />
                  <line x1={vertical ? c.x + 2 : c.x - half} y1={vertical ? c.y - half : c.y + 2} x2={vertical ? c.x + 2 : c.x + half} y2={vertical ? c.y + half : c.y + 2} stroke="#8fb3c4" strokeWidth={1.2} />
                </g>
              );
            })}
            {doorOnFloor && (() => {
              const c = toPx(doorOnFloor.cx, doorOnFloor.cy);
              const vertical = doorOnFloor.x1 === doorOnFloor.x2;
              const half = 10;
              const out = doorOnFloor.side === 'bottom' || doorOnFloor.side === 'right' ? 1 : -1;
              return (
                <g>
                  <rect
                    x={vertical ? c.x - 4 : c.x - half}
                    y={vertical ? c.y - half : c.y - 4}
                    width={vertical ? 8 : half * 2}
                    height={vertical ? half * 2 : 8}
                    fill="#3d3428"
                    stroke="#e8d5a3"
                    strokeWidth={1.4}
                  />
                  <text
                    x={vertical ? c.x + out * 16 : c.x}
                    y={vertical ? c.y + 3 : c.y + out * 16 + 3}
                    textAnchor="middle"
                    fontSize={9}
                    fill="#e8d5a3"
                  >
                    OUT
                  </text>
                </g>
              );
            })()}
            {connectionMarks}
          </g>
        )}
        {fantasyPaint ? (
          <FantasyStamp id="ornament-compass" x={width - 78} y={10} w={64} h={64} />
        ) : (
          <MapCompass x={width - 36} y={36} />
        )}
      </svg>
      {nodes.map((node) => {
        const box = roomBox(node);
        const fill = interiorRoomFillKind(dungeon, node);
        const isVisited = fill === 'visited';
        const isSecret = fill === 'secret';
        const isCurrent = playerOnThisFloor && node.id === currentNodeId;
        const secretOpen = isInteriorSecretUnlocked(dungeon, node.id);
        const isReachable =
          !combatLocked &&
          !!current?.connections.includes(node.id) &&
          (secretOpen || !node.isSecret);
        const stair = verticalHint(node);
        return (
          <button
            key={node.id}
            type="button"
            onClick={() => isReachable && onMoveNode(node.id)}
            disabled={(!isReachable && !isCurrent) || combatLocked}
            title={
              isSecret
                ? 'Sealed passage — discover it in play'
                : isVisited
                  ? stair
                    ? `${node.name} (${stair} stairs)`
                    : node.name
                  : 'Unexplored room'
            }
            style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
            className="absolute z-10 flex flex-col items-center justify-center px-1 text-center"
          >
            {isVisited ? (
              <>
                <span
                  className={`sgm-map-poi text-[11px] font-medium leading-tight ${
                    skin === 'fantasy' && building
                      ? isCurrent
                        ? 'text-[#3b2a18]'
                        : 'text-[#4a3420]'
                      : isCurrent
                        ? 'text-amber-50'
                        : 'text-stone-100'
                  }`}
                >
                  {node.name}
                </span>
                {stair && (
                  <span className="mt-0.5 text-[9px] text-amber-200/80" aria-hidden>
                    {stair}
                  </span>
                )}
                <SymbolRow symbols={roomSymbols(dungeon, node, { ...symbolCtx, currentNodeId: playerOnThisFloor ? currentNodeId : '' })} />
                {isCurrent && (
                  <span className="mt-1 flex items-center gap-1 text-[8px] uppercase tracking-wide text-amber-200">
                    <YouAreHereMarker size={12} />
                    You are here
                  </span>
                )}
              </>
            ) : isSecret ? (
              <span className="text-[10px] text-stone-700 font-serif opacity-60">···</span>
            ) : (
              <span className="text-[18px] text-stone-400 font-bold tracking-wider">?</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function streetPx(node: MapNode) {
  const gx = node.coordinates?.x ?? 2;
  const gy = node.coordinates?.y ?? 2;
  return { x: 40 + gx * 120, y: 40 + gy * 120 };
}

/** Soft bezier between two points — region path, not CAD street centerline. */
function pathBetween(ax: number, ay: number, bx: number, by: number) {
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ox = (-dy / len) * Math.min(28, len * 0.18);
  const oy = (dx / len) * Math.min(28, len * 0.18);
  return `M ${ax} ${ay} Q ${mx + ox} ${my + oy} ${bx} ${by}`;
}

function StreetMapCanvas({
  dungeon,
  currentNodeId,
  onMoveNode,
  onEnterSite,
  combatLocked = false,
  symbolCtx,
}: {
  dungeon: ActiveDungeonState;
  currentNodeId: string;
  onMoveNode: (nodeId: string) => void;
  onEnterSite?: (siteName: string) => void;
  combatLocked?: boolean;
  symbolCtx: MapSymbolContext;
}) {
  const size = 560;
  const current = dungeon.nodes.find((n) => n.id === currentNodeId);
  const pathEdges: { key: string; d: string }[] = [];
  const seen = new Set<string>();
  for (const node of dungeon.nodes) {
    for (const targetId of node.connections) {
      const key = [node.id, targetId].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const target = dungeon.nodes.find((n) => n.id === targetId);
      if (!target) continue;
      const a = streetPx(node);
      const b = streetPx(target);
      pathEdges.push({ key, d: pathBetween(a.x, a.y, b.x, b.y) });
    }
  }

  return (
    <div className="relative min-w-[560px] min-h-[560px]">
      <svg className="absolute inset-0 h-[560px] w-[560px]" viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <defs>
          <radialGradient id="sgm-zone-vignette" cx="50%" cy="45%" r="65%">
            <stop offset="0%" stopColor="#243028" stopOpacity="0.15" />
            <stop offset="100%" stopColor="#0c100e" stopOpacity="0.55" />
          </radialGradient>
        </defs>
        <rect width={size} height={size} fill="#0a0e0c" opacity="0.95" />
        <ellipse cx="140" cy="160" rx="90" ry="70" fill="#1a2a1c" opacity="0.6" />
        <ellipse cx="400" cy="200" rx="110" ry="80" fill="#182818" opacity="0.55" />
        <ellipse cx="280" cy="400" rx="130" ry="70" fill="#1a2a1a" opacity="0.5" />
        <ellipse cx="420" cy="420" rx="70" ry="55" fill="#1e2e1e" opacity="0.45" />
        <ellipse cx="280" cy="280" rx="200" ry="160" fill="none" stroke="#3a4a3a" strokeWidth="1.5" opacity="0.65" />
        <ellipse cx="280" cy="280" rx="140" ry="110" fill="none" stroke="#3a4a3a" strokeWidth="1.2" opacity="0.55" />
        <ellipse cx="280" cy="280" rx="80" ry="60" fill="none" stroke="#3a4a3a" strokeWidth="1" opacity="0.45" />
        <rect width={size} height={size} fill="url(#sgm-zone-vignette)" />

        {pathEdges.map(({ key, d }) => (
          <g key={key}>
            <path d={d} fill="none" stroke="#4a5a4a" strokeWidth={16} strokeLinecap="round" opacity={0.85} />
            <path d={d} fill="none" stroke="#7a8a7a" strokeWidth={6} strokeLinecap="round" opacity={0.95} />
          </g>
        ))}

        <MapCompass x={size - 40} y={40} />
        <g transform={`translate(36, ${size - 28})`}>
          <rect x="0" y="0" width="72" height="3" fill="#94a3b8" opacity="0.7" />
          <text x="0" y="16" fill="#94a3b8" fontSize="9" fontFamily="ui-sans-serif, system-ui">
            ~ 1 km
          </text>
        </g>
      </svg>

      {dungeon.nodes.map((node) => {
        const { x, y } = streetPx(node);
        const isCurrent = node.id === currentNodeId;
        const canMove = !combatLocked && !!current?.connections.includes(node.id);
        const isEntrance = (node.tags ?? []).some((t) => t === 'entrance' || t === 'micro_dungeon');
        const isMapped = dungeon.visitedNodeIds.includes(node.id);
        return (
          <React.Fragment key={node.id}>
            {!isMapped && !isCurrent && (
              <div
                style={{ left: `${x - 80}px`, top: `${y - 40}px` }}
                className="absolute z-[8] h-[80px] w-[160px] rounded bg-black/50 pointer-events-none"
                aria-hidden
              />
            )}
            <div
              style={{ left: `${x - 6}px`, top: `${y - 16}px` }}
              className="absolute z-[9] pointer-events-none"
              aria-hidden
            >
              {isEntrance ? (
                <svg width="12" height="12" viewBox="0 0 12 12">
                  <rect x="0.5" y="0.5" width="11" height="11" fill="#6a5a3a" stroke="#ca9a2a" strokeWidth="1.5" rx="1" />
                </svg>
              ) : isCurrent ? (
                <svg width="10" height="10" viewBox="0 0 10 10">
                  <polygon points="5,1 9,5 5,9 1,5" fill="#8a7a4a" stroke="#e8d5a3" strokeWidth="1.2" />
                </svg>
              ) : (
                <svg width="8" height="8" viewBox="0 0 8 8">
                  <rect x="0.5" y="0.5" width="7" height="7" fill="#5a6a5a" stroke="#7a8a7a" strokeWidth="1" rx="0.5" />
                </svg>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                if (isEntrance && isCurrent && onEnterSite) {
                  onEnterSite(node.name);
                  return;
                }
                if (canMove) onMoveNode(node.id);
              }}
              disabled={!canMove && !isCurrent}
              title={isEntrance ? `${node.name} (enter site)` : node.name}
              style={{ left: `${x - 70}px`, top: `${y - 28}px` }}
              className={`sgm-map-poi absolute z-10 w-[140px] rounded border px-2 py-1.5 text-center transition ${
                isCurrent
                  ? 'sgm-map-poi--here border-amber-400/90 bg-[#2a2118]/95 text-amber-50'
                  : isEntrance
                    ? 'border-amber-600/70 bg-[#1a241c]/92 text-amber-50 hover:border-amber-400'
                    : 'border-stone-500/70 bg-[#152018]/90 text-stone-100 hover:border-amber-500/70'
              } ${canMove || (isEntrance && isCurrent) ? 'cursor-pointer' : ''}`}
            >
              <span className="flex items-center justify-center gap-1">
                {isCurrent && <YouAreHereMarker size={14} />}
                {isEntrance && !isCurrent && (
                  <span className="inline-block h-2 w-2 rounded-sm bg-amber-500/90" aria-hidden />
                )}
                <span className="block text-[11px] font-medium leading-tight break-words">{node.name}</span>
              </span>
              <span className="flex justify-center">
                <SymbolRow symbols={roomSymbols(dungeon, node, symbolCtx)} />
              </span>
              {isEntrance && (
                <span className="mt-0.5 block text-[8px] uppercase tracking-wide text-amber-200/90">
                  {isCurrent ? 'Tap to enter' : 'Site entrance'}
                </span>
              )}
              {isCurrent && !isEntrance && (
                <span className="mt-0.5 block text-[8px] uppercase tracking-wide text-amber-200/90">You are here</span>
              )}
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );
}