# 68 — The walk's chip-set-stale check compares the pad the pick was made on with the pad after it

**Phase:** Root-cause follow-up to the brief 66 walk STOP (1 Dec 2026). **Test code only.**  
**Depends on:** 66 on `local/runner-batch` (`20e1d950`) and docs 67 (`73e379cc`). **Land 68 before running 67.** Until 68 lands, 67's named walk will still STOP at the LitRPG 56000 T2 turn-back misfire.  
**Who does it:** Cursor, in a fresh chat  
**Gate:** none. No `src/game/` or `supabase/` change, and no gm-turn deploy.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication).

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for the fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Root cause (one line)

The walk stores the pad from *before* the previous pick (`prevChipIds = beforeChipIds`, `randomWalk.bank.ts` ~288), so the after-pad is compared with the pad from **two** picks back. A trip out and straight back (travel, then Turn back) is reported as `chip-set-stale` even though each pick changed the pad.

## Background (verified 1 Dec ~10:55 UK, `diag67-walk-turnback.txt`)

- `randomWalk.bank.ts`:
  - `prevChipIds` starts `null` (~157) and becomes `beforeChipIds` after each turn (~288);
  - `snap` (~243–261) pairs `chipActionIds: afterChipIds` with `prevChipActionIds: prevChipIds`;
  - `staleSnap` (~263–267) pairs `beforeChipIds` with `prevChipIds`;
  - then `fail = checkWalkInvariants(staleSnap) ?? checkWalkInvariants(snap)` (~268).
- `checkWalkInvariants` (`randomWalkInvariants.ts`) returns `chip-set-stale` when `stateChanged` and the sorted `prevChipActionIds` equal the sorted `chipActionIds`. `stateChanged()` (~112) already includes `currentLocation`.
- LitRPG 56000:
  - **T1** picked `exit:sp-hub-cathedral-close:travel`, and the place became "On the road between places".
    - before = the place pad (`exit:sp-hub-cathedral-close:travel`, `object:place:the stone outline of a building that is gone:search`, `INTENT_STATUS`, `INTENT_LOOK_AROUND`);
    - after = the road pad (`exit:the stone outline of a building that is gone:travel`, `object:place:On the road between places:search`, `journey:onward`, `journey:turn-back`).
  - **T2** picked `journey:turn-back`, and the place went back to the stone outline. after = the T1 before-pad, which is correct for the same place. `snap` compared it with `prevChipIds` (the T1 before-pad) and fired.
- **This is not a HERE or pad-source fault.** Travel committed and the pad changed on both picks.
- Two holes in the current pairing:
  - **Turn 1 is never checked**, because `prev` is `null`. A travel on turn 1 whose pad did not change would pass.
  - **`staleSnap` is gated wrongly.** It compares the pad shown at T (which is the after-pad of T−1) with the before-pad of T−1, but gates on whether pick **T** changed state. That is pick T−1's same-pick check with pick T's gate.

**Previous attempts:** brief 56 (the walk and the check), 60 (the `staleSnap` pairing and the setup-row option-count), 61 / failed-61 and 64 (treated this surface as an engine fault), 65 (fake writer), 66 (walk finding). HISTORY H3 (no cooldowns or repeat caps), H13 (travel) and H18 (tests pass, live fails). The PR must say how this differs: it changes which two pads are compared, not the rule, and touches no engine code.

## The compare (exactly)

For every pick, evaluate `chip-set-stale` once:

- `before` = `beforeChipIds`: the action ids of the pad the pick was made on (`chipActionIds(before, labels)`).
- `after` = `afterChipIds`: the action ids of the pad after the commit (`chipActionIds(state, offeredLabels(state))`).
- Fire `chip-set-stale` when `stateChanged(before, state)` **and** sorted `before` === sorted `after`.

This runs on turn 1 too; no `null` skip for the first pick.

Feed it through the existing `checkWalkInvariants` / `WalkTurnSnapshot` fields: `prevChipActionIds = beforeChipIds`, `chipActionIds = afterChipIds`, `stateChanged = stateChanged(before, state)`. Same invariant id, same rule. Change `randomWalkInvariants.ts` only if a snapshot field must be added, and say why in the PR.

