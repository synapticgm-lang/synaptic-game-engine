# 71 — The live opening legal list takes the existing LitRPG System status row (no fill)

**Phase:** Follow-up to brief 70 `STATUS: STOP` (1 Dec 2026 18:14 UK).  
**Depends on:** `local/runner-batch` HEAD after the docs commit for this brief (code parent `63525ef0`, the eight `[70]` commits).  
**Supersedes:** nothing. Do not reopen 63, 66's journey regex, 67 or 69. Do not implement 64. Do not revive 61.  
**Who does it:** Cursor, in a fresh chat, implement in this same session. Do not end in plan mode.  
**Gate:** Do not push, merge or deploy. `[63]` `aec4c116` still must not ship. 70 is **not** REVIEW OK (it ended STOP and ticked itself). A Cursor chat never deploys. gm-turn is not expected to change if only `liveOpening.ts` and the `openingEstablishment.ts` predicate change; still run `check:gm-edge` / `check:gm-turn`. `_shared/gm/openingEstablishment.ts` is a hand stub (D4) — do not hand-edit it.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules win over anything in this brief.

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source. Name the root cause in one line. Show the diff changes that source (not a downstream guard, fixture-seed special case, try/catch, fallback, phrase list, regex, or weakened invariant). Confirm no duplicate source was added, and no earlier failed fix from HISTORY.md is repeated. A patch-style fix is `STATUS: STOP` with the reason.

## Root cause (one line)

Brief 70 added Search to `legalOpeningOptions` from `collectSceneAffordances`, but that same source already emits the LitRPG System status row (`INTENT_STATUS`) and the live list does not take it. An alone LitRPG opening therefore has only Search, Look and Wait (3) against `openingChoiceCount` 4. 70 forbade filling the gap, so it stopped. This is not a fill: it is the existing typed row, taken the same way Search was.

## Evidence (Synapticgm, 1 Dec ~19:14 UK, HEAD `63525ef0`)

- `isLitrpgSystemPanelMode` (`openingEstablishment.ts:2390`) is `state.engineMode === 'litrpg'`.
- `collectSceneAffordances` (`sceneAffordances.ts:798–811`) pushes `{ label: systemStatusChip(state.systemHousing?.housing), actionId: 'INTENT_STATUS', entityId: placeEntity }` when `litrpg` and `placeEntity` is set. Default label when housing is unknown: `'Inspect the panel'` (`systemHousing.ts:307–315`). Other housings: Read the device / Look inward / Check your level / Reach into the pocket.
- `verbFromActionId` already maps `INTENT_STATUS` and `INTENT_INSPECT_PANEL` to `inspected` (`completedEventPacket.ts:468–475`). Do not add a mapping.
- `coverSceneAffordanceChips` already takes that row when `isLitrpgSystemPanelMode` (`openingEstablishment.ts:2636–2638`). `liveCoverPads` also keeps it (`:2661–2668`). The live list `legalOpeningOptions` (`liveOpening.ts:316–340`) does not. 70 only added Search via `isPlaceSearchAffordance`.
- 70 already binds against the committed place (`applySuccessfulLiveOpening` sets `currentLocation` on `placed` before `bindOpeningOptions`). Search was present on seed 56000 as `object:place:Selkham Foundation:search`, so the place was set. The System row uses the same `placeEntity` gate.
- 70 `STATUS: STOP`: LitRPG `summoned-pact` seed 56000 alone opening at Selkham Foundation, no cast, no offer; legal typed rows were Search, `INTENT_LOOK_AROUND`, `INTENT_WAIT`. `liveFail70LegalOpeningPad.bank.ts` line 34 still expects `count: 4`. Do not lower that count.
- Writer prompt list `legalOpeningActionIds` (`openingWriterNotes.ts:49`) still has neither Search nor `INTENT_STATUS`. **Out of scope here** (same as 70). `bindOpeningOptions` fills remaining slots from `legalOpeningOptions`, so an alone LitRPG pad of exactly four legal ids still shows all four even if the writer never names System. Record that the prompt list is still a hand-kept subset (D22). Do not import `liveOpening.ts` from `openingWriterNotes.ts` (cycle). Do not copy the ids into the prompt array.

## What to build

1. **Must-fail-first.** Extend `src/__tests__/replayBank/liveFail70LegalOpeningPad.bank.ts` only. On the LitRPG 56000 row, after the real `paintLiveOpeningPage` path (same host / writer double as now, not `stampOpening`):
   - `offeredPad` has exactly 4 choices and 4 chips (keep the existing count).
   - One chip has `actionId === 'INTENT_STATUS'` or `actionId === 'INTENT_INSPECT_PANEL'`.
   - That chip's label equals the `collectSceneAffordances` row's label at the same placed state (do not hard-code `'Inspect the panel'` as the only allowed label).
   - `verbFromActionId` of that id is `inspected`.
   - RPG 56001 and tabletop 56002 pads have **no** `INTENT_STATUS` / `INTENT_INSPECT_PANEL` chip.
   - Existing Search, turn, shown = stored = GM log, no `label:`, and Try again asserts stay.
   This new System assert, and the LitRPG count of 4, must be **red on this branch before the engine change**. Quote the red output. Do not create a worktree. Do not `.skip` / `.fails` / weaken.

