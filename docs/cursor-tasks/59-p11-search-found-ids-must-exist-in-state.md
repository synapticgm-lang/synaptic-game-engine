# 59 — Search may only stamp found ids that exist in state after the commit

**Phase:** Root-cause follow-up to brief 57 walk STOP (30 Nov 2026)  
**Depends on:** 57, now on `local/runner-batch` as `32c635af` and `67ffa624` (rebased onto PR #99 `9ac161f2`). Brief 58 is a separate root cause (opening journal as main end); do not wait on it, and do not fix 58 here.  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy only if you change a file that has an edge twin. John (t2198u) already approved runner gm-turn deploys for this programme.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for the fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Goal

When Search commits a find, every id in `factSheet.searchFound` / `sceneFacts.searchFoundIds` is an id that `targetIdExistsInState` accepts on the post-commit state. Either the commit adds that found kit to state through the existing inventory (or loose-item) path under the same id, or Search only stamps ids that are already in state (including found-nothing). A writer may only bind those ids, as brief 51 already requires.

## Background

Brief 57 fixed the opening Search chip (action id present; packet invariants pass). The walk then stopped on the same seed (`C:\Users\littl\synapticgm-run-logs\57-walk-findings.md`):

- LitRPG, seed **56000**, turn 1, picked `object:place:the stone outline of a building that is gone:search`.
- Invariant: `search-found` / `id-not-in-state:kit:jerkin`.
- Search stamped `kit:jerkin` on `factSheet.searchFound`, but `targetIdExistsInState` does not see that id after the commit.

`searchOutsideDungeon` in `looseItems.ts` (around 369–394) adds `loot.items` to `inventory` under whatever ids `rollLoot` assigned, then stamps `foundIds = names.map(kitFoundId)` — a second id (`kit:` + a name slug) that need not match the inventory item. The same split exists in `openSeededLootable` (around 254–255): loot is parked on the dungeon floor with `newId()`, while `searchFound` still stamps `kitFoundId(name)`. `targetIdExistsInState` in `completedEventPacket.ts` has branches for `item:`, `object:`, `place:` and so on, and then `return false`; it has no `kit:` inventory lookup. So even a correctly stored `kit:jerkin` item would currently fail the walk check.

This is the same class as HISTORY H9 / batch #93 (`kit:longsword` bound but not on the committed enum) and the LONG40 “Search inventing loot” fault. Brief 51 made the writer bind only `searchFound` ids; it introduced `kitFoundId` but left that id beside the inventory, not as the committed item id. Do not add a jerkin / longsword word list, and do not weaken 56’s `search-found` invariant.

Brief 58 (opening journal as main end) is not this brief.

**Previous attempts:** H9 (id gate vs English word sets; #93 `kit:longsword` not on the enum). Brief 51 (Search commits found-ids or found-nothing). Brief 57 (opening chip action ids only). Your PR must say how this differs from 51: 51 stamps ids for the writer; this brief makes those ids exist in state under the same id the existence check reads.

## What to build

1. **One id for a found kit.** The id stamped on `searchFoundIds` must be the same id stored on the inventory or loose-item record the commit just added (or an id already in state). Delete the split between `kitFoundId(name)` and the item’s stored id. Prefer extending the existing inventory / loose-item path in `looseItems.ts`; do not add a second kit store.
2. **`targetIdExistsInState` must accept that committed id.** If the one chosen form is `kit:…`, the existence check must look it up in inventory / loose items the same way it already looks up `item:`. Do not add a name or slug fallback, and do not special-case seed 56000.
3. **Must-fail-first fixture.** Drive LitRPG seed 56000, turn 1, “Search the area” / the `object:place:…:search` chip the same way the walk starts a game (`buildNewGameState` / `stampOpening` / `resolveTurn` or `resolveTurnHeadless`, existing writer double, no paid call). On this branch before the fix (and on `67ffa624`) the fixture must fail: `searchFound` contains `kit:jerkin` (or whatever id is stamped) and `targetIdExistsInState` is false for that id. After the fix it must pass: every `searchFound` id exists in state, or the commit is honest found-nothing. Reuse the 57 fixture host if it already builds this turn; do not add a second harness.
4. After the fix, `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts` must get past LitRPG seed 56000 turn 1 Search (named check: `SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3`, then the default walk once). If the walk then fails on a *different* invariant, do not expand this brief and do not weaken the invariant. Record it in `C:\Users\littl\synapticgm-run-logs\59-walk-findings.md` and end `STATUS: STOP walk found further engine bugs (see 59-walk-findings.md)`, except the already-known #98 opening-journal main-end case, which is brief 58 (`liveFail98RpgEarlyEnd.bank.ts` stays red until 58).
5. Brief 51’s tests still pass. Tick this brief’s checklist box in `00-README.md`.

## Duplication to remove

The second id space: `kitFoundId` slugs that are not the stored item id. One commit, one id.

## Files you may read

- `src/game/looseItems.ts` (`kitFoundId`, `stampSearchFound`, `searchOutsideDungeon` around 369–394, `openSeededLootable` around 254–255, and any other Search stamp path)
- `src/game/completedEventPacket.ts` (`targetIdExistsInState`)
- `src/game/factSheet.ts` (`searchFoundOf`) — read only unless it remaps ids
- `src/__tests__/replayBank/randomWalkInvariants.ts` (`search-found` check) — do not weaken
- `src/game/playtest51SearchCommitsFoundIds.test.ts`
- `src/__tests__/replayBank/liveFail57OpeningSearch.bank.ts` (57’s seed-56000 host, if present)
- `C:\Users\littl\synapticgm-run-logs\57-walk-findings.md`

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/game/looseItems.ts`
- `src/game/completedEventPacket.ts` (only the existence check, and only so committed search ids are seen; no new word lists)
- `src/game/playtest51SearchCommitsFoundIds.test.ts` if the committed id shape changes and 51’s assertions must follow that one source
- a seed-56000 `search-found` fixture under `src/__tests__/replayBank/` or an extension of `liveFail57OpeningSearch.bank.ts`
- `docs/cursor-tasks/00-README.md` (tick this brief)

If `looseItems.ts` or `completedEventPacket.ts` has an edge twin, run `npm run sync:gm-edge` and commit the twins. Never hand-edit a twin.

Nothing else. Do not change walk invariants, `mainQuestEnd.ts`, or opening pad construction (57).

## Edge twins

`completedEventPacket.ts` has a twin under `supabase/functions/_shared/gm/`. If you change it, run `npm run sync:gm-edge` and commit the twin. The PR must then say “gm-turn deploy needed — John’s yes required”, and `npm run check:gm-turn` must pass. If you only change `looseItems.ts` and it has no twin, say so.

## Acceptance criteria

- Fail the packet / committed ids, not the wording. No word lists or regex scrubs over “jerkin” or item names.
- The seed-56000 fixture fails before the fix and passes after. The PR shows both runs.
- After that Search, every `searchFound` id satisfies `targetIdExistsInState` on the post-commit state, or the commit is found-nothing.
- 56’s `search-found` invariant is unchanged. Brief 51 tests pass. Option counts stay 4/4/3 on judged story turns.
- `liveFail98RpgEarlyEnd.bank.ts` is left for brief 58.

## How to verify

- Sanity only, not proof: `npm run typecheck`, `npm run lint`, the new fixture, `npx vitest run src/game/playtest51SearchCommitsFoundIds.test.ts`, the walk command in “What to build” step 4, and `npm run check:gm-edge` (plus `check:gm-turn` if twins changed).
- Real check (Synapticgm or John, after review; Cursor doesn’t run it): a person-read live LitRPG game on www.synapticgm.com. A Search that finds kit must leave those ids in inventory / state, and the prose may only bind them. Count 4/4/3.

## Forbidden

- Weakening or skipping the walk’s `search-found` / `id-not-in-state` check.
- A regex or word list over item names (“jerkin”, “longsword”).
- Stamping `kit:` ids while storing the item under a different id, or a second kit map.
- Fixing brief 58 in this brief.
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Suggested model

Top model to plan (3–6 lines naming the stamp site, the inventory id, `targetIdExistsInState`, and the seed-56000 fixture). Auto to edit. Don’t switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on the runner’s local batch branch (`local/runner-batch`). One PR for this brief only. Every commit subject starts with `[59] `. Tick this brief’s checklist box in `docs/cursor-tasks/00-README.md` in the same commits. Don’t merge, don’t deploy, don’t `git push`, and don’t run `gh` write commands from this Cursor session. The runner, not this session, ships the remaining batch (57 already committed, then 58 and 59 together) and may deploy gm-turn under John’s standing yes.

Write the PR body to `C:\Users\littl\synapticgm-run-logs\59-pr-body.md`. It should cover how this differs from brief 51, the before and after fixture runs, walk results, and whether gm-turn deploy is needed.

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
