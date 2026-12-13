# 43 — One place store, step 1: the townsfolk-seeded flag lives on PlaceRecord (D10, D-107)

**Phase:** De-dup, first of the Section 2 queue (run order 43, 42, 102, 103, 104, 105)  
**Depends on:** nothing unmerged (brief 40 is not a prerequisite; README P-1)  
**Needed by:** 42, 31 and the Quest Library briefs 103–105  
**Who does it:** Cursor, one fresh chat, Plan then Implement  
**Model:** claude-opus-5-5-high (core state change; do not switch)  
**Time cap:** 90 minutes. **Gate:** the `types.ts` edge twin changes, so a gm-turn deploy needs John's yes. Never deploy.  

Read the README (including "Runner protocol" and decision **D-107**), `CODING.md`, `HISTORY.md` (H13, H18) and the `DUPLICATION.md` row D10 first. The Runner protocol is part of this brief: branch, plan file, red test, checks, strikes and summary all follow it.

Base: `local/runner-batch`, after the docs commit that re-scoped this brief (13 Dec 2026). Line numbers are approximate; find code by name.

**Why this brief was re-scoped (13 Dec 2026):** the first run stopped at the plan (`C:\Users\littl\synapticgm-run-logs\43-plan.md`, kept for history). `discoveredLocations` holds ids that have no `PlaceRecord` (the bible's nominal start, the road label, atlas settlements only mentioned in prose), so moving it needs a separate decision. Synapticgm chose the plan's option (c): this brief moves `townsfolkPlaces` only. `discoveredLocations` is **not touched** here; it waits for 43b.

## Goal
The "townsfolk already placed here" list becomes one flag on the place record. `GameState.townsfolkPlaces` is deleted. Nothing else about places changes.

## Decision D-107 (answers the plan question; do not stop on it)
1. **Only a place with a `PlaceRecord` can be townsfolk-seeded.** A place with no record (road labels such as "On the road between places", trip HERE, any name the registry has not registered) gets no generated townsfolk and no flag. Do not create, invent or register a record for it: no `ensurePlaceOnMap` call from the townsfolk path, no bare record.
2. **The opening place is never filled** (the rule already in the `townsfolk.ts` header). The record resolved from `state.circling?.openingPlace` through `canonicalPlaceKey` is flagged `townsfolkSeeded`, with no people, the first time `seedTownsfolkHere` runs and finds it unflagged (before the encounter and journey early returns, as today's first-call marker is). If `circling.openingPlace` does not resolve to a record **and** no record is flagged yet, flag the record for `currentLocation` instead, with no people (today's first-call rule). This replaces the "absent array means first call" marker.
3. **The flag is per record id.** Aliases of one record share it.
4. **Old saves:** in `saveMigration.ts`, each `townsfolkPlaces` entry that resolves to a record through `canonicalPlaceKey` sets that record's flag; an entry with no record (for example "on the road between places") is dropped; the array is then removed.
5. **Accepted differences (list them in the summary; they are not regressions):** a road or other record-less place never gets generated townsfolk (road population was 0–1); the opening place stays empty on a return visit. On the probe path in `43-plan.md` (LitRPG 56000, tabletop 56002, travel to Cathedral Close) Cathedral Close must still get its townsfolk on the same turn as today, with the same names (keep the townsfolk RNG key exactly as it is: `placeKey(here)`).

## Verified state (13 Dec 2026, bfb3336e)
- The place record exists: `PlaceRecord` (`types.ts` ~2492) in `state.places`, written through `placeRegistry.ts` (`ensurePlaceOnMap`, `applyWriterNewPlaces`, `canonicalPlaceKey`). Do not make a new store or file.
- `state.townsfolkPlaces` (`types.ts` ~1201, no default in `defaults.ts`, nothing in `saveMigration.ts` today) is read and written only by `townsfolk.ts` `seedTownsfolkHere` (~59–112). It stores the lowercased `currentLocation` string. The first call records its place empty; in the 43 probe that first key is "on the road between places".
- Tests that set or assert it: `townsfolk.test.ts` (~40, ~124), `npcStance.test.ts` (~33), `ttOpt3f.test.ts` (~114), `ttRcAr1.test.ts` (~147). Some JSON fixtures under `src/game/__fixtures__/` carry the old key; leave them alone (a stale key is ignored). If a test that loads one breaks because of it, route that test's state through `saveMigration` or STOP and name it.
- Edge twin: `supabase/functions/_shared/gm/types.ts` (generated). `placeRegistry.ts` and `townsfolk.ts` have none.

**Previous attempts:** HISTORY H13: about 133 travel and exit commits fixed place bugs list by list. This brief removes one list instead. The summary must say how it differs.

## What to build
Red test first, through `resolveTurnHeadless` (the live path), kept as `src/__tests__/replayBank/placeStore43.bank.ts`, seen failing before the change:
- LitRPG seed 56000 and tabletop seed 56002, `summoned-pact`: travel to Cathedral Close (`exit:sp-hub-cathedral-close:travel`, then `journey:onward`). Assert: the Cathedral Close record has `townsfolkSeeded: true` and its `town-*` people (location Cathedral Close) exist; one more turn there adds no `town-*` people; the opening place record is flagged and has no `town-*` people; no record exists for the road label; the state has no `townsfolkPlaces` key.
- Old save: a state carrying `townsfolkPlaces: ['cathedral close', 'on the road between places']` loads through `saveMigration` with the Cathedral Close flag set, nothing made for the road, and the array gone.
- Record in the summary whether `circling.openingPlace` resolves to a record at turn 1 in all three modes (LitRPG 56000, RPG 56001, tabletop 56002).

1. `PlaceRecord` gets one optional flag: `townsfolkSeeded?: boolean`. No new type.
2. `placeRegistry.ts` gets the only reader and writer: `townsfolkSeededAt(state, name)` and `markTownsfolkSeeded(state, name)` (returns the state unchanged when no record resolves). The plan may rename them.
3. `townsfolk.ts` `seedTownsfolkHere` uses them as D-107 says. Keep every other path as it is (encounter, journey, dungeon, empty roll, the RNG key, the people it makes).
4. `saveMigration.ts`: the old-save migration in D-107 point 4.
5. Delete `townsfolkPlaces` from `types.ts`. Run `npm run sync:gm-edge` and list the twins changed.

## Not in this brief (follow-up 43b; do not touch)
`discoveredLocations` and all its readers (`locationDiscovery.ts`, `LeftDrawer.tsx`, `choiceRanking.ts`, `director.ts`, `outdoorHubs.ts`, `travelAuthority.ts`, `resolveTurn.ts`, its `defaults.ts` line and its `saveMigration.ts` hydration). Also `locationSheet` / `previousLocationSheet`, `hubsForBible*`, the location half of `entityRegistry.ts`, `placeAuthority.ts`, `worldMapAuthority.ts`, `state.personaMood`.

## Files you may read
`townsfolk.ts`, `placeRegistry.ts`, `types.ts`, `saveMigration.ts`, `places.ts`, `placeUtils.ts`, `travelJourney.ts` (`isRoadLabel`, `isTripHere` only), the four tests above, one existing replay-bank fixture and the headless harness it imports (for the pattern). Open nothing else; if you need another file, STOP and name it.

## Files you may change
- `src/game/types.ts`, `placeRegistry.ts`, `townsfolk.ts`, `saveMigration.ts`
- `townsfolk.test.ts`, `npcStance.test.ts`, `ttOpt3f.test.ts`, `ttRcAr1.test.ts` (rewrite to the flag; list old -> new, citing D-107)
- new replay-bank fixture `src/__tests__/replayBank/placeStore43.bank.ts`
- twins only through `npm run sync:gm-edge`; `docs/cursor-tasks/baseline/known-failing.json` only to shrink

Not allowed: anything else, including `discoveredLocations` code, the JSON fixtures, the README, `DUPLICATION.md`, `HISTORY.md`, `CODING.md` and the 3 standing untracked files.

## When to stop at the plan
Implement in the same session. Stop with `STATUS: STOP plan` only if the plan needs a file outside the list above, an invented or newly registered place record, a change to `discoveredLocations`, or a behaviour change beyond D-107 point 5 (for example Cathedral Close getting different people, or on a different turn). The record-less places question is already answered by D-107; it is not a reason to stop.

## Duplication removed (list as file:symbol in the summary)
`types.ts:GameState.townsfolkPlaces` (and its twin) and the array copies in `townsfolk.ts:seedTownsfolkHere`.

## Checks and commit
The Runner protocol checks, in order. `check:gm-edge` must print "edge copies match" after the sync. One local commit: `[43] One place store step 1: townsfolk-seeded flag lives on PlaceRecord (D10, D-107)`. Plan: `C:\Users\littl\synapticgm-run-logs\43c-plan.md`. Summary: `C:\Users\littl\synapticgm-run-logs\43c-summary.md`.

## Real check (Synapticgm, after review; Cursor does not run it)
A person-read live game in each mode, 20 turns, travelling between at least three places: townsfolk appear once per place, never at the opening place or on the road, nobody is introduced twice, and the options count 4 / 4 / 3 on every turn.
