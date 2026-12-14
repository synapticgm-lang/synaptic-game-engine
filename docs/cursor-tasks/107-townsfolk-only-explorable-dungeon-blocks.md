# 107 — Townsfolk honour the one dungeon predicate (D-108)

**Phase:** Engine clean-up. Agreed order: map audit (done 14 Dec), 106 (done, `db11b24c`), **107**, then 108, 109 slices, 43. Do not start 108.
**Depends on:** 106 (opening place stamped from the card). Uses the audit `C:\Users\littl\synapticgm-research\map-places-audit-2026-12-14\01-map-places-audit.md` (townsfolk row, section 7 slice 1).
**Who does it:** Cursor, one fresh chat, Plan then Implement
**Model:** claude-opus-5-5-high (do not switch)
**Time cap:** 90 minutes. `townsfolk.ts` has no edge twin; if `check:gm-edge` shows one changed, stop and report.

Read the README (including "Runner protocol" and **D-108**), `CODING.md`, `HISTORY.md` and `DUPLICATION.md` (skim). The Runner protocol is part of this brief.

Base: `local/runner-batch` at `db11b24c` (after Brief 106). Gate after 106: 4,462 of 4,617 passed, 147 failing ids (the extra one is the listed flake `playtestCr1` CR1-a), TS 650 / ceiling 660. Find code by name.

## Decision
**D-108 (John, 13 Dec 2026):** every place that is not a dungeon (towns, inns, the opening place) has townsfolk; the number varies by place. The only exception is abandoned places, which start empty; their quest and restart are a later brief, not this one. So a street map (`local-area`) or a building's inside plan (`interior-plan`) must not stop townsfolk; only an explorable dungeon does. John's "Carry on" (07:00 UK, 14 Dec 2026) covers running 107.

## Fault (verified)
- `src/game/townsfolk.ts` `seedTownsfolkHere` line ~81: `if (state.activeDungeon || count === 0) return { ...state, townsfolkPlaces: [...done, key] };`
- `activeDungeon` holds three kinds of map (`placeAuthority.ts`: `isStreetMap`, `isInteriorMap`, `isExplorableDungeon`). Any set map counts as a dungeon here.
- 43c probe: after travel, Cathedral Close carries the stale `local-area` map "On the road between places", so it gets no people; Contract Hall carries an `interior-plan`. `seedTownsfolkHere` runs before the writer (`prepareWriterInputWithTownsfolk`), so the previous turn's map is still set. The audit classes this reader "explorable only"; its comment says dungeon rooms hold foes, not townsfolk.
- Worse: line 81 also records the place in `townsfolkPlaces`, so a place skipped this way is marked done and never filled on a later visit.

## Goal (root cause only)
- Line ~81 blocks only when `isExplorableDungeon(state.activeDungeon)` (import from `./placeAuthority`), or when `count === 0`. Street maps and interior plans no longer block.
- Check whether a place skipped because of a map is recorded in `townsfolkPlaces` (it is, today). Keep today's behaviour for real explorable dungeons and for `count === 0`. Do not change the opening-place rule ("the first place ever seen is recorded empty — the opening card owns it"), fight or journey skips, `populationFor`, or `townsfolkPlaces` otherwise; those belong to 43 (D-107).
- Do not add abandoned-place logic. Do not touch `mapEngine.ts` (108) or other `activeDungeon` readers (109 slices).

## Red test first
New `src/__tests__/replayBank/townsfolk107.bank.ts`, modelled on `src/__tests__/replayBank/openingPlace106.bank.ts` (same shims, writer-queue mock, `buildNewGameState` + `stampOpening`, `resolveTurnHeadless`, zero OpenRouter calls):
1. LitRPG seed 56000: `Travel toward Cathedral Close`, then `Walk on` (journey onward) to arrive at Cathedral Close. After arrival, at least one `town-*` person has `location` Cathedral Close. Seen failing before the change (record the map kind present there).
2. Tabletop seed 56002: same shape with its own travel chips; people present at the first settled place after travel.
3. Guard: inside an explorable dungeon room no townsfolk are seeded (same shape as `src/game/ttFix5.test.ts` N2 "a dungeon room seeds nobody").
Keep it as the permanent fixture (rule 23).

## Files you may read
`src/game/townsfolk.ts`, `src/game/placeAuthority.ts`, `src/game/resolveTurn.ts` (townsfolk call), `src/game/mapEngine.ts` (read only), `src/game/travelJourney.ts`, the replay bank files, `src/game/ttFix5.test.ts`, `src/game/townsfolk.test.ts`, `src/game/dungeonVariety.test.ts`, `C:\Users\littl\synapticgm-run-logs\43c-plan.md`, `43c-probe-before.txt`, `106-summary.md`, and the audit.

## Files you may change
`src/game/townsfolk.ts` (line ~81 and the import only) and the new `src/__tests__/replayBank/townsfolk107.bank.ts`. A test that fails only because it pins "no townsfolk while a street map or interior plan is set" may be rewritten in the same commit under D-108 (rule 21); list it old -> new in the plan and summary. Any other new failure is a regression: fix inside the plan or revert. More than 25 changed tests: stop and report the blast radius. Nothing else.

## Checks and commit
Runner protocol checks in order: `typecheck`, `eslint` on edited files, `check:gm-edge`, `prose:check` (offline), `test:gate`. Also run the replay bank (`npm run replay-bank`) before and after and list changed results. Stub walk (`node ./node_modules/vite-node/vite-node.mjs --config vite.config.ts scripts/stub-walk.ts -- --mode <mode> --seed <n> --picks ...`) for litrpg 56000, rpg 56001 and dnd 56002: counts 4 / 4 / 3. Up to 3 edit-and-run cycles on this one approach; two strikes means stop.
One local commit: `[107] Townsfolk: only an explorable dungeon blocks seeding (D-108)`. No push.
Summary: `C:\Users\littl\synapticgm-run-logs\107-summary.md` with red-before evidence, gate before/after counts, TS count, tests re-approved old -> new, and suspect lines. Last line of the summary file and of the reply exactly `STATUS: DONE <summary path>` or `STATUS: STOP <reason>`.
