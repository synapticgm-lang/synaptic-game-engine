# 106 — The opening place is where the run began

**Phase:** Engine clean-up (master plan, 13 Dec 2026). Order tonight: map and places audit, then 106. Do not start 107 or later.
**Depends on:** the map and places audit `C:\Users\littl\synapticgm-research\map-places-audit-2026-12-14\01-map-places-audit.md` (section 5).
**Who does it:** Cursor, one fresh chat, Plan then Implement
**Model:** claude-opus-5-5-high (do not switch)
**Time cap:** 90 minutes. Neither changed file has an edge twin expected; if `check:gm-edge` shows one changed, regenerate with `sync:gm-edge` and say so (deploy stays John's call).

Read the README (including "Runner protocol"), `CODING.md`, `HISTORY.md` and `DUPLICATION.md` (skim). The Runner protocol is part of this brief.

Base: `local/runner-batch` at `d99f208a` (after Brief 102). Gate before: 4,463 of 4,617 passed, 146 known failing ids, TS 650 / ceiling 660. Find code by name.

## Fault (verified)
- `src/game/choiceRanking.ts` `recordCirclingTurn` (~line 446) writes
  `openingPlace: mem.openingPlace ?? (state.circling ? undefined : here || undefined)`, where `here` is HERE **after** the turn.
- 43c probe: after `stampOpening`, `circling.openingPlace` is unset in all three modes. On the first travel turn (LitRPG 56000 `Travel toward Cathedral Close`) it becomes **"On the road between places"**, which has no PlaceRecord, and stays so for the run.
- The opening card place has a record in each mode (43c): LitRPG `place_the-stone-outline-of-a-building-that-is-gone` (opening HERE "the stone outline of a building that is gone"), RPG `place_a-wayside-shrine-on-the-valespire-road`, tabletop `place_contract-hall`.
- Readers that assume `openingPlace` is where the tale opens: `placeRegistry.ts` `canonicalPlaceKey` (~43, which already falls back to `openingEstablishment.card.place`), `canonicalTravelDest` (~129), `parentHubOf` (~188); `completedEventPacket.ts` `atOpeningPlace` (~1069-1074, used by `openingCastBelongsHere`); `outdoorHubs.ts` (~782). `types.ts:1200` says the opening place "is the one the card owns".
- Consequence for 43 (D-107): its opening marker reads `circling.openingPlace`; the road label resolves to no record, so the fallback flags the first destination (Cathedral Close) empty. 106 must land before 43 re-runs.

## Goal (one owner fix, no new layer)
`circling.openingPlace` is the place where the run began, stamped once, and is never a road label or trip HERE.
- Stamp source, in order: the opening card's own place `state.openingEstablishment?.card?.place` (`OpeningCardRecord.place`, types.ts ~986) when it is non-empty and not a road label; otherwise the start-of-turn HERE `lastHere` (already computed at ~366) when it is non-empty and neither `isRoadLabel` nor `isTripHere`. This is the master plan's 106 definition (start-of-turn HERE, never a road label) with the card place as the preferred source, which the audit recommends and which the parent brief names. If the plan dry run shows the card place and the opening HERE disagree in a way that moves existing tests, list it in the plan and use the source that equals a PlaceRecord; if neither does, `STATUS: STOP plan`.
- Stamp while `openingPlace` is empty, **including when `state.circling` already exists** (today's `state.circling ? undefined` branch leaves it empty in that case). Never overwrite a non-empty `openingPlace`.
- If no usable source exists on this turn, leave it empty (a later turn may fill it only from the card place, never from a road or a later HERE).
- Old saves: in `saveMigration.applySaveRepair`, clear an `openingPlace` that is a road label (`isRoadLabel`); then, if the save has `openingEstablishment.card.place`, the stamp above fills it from the card on the next recorded turn. Do not guess any other replacement. Check for import cycles before importing from `travelJourney.ts` into `saveMigration.ts`; if there is a cycle, stop and report rather than copying the road-label test.
- No change to any reader.

## Red test first
New `src/__tests__/replayBank/openingPlace106.bank.ts`, modelled on `src/__tests__/replayBank/liveFail77FirstMoveNoMove.bank.ts` (same shims, writer queue mock, `buildNewGameState` + `stampOpening`, `resolveTurnHeadless`, zero OpenRouter calls):
1. LitRPG seed 56000: after the turn-1 travel chip `exit:sp-hub-cathedral-close:travel`, `state.circling?.openingPlace` equals the opening place (the card place / opening HERE "the stone outline of a building that is gone") and is not "On the road between places". Seen failing before the change.
2. Tabletop seed 56002, same shape if its turn-1 pad offers a travel chip; otherwise assert after its first recorded turn that `openingPlace` is the card place.
3. A non-travel first turn (e.g. Search or Look around at the opening) still records the opening place.
4. Old save: a state whose `circling.openingPlace` is "On the road between places" goes through `applySaveRepair` and no longer holds the road label.
Keep it as the permanent fixture (rule 23).

## Files you may read
`src/game/choiceRanking.ts`, `src/game/resolveTurn.ts` (~1997 and `stateAtTurnStart`), `src/game/placeRegistry.ts`, `src/game/completedEventPacket.ts` (~1069), `src/game/outdoorHubs.ts` (~782), `src/game/travelJourney.ts` (`isRoadLabel`, `isTripHere`), `src/game/locationName.ts`, `src/game/openingEstablishment.ts` (card place only), `src/game/types.ts`, `src/game/saveMigration.ts`, `src/game/fateAutoplay.ts` (`stampOpening`), the replay bank files, `C:\Users\littl\synapticgm-run-logs\43c-plan.md`, `43c-probe-before.txt`, and the audit file above.

## Files you may change
`src/game/choiceRanking.ts` (the `openingPlace` stamp only), `src/game/saveMigration.ts` (the road-label clear only), and the new `src/__tests__/replayBank/openingPlace106.bank.ts`. A guard test that pins the old road-label stamp may be updated only if it fails because of this change; list it old -> new in the plan and summary. Nothing else. Not `placeRegistry.ts`, not `townsfolk.ts`, not `mapEngine.ts`, not docs.

## Checks and commit
Runner protocol checks in order: `typecheck`, `eslint` on edited files, `check:gm-edge`, `prose:check` (offline), `test:gate`. Then the stub walk `npx tsx scripts/stub-walk.ts` (or how Brief 102 ran it) for litrpg 56000, rpg 56001 and dnd 56002: option counts must be 4 / 4 / 3. Up to 3 edit-and-run cycles on this one approach; two strikes means stop. More than 25 changed tests: stop and report.
One local commit: `[106] Opening place: stamp where the run began, never the road label`. No push.
Summary: `C:\Users\littl\synapticgm-run-logs\106-summary.md` with the red-before evidence, gate before/after counts, TS count, tests re-approved, and suspect lines. Last line of the reply exactly `STATUS: DONE <summary path>` or `STATUS: STOP <reason>`.
