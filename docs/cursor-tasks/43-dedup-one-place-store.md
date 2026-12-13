# 43 — One place store keyed by place id (D10)

**Phase:** De-dup, first of the Section 2 queue (run order 43, 42, 102, 103, 104, 105)  
**Depends on:** nothing unmerged (brief 40 is not a prerequisite; README proposal P-1)  
**Needed by:** 42, 31 and the Quest Library briefs 103–105  
**Who does it:** Cursor, one fresh chat, Plan then Implement  
**Model:** claude-opus-5-5-high (core state change; do not switch)  
**Time cap:** 90 minutes. **Gate:** edge twins change, so a gm-turn deploy needs John's yes. Never deploy.  

Read the README (including "Runner protocol"), `CODING.md`, `HISTORY.md` (H13, H18) and the `DUPLICATION.md` row D10 first. The Runner protocol is part of this brief: branch, plan file, red test, checks, strikes and summary all follow it.

Base: `local/runner-batch`, written against `b9f03d63` (PR #103). Line numbers are approximate; find code by name.

## Goal
Every place the player can know or reach lives on one record keyed by place id. The two plain lists beside it are deleted and become fields of that record. No behaviour change.

## Verified state (13 Dec 2026, b9f03d63)
- The place record exists: `PlaceRecord` (`types.ts` ~2492) in `state.places` (~1286), written through `placeRegistry.ts` (`ensurePlaceOnMap`, `applyWriterNewPlaces`, `canonicalPlaceKey`). It already holds name, tiers, exits, props, `questCards` and `dungeonCard`. Do not make a new store or file.
- Two string lists repeat what a place record can say:
  - `state.discoveredLocations` (fog of war; `types.ts` ~1272; default in `defaults.ts` ~167). Used by `LeftDrawer.tsx`, `choiceRanking.ts` (~141), `director.ts` (~500, ~659, ~801), `locationDiscovery.ts`, `outdoorHubs.ts` (~746), `resolveTurn.ts` (~3921, a carry-over line), `saveMigration.ts` (~145), `travelAuthority.ts` (~195).
  - `state.townsfolkPlaces` (places already given townsfolk; `types.ts` ~1201). Only `townsfolk.ts` (~63–109) touches it.
- Edge twins exist for `types.ts`, `outdoorHubs.ts` and `travelAuthority.ts`. `placeRegistry.ts` has none.
- Left alone on purpose (list them in the plan as follow-up 43b, do not touch): `locationSheet` and `previousLocationSheet` (the per-visit sheet of the current room, 38 production files; it overlaps `PlaceRecord.exits/props/roomProps`); the hub lists `hubsForBible*` (bible data, readers); the location half of `entityRegistry.ts` (a name allow-list); `placeAuthority.ts` and `worldMapAuthority.ts` (rules over the one store, no store of their own); `state.personaMood` (keyed by place, not by person).

**Previous attempts:** HISTORY H13: about 133 travel and exit commits fixed place bugs list by list. This brief removes two lists instead. The PR-style summary must say how it differs.

## What to build
Red test first, through `resolveTurnHeadless` (the live path): a seeded game travels to a new place. Assert that the place record is marked discovered, that its townsfolk were seeded once, and that `discoveredLocations` and `townsfolkPlaces` do not exist on the saved state. It fails today. Add the old-save case: a save carrying both arrays loads with the flags set on the matching records and the arrays gone.

1. `PlaceRecord` gets two optional flags: `discovered?: boolean` and `townsfolkSeeded?: boolean`. No new type.
2. `placeRegistry.ts` gets the only readers and writers: `isPlaceDiscovered`, `discoveredPlaceIds`, `markPlaceDiscovered`, `townsfolkSeededAt`, `markTownsfolkSeeded` (the plan may rename). `isLocationDiscovered` in `locationDiscovery.ts` stays the public reader and delegates.
3. Repoint every user listed above. Same ids discovered at the same moments; keep the sort order `choiceRanking.ts` uses for its key.
4. `saveMigration.ts`: replace the fog-of-war hydration (~145) with a migration that moves old arrays onto records, then drops them.
5. Delete both fields from `types.ts` and `defaults.ts`. Run `npm run sync:gm-edge` and list the twins changed.

**Plan question (answer it in the plan):** a discovered id may name an atlas settlement that has no `PlaceRecord` yet. If the only way to hold it is to invent a record (kind, biome, atlas row), STOP with the plan (`STATUS: STOP plan`) and put one question to John. `placeRegistry.ts` forbids inventing those on purpose. If an existing registration entry can create a bare record honestly, name it.

## Files you may read
The files named above, `src/game/places.ts` and `src/game/placeUtils.ts` (id helpers). Open nothing else; if you need another file, STOP and name it.

## Files you may change
- `src/game/placeRegistry.ts`, `locationDiscovery.ts`, `townsfolk.ts`, `types.ts`, `defaults.ts`, `saveMigration.ts`
- `src/components/LeftDrawer.tsx`, `src/game/choiceRanking.ts`, `director.ts`, `outdoorHubs.ts`, `travelAuthority.ts`, `resolveTurn.ts` (the one carry-over line only)
- existing tests that read the old arrays (rewrite and list old -> new)
- new replay-bank fixture `src/__tests__/replayBank/placeStore43.bank.ts`
- twins only through `npm run sync:gm-edge`; `docs/cursor-tasks/baseline/known-failing.json` only to shrink

Not allowed: anything else, the README, `DUPLICATION.md`, `HISTORY.md`, `CODING.md`, the 3 standing untracked files.

## Duplication removed (list as file:symbol in the summary)
`types.ts:GameState.discoveredLocations`, `types.ts:GameState.townsfolkPlaces`, their defaults and every array copy in the readers.

## Checks and commit
The Runner protocol checks, in order. `check:gm-edge` must print "edge copies match" after the sync. One local commit: `[43] One place store: discovered and townsfolk-seeded flags live on PlaceRecord (D10)`. Summary: `C:\Users\littl\synapticgm-run-logs\43-summary.md`.

## Real check (Synapticgm, after review; Cursor does not run it)
A person-read live game in each mode, 20 turns, travelling between at least three places: the map, exits, fog of war and townsfolk agree with the prose, nobody is introduced twice, and the options count 4 / 4 / 3 on every turn.
