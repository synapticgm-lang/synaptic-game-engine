import { WORLD_OUTLINES } from '@/data/worldOutlines';
import { EXTRA_WORLD_OUTLINES } from './worldOutlinesExtra';
import { ORIGINAL_LAYOUT, WORLD_MAP_PINS, applyWorldMapTweak, pickOutlineForPremise, type MapTransform } from './worldMapTweaks';
import { RAW_CAMPAIGN_BIBLES } from '@/data/campaigns/index';
const errs: string[] = []; const ok = (c: boolean, m: string) => { if (!c) errs.push(m); };
const all = [...WORLD_OUTLINES, ...EXTRA_WORLD_OUTLINES];
const layoutOf = (o: any) => Object.fromEntries(o.regions.map((r: any) => [r.id, r.x != null ? [r.x, r.y] : ORIGINAL_LAYOUT[o.id]?.[r.id]]));
const connected = (o: any) => { const seen = new Set([o.startingRegionId]); const q = [o.startingRegionId]; while (q.length) { const cur = q.pop(); const r = o.regions.find((x: any) => x.id === cur); for (const c of r?.connections ?? []) if (!seen.has(c)) { seen.add(c); q.push(c); } } return seen.size === o.regions.length; };
ok(new Set(all.map((o) => o.id)).size === all.length, 'duplicate outline id');
for (const o of all) {
  const ids = new Set(o.regions.map((r) => r.id));
  ok(ids.size === o.regions.length, `${o.id}: dup region`);
  ok(ids.has(o.startingRegionId), `${o.id}: start missing`);
  for (const r of o.regions) for (const c of r.connections) { ok(ids.has(c), `${o.id}: ${r.id}->${c} unknown`); ok(!!o.regions.find((x) => x.id === c)?.connections.includes(r.id), `${o.id}: ${r.id}->${c} not symmetric`); }
  for (const s of o.settlements) ok(ids.has(s.regionId), `${o.id}: settlement ${s.id} bad region`);
  ok(new Set(o.settlements.map((s) => s.id)).size === o.settlements.length, `${o.id}: dup settlement`);
  ok(connected(o), `${o.id}: graph not connected`);
  const L = layoutOf(o); ok(Object.values(L).every((v) => Array.isArray(v)), `${o.id}: missing x/y`);
  const pts = new Set(Object.values(L).map((v: any) => v.join(','))); ok(pts.size === o.regions.length, `${o.id}: overlapping x/y`);
  for (const t of ['flipX', 'flipY', 'rot90', 'rot180', 'rot270'] as MapTransform[]) {
    const m = applyWorldMapTweak(o, L as any, { outlineId: o.id, transform: t, drop: [o.regions[o.regions.length - 1]!.id] });
    ok(connected(m), `${o.id} ${t}+drop: disconnected`);
    ok(m.regions.every((r: any) => r.xy.every((n: number) => n >= 0 && n <= 10)), `${o.id} ${t}: out of grid`);
    ok(new Set(m.regions.map((r: any) => r.xy.join(','))).size === m.regions.length, `${o.id} ${t}: overlap`);
  }
}
const bibleIds = (RAW_CAMPAIGN_BIBLES as any[]).map((b) => b.id);
for (const id of bibleIds) ok(id in WORLD_MAP_PINS, `world ${id} not pinned`);
for (const [w, p] of Object.entries(WORLD_MAP_PINS)) { ok(bibleIds.includes(w), `pin for unknown world ${w}`); if (p.outlineId && p.outlineId !== 'premise') ok(!!all.find((o) => o.id === p.outlineId), `${w}: outline ${p.outlineId} missing`); }
const leprechaun = pickOutlineForPremise(all as any, { setting: ['region', 'rural'], biome: ['forest', 'farm'], scale: 'region', mode: 'rpg' });
const use: Record<string, number> = {}; for (const p of Object.values(WORLD_MAP_PINS)) if (p.outlineId && p.outlineId !== 'premise') use[p.outlineId] = (use[p.outlineId] ?? 0) + 1;
console.log(JSON.stringify({ outlines: all.length, worlds: bibleIds.length, pinned: Object.keys(WORLD_MAP_PINS).length, leprechaunPick: leprechaun?.id, use, errors: errs }, null, 1));
process.exit(errs.length ? 1 : 0);
