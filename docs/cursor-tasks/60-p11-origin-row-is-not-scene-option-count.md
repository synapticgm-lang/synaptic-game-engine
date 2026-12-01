# 60 — After an RPG origin is settled, option-count must not judge the origin row as a scene pad

**Phase:** Root-cause follow-up to brief 59 walk STOP (30 Nov 2026)
**Depends on:** 59, now on `local/runner-batch` as `1782bd3f` (search-found ids in state). Brief 59's own fix is separate; do not reopen kit ids here, and do not wait on a 59 self-review to start.
**Who does it:** Cursor, in a fresh chat
**Gate:** gm-turn deploy only if you change a file that has an edge twin. John (t2198u) already approved runner gm-turn deploys for this programme.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for the fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Goal

Picking an RPG origin chip (`origin:acolyte` / `Origin: Acolyte` on seed 56001 turn 1) must not fail the walk's `option-count` invariant. The origin row is a setup pad (every SRD background plus Quick start — five chips by design) and is not a scene pad. After the origin is recorded, the first *scene* pad must still be exactly 4. The `option-count` check on real scene pads stays strict.

## Background

Brief 59 fixed `search-found` / `id-not-in-state:kit:jerkin` and the named walk (`SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3`) got past LitRPG seed 56000 Search. It then stopped on a different bug, recorded in `C:\Users\littl\synapticgm-run-logs\59-walk-findings.md`:

| mode | seed | turn | picked | invariant | detail |
|---|---|---|---|---|---|
| rpg | 56001 | 1 | `origin:acolyte` | `option-count` | `got 5 want 4` — after picking an RPG origin chip, the pad had 5 options instead of 4 |

The walk (`randomWalk.bank.ts`) does `checkWalkInvariants(staleSnap) ?? checkWalkInvariants(snap)`. `staleSnap` reuses the *after* state but sets `chipActionIds` to the pad *before* the pick (`beforeChipIds`). For this turn that before-pad is `originPad`: four SRD backgrounds plus `Quick start` — five chips, as `rpgOrigin.ts` and the T10W / T10D tests require.

`checkWalkInvariants` skips `option-count` when `isSetupOption(state, pickedLabel)` is true. `isSetupOption` / `setupOptionLabels` in `finalOptions.ts` only add `originPad(state)` while `isOriginOpen(state)` is true (`opening` complete, `character.origin` empty). After `settleOrigin`, the origin is recorded, `originPad` returns null, and the just-clicked `Origin: Acolyte` label is no longer classified as setup. The stale-pad check therefore judges the five-chip origin row against `sceneOptionCount` (4). That is the source.

This is not "the origin row should have 4 chips." Capping `originPad`, or adding another slice / filler / FOURSLOT layer, repeats HISTORY H1 (the count already has too many homes; brief 13 made `finalSceneOptions` / `sceneOptionCount` the one scene count). Do not special-case seed 56001. Class and inn-book setup chips have the same "offer closed, so the clicked setup chip no longer looks like setup" hole; fix that in the one `isSetupOption` predicate, not only for origin.

After the classification is fixed, the first *scene* pad following the origin pick must still be exactly 4, via the existing `finalSceneOptions` path. If that scene pad is still short or long, that is a different finding: record it and STATUS: STOP; do not weaken `option-count`.

