> PRECHECK 24 Oct (box copy /workspace/audit/r, 20 Oct snapshot): corrected world count: there are 41 bibles in RAW_CAMPAIGN_BIBLES (38 premade + 3 blank canvases), not 39; prep pins 28 to an outline, 10 PYOA = null (no world map), 3 blanks by premise. Phase B is STALE: the interior layouts are already generated — 42 families x 3 variants (arcology 6) in `prep/maps/gemini/*.json` (prompts in prep/gemini-docs). Box check: 39 clean; dwarven-hall v2, sky-island-manor v0+v2, wizard-academy v1 have rooms unreachable from the entry — fix or drop before import. Copy prep/maps/gemini to docs/orders/fix-23oct/layouts/ instead of re-running Gemini.

# Order 5 — Maps: premade layouts that get tweaked per world (approved 23 Oct)

## History (what John asked, what was built, what was tried)
- 15 Aug: "maps like other MMO/RPG games": see the whole dungeon outline, unexplored parts greyed (fog of war).
- 21-23 Aug: indoor maps like Resident Evil: full building outline, visited rooms unshaded, unvisited shaded, possible secret paths shown but found by skill; rooms not equal squares (build 20p varied footprints).
- 28 Sep (agreed): maps are GENERATED from the game's existing premade templates, not new systems. Templates for everything you can enter, incl. vehicles; on first visit the engine picks + layers templates (multi-storey), decides connections, may add a secret room, caches on the card; dungeon theme follows the world-grid biome. docs/TEMPLATE-MAP.md written. Manus backup searched for boat/cart/train/tower/mine/sewer layouts: none found -> docs/GEMINI-LAYOUT-PROMPTS.md written (outputs never imported as layouts).
- 29 Sep-1 Oct (built): placeTemplates.ts (29r) — 7 building insides, 4 settlement shapes, 8 vehicles; house plans with shared walls, cellars, haylofts; caves/mines/sewers/crypts use the dungeon card from existing samples; interiorGenerator tweaks (size, stacked floors, seeded extra door, one secret room).
- 15 Oct: by "maps" John means the maps players see (world map with towns, roads, you-are-here).
- Still broken (audit 23 Oct): the WORLD map has only 4 premade outlines (crescent-isles, spine-marches, grid-metro, shatter-coast); only 2 of 39 worlds pin one, the rest get one by seed hash, so Inkbound Academy / Hollow Core / Static House can open on an unrelated island map; custom worlds also get a random premade. Interior gaps: no tower/keep (multi-floor), mine, sewer, large ship, train layouts.
Not repeating: no AI-authored geometry at runtime (Slice 7 idea, never adopted), no Manus search again, no new generator — reuse worldAtlas/worldOutlines/interiorGenerator.

## Plan
Phase A (world maps): a library of premade world outlines + a per-world tweak layer.
Phase B (interiors): fill the missing interior template families via the existing Gemini prompts (output to a file/Google Doc, not chat), then import as data.

Paste into Cursor Agent (Phase A):

