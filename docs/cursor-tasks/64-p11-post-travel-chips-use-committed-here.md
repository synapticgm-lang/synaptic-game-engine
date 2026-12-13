# 64 — After place-changing travel, the next pad must use committed HERE (not the previous place's Search)

**Phase:** Root-cause follow-up to brief 62 / 63 walk STOP (1 Dec 2026)  
**Depends on:** 63 on `local/runner-batch` (`aec4c116` — live opening pad is the shown pad). Brief **61** owns the same walk surface but **did not land**: REVIEW STOP 08:29 UK 1 Dec; commits only at local tag `failed-61` (`0443ff92`). That attempt rebound `commitOfferedTurn` on a catch path to paper over an undefined `result.rolls` throw — **do not revive it**. Brief 62's own Ask fix is separate; this brief is only the travel `chip-set-stale` finding.  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy only if you change a file that has an edge twin. John (t2198u) already approved runner gm-turn deploys for this programme.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for the fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Goal

When a travel pick commits a place change that the walk treats as `stateChanged`, the next offered pad's chip **action ids** must be built from the **committed** HERE (and exits), not from the place just left. Picking `exit:sr-hub-caravan:travel` on RPG seed 56001 turn 3 must not fail `chip-set-stale`, and must not leave `object:place:Salt Road Waystation:search` (or the exit just taken) on the arrival pad. The walk's `chip-set-stale` check stays strict.

## Background

