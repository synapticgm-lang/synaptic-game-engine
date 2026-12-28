import React, { useEffect, useState } from 'react';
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

/** Rasterize a texture to the destination size so SVG scaling cannot leave tile seams. */
export function useRasterTexture(url: string, width: number, height: number, enabled = true): string {
  const [href, setHref] = useState(url);
  useEffect(() => {
    if (!enabled || width < 2 || height < 2) {
      setHref(url);
      return;
    }
    let dead = false;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(2, Math.round(width));
      canvas.height = Math.max(2, Math.round(height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      if (!dead) setHref(canvas.toDataURL('image/png'));
    };
    img.src = url;
    return () => {
      dead = true;
    };
  }, [url, width, height, enabled]);
  return href;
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
  align,
  blend,
  feather = false,
  maskId,
}: {
  id: FantasyMapAssetId;
  x: number;
  y: number;
  w: number;
  h: number;
  opacity?: number;
  rotate?: number;
  stretch?: boolean;
  align?: string;
  blend?: 'multiply' | 'normal';
  feather?: boolean;
  maskId?: string;
}) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const image = (
    <image
      href={fantasyMapAssetUrl(id)}
      x={x}
      y={y}
      width={w}
      height={h}
      opacity={opacity}
      preserveAspectRatio={stretch ? 'none' : align ?? 'xMidYMid meet'}
      transform={rotate ? `rotate(${rotate} ${cx} ${cy})` : undefined}
      style={blend ? { mixBlendMode: blend } : undefined}
    />
  );
  if (!feather || !maskId) return image;
  return (
    <g mask={`url(#${maskId})`}>
      <defs>
        <radialGradient id={`${maskId}-grad`} cx="50%" cy="50%" r="58%">
          <stop offset="58%" stopColor="#fff" stopOpacity="1" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id={maskId}>
          <ellipse cx={cx} cy={cy} rx={w * 0.52} ry={h * 0.52} fill={`url(#${maskId}-grad)`} />
        </mask>
      </defs>
      {image}
    </g>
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
