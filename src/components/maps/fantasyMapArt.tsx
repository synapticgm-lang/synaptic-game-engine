import React, { useEffect } from 'react';
import {
  fantasyMapAssetUrl,
  preloadFantasyMapArt,
  type FantasyMapAssetId,
} from '@/data/fantasyMapAssets';

export function useFantasyMapArt(enabled: boolean): void {
  useEffect(() => {
    if (enabled) preloadFantasyMapArt();
  }, [enabled]);
}

export function FantasyStamp({
  id,
  x,
  y,
  w,
  h,
  opacity = 1,
  rotate = 0,
  stretch = false,
  blend,
}: {
  id: FantasyMapAssetId;
  x: number;
  y: number;
  w: number;
  h: number;
  opacity?: number;
  rotate?: number;
  stretch?: boolean;
  blend?: 'multiply' | 'normal';
}) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return (
    <image
      href={fantasyMapAssetUrl(id)}
      x={x}
      y={y}
      width={w}
      height={h}
      opacity={opacity}
      preserveAspectRatio={stretch ? 'none' : 'xMidYMid meet'}
      transform={rotate ? `rotate(${rotate} ${cx} ${cy})` : undefined}
      style={blend ? { mixBlendMode: blend } : undefined}
    />
  );
}

/** Shared SVG patterns, shadow, and parchment fills for the Fantasy skin. */
export const FantasyMapDefs: React.FC<{
  prefix: string;
  parchment?: number;
  cobble?: number;
  floor?: number;
}> = ({ prefix, parchment = 256, cobble = 14, floor = 36 }) => (
  <>
    <pattern id={`${prefix}-parchment`} width={parchment} height={parchment} patternUnits="userSpaceOnUse">
      <image href={fantasyMapAssetUrl('parchment')} width={parchment} height={parchment} preserveAspectRatio="none" />
    </pattern>
    <pattern id={`${prefix}-sea`} width={parchment} height={parchment} patternUnits="userSpaceOnUse">
      <image href={fantasyMapAssetUrl('sea')} width={parchment} height={parchment} preserveAspectRatio="none" />
    </pattern>
    <pattern id={`${prefix}-grass`} width={parchment} height={parchment} patternUnits="userSpaceOnUse">
      <image href={fantasyMapAssetUrl('grass')} width={parchment} height={parchment} preserveAspectRatio="none" />
    </pattern>
    <pattern id={`${prefix}-cobbles`} width={cobble} height={cobble} patternUnits="userSpaceOnUse">
      <image href={fantasyMapAssetUrl('cobbles')} width={cobble} height={cobble} preserveAspectRatio="none" />
    </pattern>
    {(
      [
        ['roof-house', 18],
        ['roof-house-alt', 18],
        ['roof-shop', 18],
        ['roof-tavern', 20],
        ['roof-blacksmith', 18],
        ['roof-temple', 18],
        ['roof-keep', 20],
      ] as const
    ).map(([id, size]) => (
      <pattern key={id} id={`${prefix}-${id}`} width={size} height={size} patternUnits="userSpaceOnUse">
        <image href={fantasyMapAssetUrl(id)} width={size} height={size} preserveAspectRatio="xMidYMid slice" />
      </pattern>
    ))}
    <pattern id={`${prefix}-boards`} width={floor} height={floor} patternUnits="userSpaceOnUse">
      <image href={fantasyMapAssetUrl('floor-boards')} width={floor} height={floor} preserveAspectRatio="none" />
    </pattern>
    <pattern id={`${prefix}-flags`} width={floor} height={floor} patternUnits="userSpaceOnUse">
      <image href={fantasyMapAssetUrl('floor-flagstone')} width={floor} height={floor} preserveAspectRatio="none" />
    </pattern>
    <filter id={`${prefix}-cast`} x="-30%" y="-30%" width="170%" height="170%">
      <feDropShadow dx="3.2" dy="4.2" stdDeviation="2.1" floodColor="#2a1a0c" floodOpacity="0.4" />
    </filter>
  </>
);