Brief 62 fixed opening Ask on the `stampOpening` path. The named walk (`SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3`) got past LitRPG 56000, then stopped on a **new** engine finding (not 62's Ask), recorded in `C:\Users\littl\synapticgm-run-logs\62-walk-findings.md` (same stop also in `63-walk-findings.md`):

| mode | seed | turn | picked | invariant | detail |
|---|---|---|---|---|---|
| rpg | 56001 | 3 | `exit:sr-hub-caravan:travel` | `chip-set-stale` | Look/Wait/travel + **previous-place** Search (`object:place:Salt Road Waystation:search`) after place-changing travel |

After Salt Road Waystation → Consul Caravan Camp / back streets, the next chip-set still carries:

- fixed `INTENT_LOOK_AROUND` / `INTENT_WAIT`
- `exit:sr-hub-caravan:travel` (the exit just taken)
- `object:place:Salt Road Waystation:search` (HERE that was just left)

The walk (`randomWalk.bank.ts`) sets `stateChanged` when location (among other fields) changes, then compares sorted `chipActionIds` to `prevChipActionIds`. Equal non-empty sets while `stateChanged` → `chip-set-stale` (`randomWalkInvariants.ts`). That check is correct: a world move with an unchanged action-id set means the next pad was not rebuilt from the committed scene. The previous-place Search id is the smoking gun — `collectSceneAffordances` keys Search as `object:place:${currentLocation}:search`, so either the pad ran on pre-travel state, or `commitOfferedTurn` ran before travel wrote the new HERE.

This is the same class brief 61 named (HISTORY H18 / H13 after the 60 walk). Brief 48 closed bearings / Pursue following; it did not close this. Brief 63 fixed the live opening pad only and correctly STOP'd when the named walk hit this leftover.

**failed-61 (do not repeat):** tag `failed-61` / `0443ff92` changed Look/Wait action ids and, in `resolveTurn` catch, rebound `commitOfferedTurn` so a post-reply / undefined `result.rolls` throw still got a fresh pad. Self-review was REVIEW: STOP — catch-path pad rebound is a downstream patch, not a source fix of travel → HERE → affordances → `commitOfferedTurn` order. HISTORY two-strikes: do not retry that catch-path approach.

Do not skip `chip-set-stale`, do not special-case seed 56001, do not re-add a cooldown or streak starve (HISTORY H3 / brief 19), and do not invent a second pad builder beside `commitOfferedPad` / `commitOfferedTurn` / `collectSceneAffordances`.

**Previous attempts:** HISTORY H3 (cooldowns / streak caps — never re-add). H13 (travel bounce; hub key vs display name). H18 (tests / walk find a pad the live or happy path never rebuilt). Brief 48 (next options from the scene after the committed action). Brief 61 / `failed-61` (catch-path rebound). Your PR must say how this differs from **failed-61**: you fix post-travel chip action ids at the happy-path source (travel writes HERE, then the one pad commit reads that HERE for Search / exits / Look / Wait); you do **not** rebuild the pad inside a catch, and you do not paper over a `result.rolls` (or similar) throw.

## What to build

1. **One happy-path source for post-travel chip action ids.** After a committed travel pick that changes place (or puts the journey underway so HERE / exits change), the normal success path must run `commitOfferedTurn` → `commitOfferedPad` → `collectSceneAffordances` (and travel exit rows from the existing travel / hub path) against the **post-travel** state. Search must be `object:place:${committed HERE}:search`, not the place just left. The exit just taken must not remain the only / identical travel chip on the arrival pad when other exits or scene chips should differ. Prefer fixing commit order (location / journey first, then pad) and/or HERE-bound action ids on the existing affordance rows — not a second "stale chip" filter in the walk.
2. **Do not weaken `chip-set-stale`.** Legal repeats that still belong on the new scene may stay and be ranked lower (brief 19); an identical full action-id set after a state-changing travel must still fail the invariant until the pad source is fixed.
3. **No catch-path pad rebound.** Do not call `commitOfferedTurn` / rebuild the pad inside a `catch` to hide a throw. If travel or pad commit throws for a real reason (for example undefined `result.rolls`), fix that owner on the success path; do not paper over it with a catch rebuild (`failed-61`).
4. **Must-fail-first fixture.** Drive RPG seed 56001 through the same start path as the walk (`buildNewGameState` / `stampOpening` / `resolveTurnHeadless`, existing writer double, no paid call), including the origin settle that brief 60 already covers, until turn 3's `exit:sr-hub-caravan:travel` pick (or the same travel chip the walk picks on that seed). On this branch before the fix the fixture must fail the same way the walk does: `chip-set-stale` on that pick, with the next pad still carrying previous-place Search and/or the same action-id set. After the fix it must pass: that travel pick is not a `chip-set-stale` failure; next pad action ids differ from the previous turn's; Search (if offered) uses the committed HERE, not Salt Road Waystation after leaving it; scene pads still obey 4/4/3. Put the fixture under `src/__tests__/replayBank/` (for example `liveFail64RpgTravelCommittedHere.bank.ts`). Reuse walk helpers if they are already exported; do not add a second harness, and do not special-case the seed inside `sceneAffordances.ts` or the walk. Do not revive `liveFail61RpgTravelChipSetStale.bank.ts` from `failed-61` as a silent copy — one fixture for this brief.
5. After the fix, `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts` must get past RPG seed 56001 turn 3 that travel pick (named check: `SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3`, then the default walk once). If the walk then fails on a *different* invariant, seed or turn, do not expand this brief and do not weaken the invariant. Record it in `C:\Users\littl\synapticgm-run-logs\64-walk-findings.md` and end `STATUS: STOP walk found further engine bugs (see 64-walk-findings.md)`.
6. Brief 48 / 56 / 60 / 63 related tests still pass. Tick this brief's checklist box in `00-README.md`. Leave brief 61's checklist box as it is (failed attempt; this brief supersedes the work).

## Duplication to remove

None expected, other than any second "did the chip set change after travel?" check you would otherwise add beside the walk invariant, or any catch-path pad rebuild beside the happy-path `commitOfferedTurn`. One pad source; the walk only reads it.

## Files you may read

- `src/game/sceneAffordances.ts` (Look / Wait / Search / travel affordances; `INTENT_LOOK_AROUND` / `INTENT_WAIT`; Search `object:place:…:search`)
- `src/game/playTranscript.ts` (`commitOfferedPad`, `commitOfferedTurn`)
- `src/game/travelJourney.ts` (`commitTravel`, journey / arrival HERE)
- `src/game/finalOptions.ts` (`finalSceneOptions` — count only; do not add a stale filter here)
- `src/game/resolveTurn.ts` (only the **success-path** post-commit `commitOfferedTurn` / travel order — if the pad is built before location is written, that order is in scope; **do not** add catch-path rebound)
- `src/__tests__/replayBank/randomWalk.bank.ts` (`stateChanged`, `chipActionIds`, `prevChipActionIds`)
- `src/__tests__/replayBank/randomWalkInvariants.ts` (`chip-set-stale`) — do not weaken
- `C:\Users\littl\synapticgm-run-logs\62-walk-findings.md`
- `C:\Users\littl\synapticgm-run-logs\63-walk-findings.md`
- `docs/cursor-tasks/HISTORY.md` (H3, H13, H18; `failed-61`)
- `docs/cursor-tasks/61-p11-chip-set-after-travel-must-change.md` (prior brief; approach failed)
- `docs/cursor-tasks/48-p11-loops-from-stale-scene-state.md` (prior attempt; do not re-add cooldowns)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/game/sceneAffordances.ts`
- `src/game/playTranscript.ts` only if `commitOfferedPad` / `commitOfferedTurn` must bind action ids from the post-travel state (no second pad module)
- `src/game/travelJourney.ts` only if arrival / underway HERE or exit rows are wrong after `exit:…:travel`
- `src/game/resolveTurn.ts` only if the committed location is written after `commitOfferedTurn` on the **success** path (order bug); say so in the PR body. **No catch-path pad rebound.**
- a must-fail-first fixture under `src/__tests__/replayBank/` (for example `liveFail64RpgTravelCommittedHere.bank.ts`)
- `docs/cursor-tasks/00-README.md` (tick this brief)

If a changed `src/game/` file has an edge twin, run `npm run sync:gm-edge` and commit the twins. Never hand-edit a twin.

Nothing else. Do not change the walk's `chip-set-stale` invariant, do not reopen brief 60's setup predicate, do not edit Search found-id stamping (59), do not reopen brief 63's live opening pad.

## Edge twins

`sceneAffordances.ts` / `travelJourney.ts` / related modules may have twins under `supabase/functions/_shared/gm/`. If you change a source that has a twin, `npm run sync:gm-edge` and `npm run check:gm-edge`. If gm-turn imports the changed module, `npm run check:gm-turn`. Say in the PR body whether a gm-turn deploy is needed.

## Acceptance criteria

- The seed-56001 turn 3 `exit:sr-hub-caravan:travel` fixture fails on this branch before the fix and passes after.
- After that travel, `chip-set-stale` does not fire: next pad action ids ≠ previous turn's. Search (if present) uses committed HERE, not the place just left. Scene option count stays exactly 4 for RPG.
- The named walk gets past that turn. A later, different walk failure is recorded, not swallowed.
- No catch-path pad rebound; no new cooldown / streak starve; no seed-56001 special case; no weakened invariant; no second pad builder.
- Checklist box ticked for **64** only (61 stays unticked / failed).

## How to verify

- `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/liveFail64RpgTravelCommittedHere.bank.ts` (or the path you added): red before, green after.
- Named walk: `SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3` `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts`, then the default walk once.
- `npm run check:gm-edge` (and `check:gm-turn` if gm-turn changed).
- Real check (Synapticgm or John, after review; Cursor doesn't run it): a person-read live RPG game on www.synapticgm.com. After Travel toward Consul Caravan Camp (or any hub travel that changes place), the next chip row is not the same four action ids as the turn before, and Search (if offered) names the new place. Count 4/4/3.

## Forbidden

- Weakening or skipping the walk's `chip-set-stale` check.
- A cooldown, streak cap, or starve rule that removes legal options (H3).
- A special case for seed 56001, a try/catch pad rebound, or a downstream guard in the walk only (`failed-61`).
- Phrase / word lists over "Look around" / "Wait" / "Search" / hub names.
- Fixing brief 63, 62, 60, 59, or 57 in this brief.
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Suggested model

Top model to plan (3–6 lines naming why previous-place Search / the taken exit stay on the pad after `exit:sr-hub-caravan:travel`, which happy-path affordance / pad-commit / travel-HERE owner changes, that catch-path rebound is banned, the seed-56001 fixture, and that `chip-set-stale` stays). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on the runner's local batch branch (`local/runner-batch`). One PR for this brief only. Every **implementation** commit subject starts with `[64] `. This docs-only brief commit uses `docs: brief 64 (...)` (no `[64]` prefix — that marks the brief done before the fix). Tick this brief's checklist box in `docs/cursor-tasks/00-README.md` in the same implementation commits. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands from this Cursor session. The runner, not this session, ships the batch and may deploy gm-turn under John's standing yes.

Write the PR body to `C:\Users\littl\synapticgm-run-logs\64-pr-body.md`. It should cover how this differs from brief 48, brief 61 / `failed-61`, and H3; the before and after fixture runs; walk results; and whether gm-turn deploy is needed.

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