**Previous attempts:** HISTORY H1 (option count 4/4/3; FOURSLOT and filler layers; PR #37 "4 pads" while an offer is open). T10W / T10D already require origin chips alone until recorded, then a scene pad. Brief 13 / `finalOptions.ts` already owns the scene count. Your PR must say how this differs from H1: you are not adding a sixth cap, and you are not shrinking the origin offer.

## What to build

1. **One setup predicate that still recognises a setup chip after the offer closes.** Extend `isSetupOption` / `setupOptionLabels` in `finalOptions.ts` (or a helper it already owns, fed by `rpgOrigin.ts` / the existing class and inn-book pad builders) so a just-settled origin, class, or inn-book chip is still a setup option. Scene chips stay scene chips. Do not add a second "is this setup?" function in the walk.
2. **Do not cap the origin row to 4.** `originPad` stays every background plus Quick start while the offer is open. `sceneOptionCount` / `finalSceneOptions` remain the only scene-pad count.
3. **Must-fail-first fixture.** Drive RPG seed 56001, turn 1, the `origin:acolyte` / `Origin: Acolyte` chip the same way the walk starts a game (`buildNewGameState` / `stampOpening` / `resolveTurnHeadless`, existing writer double, no paid call). On this branch before the fix the fixture must fail the same way the walk does: `option-count` `got 5 want 4` on that pick (the stale / before-pad check). After the fix it must pass: that origin pick is not an `option-count` failure, and the first scene pad after settle has exactly 4 options. Put the fixture under `src/__tests__/replayBank/`. Reuse the walk helpers if they are already exported; do not add a second harness, and do not special-case the seed inside `finalOptions.ts`.
4. After the fix, `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts` must get past RPG seed 56001 turn 1 `origin:acolyte` (named check: `SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3`, then the default walk once). If the walk then fails on a *different* invariant, seed or turn, do not expand this brief and do not weaken the invariant. Record it in `C:\Users\littl\synapticgm-run-logs\60-walk-findings.md` and end `STATUS: STOP walk found further engine bugs (see 60-walk-findings.md)`.
5. T10W / T10D origin-pad tests still pass. Tick this brief's checklist box in `00-README.md`.

## Duplication to remove

The missing classification after settle: a setup chip is only "setup" while the offer is open. One predicate, all setup families (origin, class, inn-book). No extra option-count layer.

## Files you may read

- `src/game/finalOptions.ts` (`isSetupOption`, `setupOptionLabels`, `sceneOptionCount`, `finalSceneOptions`)
- `src/game/rules/rpgOrigin.ts` (`originPad`, `isOriginOpen`, `settleOrigin`, `originChip`)
- `src/__tests__/replayBank/randomWalk.bank.ts` (`offeredLabels`, `chipActionIds`, `staleSnap` / `snap` around the `checkWalkInvariants` call)
- `src/__tests__/replayBank/randomWalkInvariants.ts` (`option-count` check) — do not weaken
- `src/game/storyRpgProgress.ts` (where `settleOrigin` is applied)
- `src/game/playtestT10W.test.ts`, `src/game/playtestT10DChips.test.ts`
- `C:\Users\littl\synapticgm-run-logs\59-walk-findings.md`
- `docs/cursor-tasks/HISTORY.md` (H1)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/game/finalOptions.ts`
- `src/game/rules/rpgOrigin.ts` only if `isSetupOption` needs a typed origin-chip helper from the existing source (no second origin list)
- the class / inn-book pad module only if the same helper must be asked there, and only for classification, not a new cap
- a must-fail-first fixture under `src/__tests__/replayBank/` (for example `liveFail60RpgOriginOptionCount.bank.ts`)
- `docs/cursor-tasks/00-README.md` (tick this brief)

If a changed `src/game/` file has an edge twin, run `npm run sync:gm-edge` and commit the twins. Never hand-edit a twin.

Nothing else. Do not change the walk's `option-count` invariant, do not cap `originPad` to four, do not edit `looseItems.ts` or brief 59's kit-id path.

## Edge twins

`finalOptions.ts` and `rpgOrigin.ts` may have twins under `supabase/functions/_shared/gm/`. If you change a source that has a twin, `npm run sync:gm-edge` and `npm run check:gm-edge`. If gm-turn imports the changed module, `npm run check:gm-turn`. Say in the PR body whether a gm-turn deploy is needed.

## Acceptance criteria

- The seed-56001 turn 1 `origin:acolyte` fixture fails on this branch before the fix and passes after.
- After the origin is settled, `option-count` does not fire on the origin row. The first scene pad has exactly 4 options (`sceneOptionCount` for RPG).
- The named walk gets past that turn. A later, different walk failure is recorded, not swallowed.
- No new option-count implementation; no origin-row cap; no seed-56001 special case; no weakened invariant.
- T10W / T10D still pass. Checklist box ticked.

## How to verify

- `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/liveFail60RpgOriginOptionCount.bank.ts` (or the path you added): red before, green after.
- Named walk: `SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3` `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts`, then the default walk once.
- The T10W / T10D origin tests above.
- `npm run check:gm-edge` (and `check:gm-turn` if gm-turn changed).
- Real check (Synapticgm or John, after review; Cursor doesn't run it): a person-read live RPG game on www.synapticgm.com. After Origin: Acolyte (or any origin), the next *scene* pad is exactly 4, and the origin step itself is a setup row, not a 4-chip scene. Count 4/4/3.

## Forbidden

- Weakening or skipping the walk's `option-count` check on scene pads.
- Capping `originPad` to 4, dropping Quick start, or adding a new slice / filler / FOURSLOT layer (H1).
- A special case for seed 56001, a try/catch, or a downstream guard in the walk only.
- Fixing brief 59, 58, or 57 in this brief.
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Suggested model

Top model to plan (3-6 lines naming `isSetupOption` / `setupOptionLabels`, why the stale-pad check fires after `settleOrigin`, the seed-56001 fixture, and that `originPad` stays five chips). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on the runner's local batch branch (`local/runner-batch`). One PR for this brief only. Every commit subject starts with `[60] `. Tick this brief's checklist box in `docs/cursor-tasks/00-README.md` in the same commits. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands from this Cursor session. The runner, not this session, ships the remaining batch (57-59 already committed, then 60) and may deploy gm-turn under John's standing yes.

Write the PR body to `C:\Users\littl\synapticgm-run-logs\60-pr-body.md`. It should cover how this differs from H1 and PR #37, the before and after fixture runs, walk results, and whether gm-turn deploy is needed.

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