**The two-picks-back compares** (`snap` against `prevChipIds`, and `staleSnap`'s before-pad against `prevChipIds`):
- Drop them, unless you can show a real case they catch that the same-pick compare does not.
- The expected reasoning: the pad shown at turn T is the after-pad of turn T−1 (the same state, read by `offeredLabels`). So "before(T) vs before(T−1)" is the same-pick compare of T−1 with the wrong gate. Put this reasoning, or the counter-case, in the PR.
- If `staleSnap` also feeds a different invariant (for example the brief 60 setup-row option-count), keep that use only if it catches a case the pre-pick option-count check (~163–190) and the after `snap` do not. Otherwise drop it and say why. Do not change what those other invariants test.

## Why this does not weaken chip-set-stale (brief 61 / 64 case)

The 61 / 64 failure was "a pick that changes state (travel) leaves the same action-id set". The same-pick compare is exactly that, for every pick, including turn 1, which the old wiring skipped. Only round trips stop firing, and that is correct: two picks each changed the pad. The rule, the id and the existing unit (`randomWalk.bank.ts` ~402–409: `stateChanged: true`, `['a','b','c','d']` vs `['d','c','b','a']` → `chip-set-stale`) are unchanged.

## What to build

1. **One helper owns the pairing.** In `randomWalk.bank.ts`, put the pairing in one small function (for example `staleCheckSnapshot(base, beforeChipIds, afterChipIds, changed)`) used by the walk loop and by the unit tests. No second copy.
2. **Must-fail-first unit cases** (in `randomWalk.bank.ts`, beside the existing invariant unit; no model calls, no engine state needed beyond the snapshot):
   - **Out and back:** T1 travel (before = the place pad above, after = the road pad above, `stateChanged: true`), then T2 turn-back (before = the road pad, after = the place pad, `stateChanged: true`). Using the ids from diag67, this must fail `chip-set-stale` with the **current** pairing (red first: show it) and pass after the fix.
   - **Same pick, unchanged pad:** `stateChanged: true`, before ids === after ids (any order). It must fail `chip-set-stale` before and after.
   - **Turn 1, unchanged pad:** the same as the previous case on the first pick (no previous pad). It must pass with the current pairing (the hole) and fail after the fix.
   - Keep the existing unit at ~402–409 unchanged and green.
3. **Rewire the loop** to use the helper. Remove `prevChipIds` if nothing else needs it after item 1. If the pre-pick snapshot (~187) or the retry-page snapshot (~227) still carry it, they don't evaluate `chip-set-stale` (`stateChanged` false / they return a different failure); pass the same-pick values or `null`, and say which.
4. **Re-run:** the unit tests in `randomWalk.bank.ts`, the named walk (`SGM_RANDOM_WALK_COUNT=1 SGM_RANDOM_WALK_TURNS=3`), and the default walk once.
   - Record the first remaining STOP (mode, seed, turn, picked, invariant, detail) in `C:\Users\littl\synapticgm-run-logs\68-walk-findings.md`.
   - 66's H2 journey regex (`journeyActionIdForLabel` / `normalizeJourneyActionInput`) is still present, so a later STOP related to journey ids is possible. **Do not fix it here** (brief 67).
5. **Record, do not fix**, two road-pad ids seen in diag67 (HISTORY H13 class) in `68-walk-findings.md`:
   - `exit:the stone outline of a building that is gone:travel`, which uses a display name where the exit target id should be;
   - `object:place:On the road between places:search`, which offers Search on the "between places" road state as if it were a place.

## Files you may change

- `src/__tests__/replayBank/randomWalk.bank.ts`
- `src/__tests__/replayBank/randomWalkInvariants.ts`, only if a snapshot field must be added (no change to the `chip-set-stale` rule)
- `docs/cursor-tasks/00-README.md` (tick this brief **only** if the last line is `STATUS: DONE`)

Read anything under `src/__tests__/replayBank/` and the logs named here. Read-only elsewhere. Nothing in `src/game/`, `supabase/` or the runner script.

## Acceptance criteria

- `chip-set-stale` is evaluated once per pick on (before-pad, after-pad, `stateChanged`), including turn 1.
- The out-and-back unit is red before and green after. The same-pick unchanged unit is red before and after. The turn-1 unit is green before (the hole) and red after. The existing ~402 unit is unchanged and green.
- The two-picks-back compare is gone, or kept with a shown real case.
- The named walk gets past LitRPG 56000 T2 `journey:turn-back`. The first remaining STOP and the two road ids are recorded.
- No change to the rule or the invariant id. No seed, turn-back or journey special case. No `src/game/` change.

## Forbidden

- Deleting, skipping, `.fails`-marking or loosening `chip-set-stale` or any other invariant; a new invariant id unless needed (say why).
- A special case for seed 56000, Turn back, `journey:*` ids, travel, or any place.
- Any engine change, including the journey regex (brief 67), the road ids (record only), brief 64, a catch-path rebound, a `finalOptions` stale filter, or a restamp.
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never use OneDrive. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Shipping

68 is test code, but `local/runner-batch` must still not ship until 67 is REVIEW: OK (66's H2 journey regex gone). Ship-Batch pushes the whole branch.

## Suggested model

Auto. This is a small test-only change; use the top model only if the pairing reasoning is unclear. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on `local/runner-batch`. Every commit subject starts with `[68] `. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands. Write the PR body to `C:\Users\littl\synapticgm-run-logs\68-pr-body.md` with the root cause line, the exact compare, why it doesn't weaken 61/64, the unit before/after table, the walk results, and "gm-turn deploy needed: no".

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`. If the units and wiring are done and the walk stops on a different, recorded finding, that is `STATUS: DONE`; the finding goes to Synapticgm for the next brief.
