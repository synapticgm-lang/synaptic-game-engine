# 61 — After travel that changes place, the next chip-set must not be the previous turn's

**Phase:** Root-cause follow-up to brief 60 walk STOP (30 Nov 2026)
**Depends on:** 60, now on `local/runner-batch` as `eb9fb40c` / `47433c2b` (origin row is not scene option-count). Brief 60's own fix is separate; do not reopen setup predicates here, and do not wait on a 60 self-review to start.
**Who does it:** Cursor, in a fresh chat
**Gate:** gm-turn deploy only if you change a file that has an edge twin. John (t2198u) already approved runner gm-turn deploys for this programme.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for the fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Goal

When a travel pick commits a place (or journey) change that the walk treats as `stateChanged`, the next offered pad's chip **action ids** must not be identical to the previous turn's. Picking `exit:sr-hub-caravan:travel` on RPG seed 56001 turn 3 must not fail `chip-set-stale`. The walk's `chip-set-stale` check stays strict.

## Background

Brief 60 fixed RPG origin `option-count` after settle. The named walk (`SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3`) got past seed 56001 turn 1 origin, then stopped on a different bug, recorded in `C:\Users\littl\synapticgm-run-logs\60-walk-findings.md`:

| mode | seed | turn | picked | invariant | detail |
|---|---|---|---|---|---|
| rpg | 56001 | 3 | `exit:sr-hub-caravan:travel` | `chip-set-stale` | same chip-set as previous turn after travel / Look around / Wait / Search pad |

Packet note from the fail: Place the back streets · outdoor; roads Salt Road Waystation; Consul Caravan Camp.

The walk (`randomWalk.bank.ts`) sets `stateChanged` when location, XP, HP, quests, encounter, present, playPhase, origin or class change. After the pick it compares sorted `chipActionIds` on the new pad to `prevChipActionIds`. If both are non-empty and equal while `stateChanged` is true, `checkWalkInvariants` returns `chip-set-stale` (`randomWalkInvariants.ts`). That check is correct: a world move with an unchanged action-id set means the next pad was not rebuilt from the committed scene.

`collectSceneAffordances` already keys Search as `object:place:${currentLocation}:search` and travel as `exit:…:travel`, but Look around / Wait use fixed `INTENT_LOOK_AROUND` / `INTENT_WAIT` (entityId carries the place; the walk compares **actionId** only). After a travel that changes place, those fixed ids alone are not enough to make the set differ — Search place and travel exits (including not re-offering the hub just arrived at, or advancing the journey pad) must actually change with committed HERE. Brief 48 closed bearings / Pursue following the player; it did not close this walk invariant when Look / Wait / Search / travel action ids stay bit-identical after `exit:…:travel`.

This is not "allow the same pad after travel." Do not skip `chip-set-stale`, do not special-case seed 56001, and do not re-add a cooldown or streak starve (HISTORY H3 / brief 19). Do not invent a second pad builder beside `commitOfferedPad` / `commitOfferedTurn` / `collectSceneAffordances`.

**Previous attempts:** HISTORY H3 (cooldowns and streak caps that hid repeats — never re-add). H13 (travel bounce from reading English out of action ids; hub key vs display name). Brief 48 (next options from the scene after the committed action — bearings / Pursue). Brief 56 (chip-set must change after a state-changing pick). Your PR must say how this differs from 48 and H3: you fix the post-travel action-id set at the affordance / pad-commit source so HERE-bound chips and exits reflect the committed place; you do not hide chips with a cooldown.

## What to build

1. **One source for post-travel chip action ids.** After a committed travel pick that changes place (or puts the journey underway so HERE / exits change), `commitOfferedTurn` → `commitOfferedPad` → `collectSceneAffordances` (and travel exit rows from the existing travel / hub path) must produce a chip action-id set that differs from the previous turn. Prefer extending the existing affordance action ids so HERE-bound scene chips (Look / Wait / Search) and travel exits reflect the committed place — e.g. place on the action id where the walk (and legality) already need place, or drop / replace the exit just taken so the arrived / underway pad is not the same four ids. Do not add a second "stale chip" filter in the walk.
2. **Do not weaken `chip-set-stale`.** Legal repeats that still belong on the new scene may stay and be ranked lower (brief 19); an identical full action-id set after a state-changing travel must still fail the invariant until the pad source is fixed.
3. **Must-fail-first fixture.** Drive RPG seed 56001 through the same start path as the walk (`buildNewGameState` / `stampOpening` / `resolveTurnHeadless`, existing writer double, no paid call), including the origin settle that brief 60 already covers, until turn 3's `exit:sr-hub-caravan:travel` pick (or the same travel chip the walk picks on that seed). On this branch before the fix the fixture must fail the same way the walk does: `chip-set-stale` on that pick. After the fix it must pass: that travel pick is not a `chip-set-stale` failure, and the next pad's action ids differ from the previous turn's while still obeying 4/4/3 on scene pads. Put the fixture under `src/__tests__/replayBank/`. Reuse walk helpers if they are already exported; do not add a second harness, and do not special-case the seed inside `sceneAffordances.ts` or the walk.
4. After the fix, `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts` must get past RPG seed 56001 turn 3 that travel pick (named check: `SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3`, then the default walk once). If the walk then fails on a *different* invariant, seed or turn, do not expand this brief and do not weaken the invariant. Record it in `C:\Users\littl\synapticgm-run-logs\61-walk-findings.md` and end `STATUS: STOP walk found further engine bugs (see 61-walk-findings.md)`.
5. Brief 48 / 56 / 60 related tests still pass. Tick this brief's checklist box in `00-README.md`.