2. **One typed take, same pattern as Search.** Export one small helper from `openingEstablishment.ts` next to `isPlaceSearchAffordance`, for example `isLitrpgSystemStatusAffordance(state, a)`, true only when `isLitrpgSystemPanelMode(state)` and `a.actionId` is `INTENT_STATUS` or `INTENT_INSPECT_PANEL`. No label test, no regex. `coverSceneAffordanceChips` calls that helper instead of its inline `INTENT_STATUS` / `INTENT_INSPECT_PANEL` take (keep the call-time import pattern; do not create a cycle). `legalOpeningOptions` takes the row from `collectSceneAffordances(state).find(...)` the same way it takes Search, using the helper, and `push`es `actionId`, `label`, `entityId` from that row. Do not construct `INTENT_STATUS` or a label by hand. Do not call `systemStatusChip` from `legalOpeningOptions`.

3. **If the row is missing at bind** on LitRPG 56000 (filtered by `storyChipTargetsAreReal`, empty place, housing, or anything else), do **not** add the id by hand and do **not** fill. Record the reason and end `STATUS: STOP`. If the cause is the same class as 70's place-before-bind, you may fix that order at the source inside the files you may change; say what you found.

4. **Do not fill, do not reorder to force System onto every LitRPG pad.** `bindOpeningOptions` keeps its own slice to `openingChoiceCount`. If a LitRPG opening already has four or more legal ids, System may be sliced off. That is not a failure of this brief. Do not change Look / Wait ids. Do not add Look / Wait from the affordance source. Do not touch Deal-with or journey code.

5. **Click the System chip** on the LitRPG 56000 painted pad through the same ActionBar-send helper the Search click uses. Expect no packet-invariant, verb `inspected`, turn advances. If that click fails for a new engine reason, `STATUS: STOP` and record it. Do not patch it here.

6. **Walk and fixtures.** Then `liveFail57`, `60`, `62`, `63`; named walk `SGM_RANDOM_WALK_COUNT=1 SGM_RANDOM_WALK_TURNS=3`; default walk once. A **new** finding goes in `C:\Users\littl\synapticgm-run-logs\71-walk-findings.md` and ends `STATUS: STOP`. Do not expand this brief. A green walk is never acceptance.

7. **Do not tick 70.** Tick README **71** only on `STATUS: DONE` after the LitRPG 56000 count is 4 with the System chip and the walks have no new finding. If you STOP, leave 71 unticked.

## Files you may change

- `src/game/liveOpening.ts` (`legalOpeningOptions` take only)
- `src/game/openingEstablishment.ts` (the shared System-status predicate, and `coverSceneAffordanceChips` calling it)
- `src/__tests__/replayBank/liveFail70LegalOpeningPad.bank.ts` (the System asserts only)
- Generated edge twins, only via `npm run sync:gm-edge` if `check:gm-edge` says they drifted. Do not hand-edit `_shared/gm/`.
- `docs/cursor-tasks/00-README.md` (tick 71 only on DONE)

## Do not change

`openingWriterNotes.ts`, `openingRequest.ts`, `finalOptions.ts`, `playTranscript.ts`, `playerOptions.ts`, `choicePipeline.ts`, `sceneAffordances.ts`, `systemHousing.ts`, `completedEventPacket.ts`, `resolveTurn.ts`, `types.ts`, `fateAutoplay.ts`, `ActionBar.tsx`, `randomWalkInvariants.ts`, `playtest06WriterMissTryAgain.test.ts`, anything journey or Deal-with.

Open nothing else. If you need another file, stop and name it and why.

## Checks

`npx vitest` on the liveFail70 bank (red, then green); `liveFail57` / `60` / `62` / `63`; named 1×3 walk; default walk once; `npm run check:gm-edge`; `npm run check:gm-turn`. Record whether typecheck/lint errors are new versus `63525ef0`. Do not fix unrelated typecheck/lint.

## Shipping

This branch still must not ship: `[63]` is in history, 66's journey regex / 67 / 69 are not accepted, 70 ended STOP. Do not push. Do not start `synapticgm-run.ps1`.

Leave the two untracked `.cursor/rules` files untracked. Commit locally; every commit subject starts with `[71]`. Write `C:\Users\littl\synapticgm-run-logs\71-pr-body.md`. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