---
Repo as before. Do NOT commit/push/deploy. Root-cause; reuse src/data/worldOutlines.ts, src/game/worldAtlas.ts, worldMapAuthority.ts, worldMapLayout.ts. No new map generator.
1. Outline library (John 23 Oct: one template, many uses): each outline must support reuse via the tweak layer (rename, drop, add, flip/mirror, rotate 90/180, retheme by terrain/biome) so a single layout serves several worlds. Grow WORLD_OUTLINES from 4 to at least ~14 archetypes, and ADD MORE wherever variety needs it (your judgement: e.g. if after pinning, any outline serves worlds whose tweaked maps still look alike, or a world's hubs need a shape none offers, add an outline; report the final count and why). Each is each a region graph with x/y layout, tags and settlement slots (not names-only): archipelago, river-valley frontier, mountain marches, city-wards metro, single great city + hinterland, academy campus + town, vertical tower + surrounding city, underground cavern network (dungeon core), gothic valley + keep, coastal smuggler coast, frozen north, desert/wasteland highway, post-apocalyptic convoy road, court/capital + provinces. Keep the 4 existing ones (ids unchanged, old saves load).
2. Tweak layer (the "tweakable" part): an outline is a template; a world supplies `worldMap: { outlineId, rename: {slot->name}, drop: [slot], add: [{slot, kind, regionId}], hubs: {hubId->slot}, transform?: 'none'|'flipX'|'flipY'|'rot90'|'rot180'|'rot270', retheme?: {terrain->terrain} }` in its skeleton. instantiateWorldAtlas applies the tweak deterministically (seeded), so every world gets its own named map from a shared layout.
3. Pin every world (41 bibles: 28 to an outline, 10 PYOA null, 3 blank canvases by premise) to an outline + tweak whose hubs contain that world's hubs (test it: every bible hub resolves to a map cell). 
4. Picker: pickWorldOutline must never fall back to an unrelated outline. Custom/BYOW worlds choose by premise tags (setting kind, biome, scale) via a scoring table over outline tags, not a seeded hash; the BYOW expand step (separate order) will write the same worldMap block.
5. Player map: WorldMapModal shows the tweaked atlas with fog-of-war (unvisited regions outlined/greyed, you-are-here), consistent with the dungeon/indoor RE-style view.
6. Old saves: a save with an atlas keeps it; a save without one gets its world's pinned outline.
Acceptance:
- 14+ outlines (more if variety needs it, justified in report); flip/rotate/retheme transforms tested (geometry stays valid, links preserved); all 41 bibles resolved (28 pinned, 10 PYOA null, 3 by premise); test: each world's hubs all on its map; no world uses another world's hub names.
- Inkbound Academy -> academy outline, Hollow Core -> cavern outline, Ascending Spire -> tower outline, Static House -> gothic/house-valley (test).
- Same seed + world = identical map; two worlds sharing an outline get different names/drops (test).
- pickWorldOutline has no random/hash fallback path (test + code read).
- Old-save fixture loads unchanged.
- vitest + typecheck + edge --check green.
---

Phase B (interiors), after A is green:
1. ALREADY DONE on the box (prep/maps/gemini, 42 families): copy them to docs/orders/fix-23oct/layouts/. Only if a family is missing: run the existing docs/GEMINI-LAYOUT-PROMPTS.md blocks (tower/keep, mine, sewer, ship, train; boat/cart already exist in placeTemplates) with the instruction to write the JSON into a Google Doc or file and reply only with the link and count (John's 23 Oct rule). John or the assistant pastes the result into docs/orders/fix-23oct/layouts/*.json.
2. Cursor imports them into placeTemplates.ts as InteriorRoomSpec data (validated: entry room, links symmetric, no overlaps per floor, stairs connect floors) and registers them with interiorGenerator by reuse tags.
Same reuse rule for interiors: each family template must work flipped/rotated/rethemed; add variants where needed.
Acceptance: each family has >=3 variants; a tower card stacks >=3 floors; a mine/sewer card uses the new family not the ruin layout; validator test passes on every template.

## Prep done on the box (23 Oct) — copy to the laptop before Phase A
- `prep/maps/worldOutlinesExtra.ts`: 12 new outlines (16 total with the 4 originals), WorldOutlineDef shape + x/y + tags: river-valley-frontier, walled-city-wards, great-city-hinterland, academy-campus, spire-city, cavern-network, gothic-valley-keep, frozen-north, desert-frontier, convoy-road, court-provinces, star-lanes.
- `prep/maps/worldMapTweaks.ts`: WorldMapTweak type, x/y for the 4 originals, reference applyWorldMapTweak (rename/drop with link rewiring/add/flip/rotate/retheme), WORLD_MAP_PINS for all 41 bibles (10 PYOA stay null, 3 blanks by premise), premise scoring picker (no hash).
- `prep/maps/validate.ts` + `validate-output.json`: 0 errors (ids, symmetric links, connected, start region, settlements, x/y no overlap, all 5 transforms + drop stay connected/in-grid/non-overlapping, every bible pinned). Type-checks against src types.
- Interior prompts: `prep/gemini-interior-prompts.md` (9 families).
Phase A ETA drops ~1 h (outline data + pins done): Phase A 2.5-3.5 h, Phase B unchanged.

> PREP TESTS (24 Oct): ready-to-drop test files are in /workspace/fix-orders/prep/tests/05/ (copy to the laptop with CopyFromBox). Use them as the acceptance tests; fix only imports marked ORDER-NAMED or "check name", never weaken an assertion. See prep/tests/README.md and DRYRUN.md.