## Duplication to remove

None expected, other than any second "did the chip set change after travel?" check you would otherwise add beside the walk invariant. One pad source; the walk only reads it.

## Files you may read

- `src/game/sceneAffordances.ts` (Look / Wait / Search / travel affordances; `INTENT_LOOK_AROUND` / `INTENT_WAIT`; Search `object:place:…:search`)
- `src/game/playTranscript.ts` (`commitOfferedPad`, `commitOfferedTurn`)
- `src/game/travelJourney.ts` (`commitTravel`, journey / arrival HERE)
- `src/game/finalOptions.ts` (`finalSceneOptions` — count only; do not add a stale filter here)
- `src/game/resolveTurn.ts` (only the post-commit `commitOfferedTurn` path — if the pad is built before location is written, that order is in scope)
- `src/__tests__/replayBank/randomWalk.bank.ts` (`stateChanged`, `chipActionIds`, `prevChipActionIds`)
- `src/__tests__/replayBank/randomWalkInvariants.ts` (`chip-set-stale`) — do not weaken
- `C:\Users\littl\synapticgm-run-logs\60-walk-findings.md`
- `docs/cursor-tasks/HISTORY.md` (H3, H13)
- `docs/cursor-tasks/48-p11-loops-from-stale-scene-state.md` (prior attempt; do not re-add cooldowns)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/game/sceneAffordances.ts`
- `src/game/playTranscript.ts` only if `commitOfferedPad` / `commitOfferedTurn` must bind action ids from the post-travel state (no second pad module)
- `src/game/travelJourney.ts` only if arrival / underway HERE or exit rows are wrong after `exit:…:travel`
- `src/game/resolveTurn.ts` only if the committed location is written after `commitOfferedTurn` (order bug); say so in the PR body
- a must-fail-first fixture under `src/__tests__/replayBank/` (for example `liveFail61RpgTravelChipSetStale.bank.ts`)
- `docs/cursor-tasks/00-README.md` (tick this brief)

If a changed `src/game/` file has an edge twin, run `npm run sync:gm-edge` and commit the twins. Never hand-edit a twin.

Nothing else. Do not change the walk's `chip-set-stale` invariant, do not reopen brief 60's setup predicate, do not edit Search found-id stamping (59).

## Edge twins

`sceneAffordances.ts` / `travelJourney.ts` / related modules may have twins under `supabase/functions/_shared/gm/`. If you change a source that has a twin, `npm run sync:gm-edge` and `npm run check:gm-edge`. If gm-turn imports the changed module, `npm run check:gm-turn`. Say in the PR body whether a gm-turn deploy is needed.

## Acceptance criteria

- The seed-56001 turn 3 `exit:sr-hub-caravan:travel` fixture fails on this branch before the fix and passes after.
- After that travel, `chip-set-stale` does not fire: next pad action ids ≠ previous turn's. Scene option count stays exactly 4 for RPG.
- The named walk gets past that turn. A later, different walk failure is recorded, not swallowed.
- No new cooldown / streak starve; no seed-56001 special case; no weakened invariant; no second pad builder.
- Checklist box ticked.

## How to verify

- `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/liveFail61RpgTravelChipSetStale.bank.ts` (or the path you added): red before, green after.
- Named walk: `SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3` `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts`, then the default walk once.
- `npm run check:gm-edge` (and `check:gm-turn` if gm-turn changed).
- Real check (Synapticgm or John, after review; Cursor doesn't run it): a person-read live RPG game on www.synapticgm.com. After Travel toward Consul Caravan Camp (or any hub travel that changes place), the next chip row is not the same four action ids as the turn before. Count 4/4/3.

## Forbidden

- Weakening or skipping the walk's `chip-set-stale` check.
- A cooldown, streak cap, or starve rule that removes legal options (H3).
- A special case for seed 56001, a try/catch, or a downstream guard in the walk only.
- Phrase / word lists over "Look around" / "Wait" / "Search" / hub names.
- Fixing brief 60, 59, 58, or 57 in this brief.
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Suggested model

Top model to plan (3–6 lines naming why action ids stay identical after `exit:sr-hub-caravan:travel`, which affordance / pad-commit / travel-HERE owner changes, the seed-56001 fixture, and that `chip-set-stale` stays). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on the runner's local batch branch (`local/runner-batch`). One PR for this brief only. Every commit subject starts with `[61] `. Tick this brief's checklist box in `docs/cursor-tasks/00-README.md` in the same commits. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands from this Cursor session. The runner, not this session, ships the remaining batch (57–60 already committed, then 61) and may deploy gm-turn under John's standing yes.

Write the PR body to `C:\Users\littl\synapticgm-run-logs\61-pr-body.md`. It should cover how this differs from brief 48 and H3, the before and after fixture runs, walk results, and whether gm-turn deploy is needed.

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
