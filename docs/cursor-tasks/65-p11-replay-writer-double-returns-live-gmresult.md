# 65 — The replay-bank writer double must return the live GmResult (one source: `processGmCompletion`)

**Phase:** Root-cause correction to the walk and fixtures behind briefs 57–64 (1 Dec 2026)  
**Depends on:** nothing new. Works on `local/runner-batch` as it stands (`9f71ad8e` P01 on top of `1d371257` docs 64, `491c80d0` [62], `6a9e576e`/`e1f46a7c` [46], `aec4c116` [63]). Do not revert any of them. Do not revert #98, #99 or #100.  
**Supersedes:** brief **64** for the RPG seed 56001 turn 3 `chip-set-stale` finding (and brief 61 before it). That finding came from the incomplete double, not from travel or the affordance source. Do not implement 64 as the travel fix. Do not delete 64.  
**Who does it:** Cursor, in a fresh chat  
**Gate:** no gm-turn deploy. This brief changes test code only; nothing under `src/game/` or `supabase/` changes.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md row D21 (the GmResult shape), which this brief removes.

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for the fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Root cause (one line)

The replay-bank writer double (`src/__tests__/replayBank/writerQueue.ts`, `mockAiService(...).callGm`, about line 108) returns a hand-built `{ text, systemLog: [] }` instead of a `GmResult`. It has no `rolls` and no `imagePrompt`, so every headless turn throws at `resolveTurn.ts` about line 2610 (`...result.rolls.map(...)`), lands in the catch at about line 4247 (`keepGmReplyAfterClientError`), and skips `commitOfferedTurn`. The live `callGm` always returns `processGmCompletion(text, state.engineMode)` (`aiServiceShared.ts`), which always sets `rolls` and `imagePrompt`.

## Goal

Every replay-bank and random-walk turn runs the **success path** of `resolveTurn`, exactly as live does, because the double returns the same `GmResult` the live game builds. After that, every fixture and the walk pass or fail for the real path. This brief is done when the double matches the live contract and the real results are recorded. It is **not** done by making the opening faults go green.

## Background

- `GmResult` (`src/game/aiServiceShared.ts`) is `{ text; imagePrompt: string[] | null; rolls: string[]; systemLog: string[] }`. Live `callGm` (`src/game/aiService.ts`) builds it with `processGmCompletion` on both the proxy and direct paths. For token JSON (anything starting `{` or containing `"refs":`) it returns `{ text: raw, imagePrompt: null, rolls: [], systemLog: [] }`.
- Brief 56 (`fb945fc7`) added `minimalTokenProseFromPacket` and the current `callGm` double. Its return shape is a second, hand-written GmResult that drops two required fields. That is a duplicate source of the writer reply shape (DUPLICATION D21).
- Because of that, `resolveTurn` throws after the writer reply on every headless turn and the catch keeps the reply without committing the offered pad. Brief 61 found the throw (`result.rolls` undefined) and papered over it with a catch-path pad rebound: REVIEW STOP, tag `failed-61`. Briefs 62, 63 and 64 then treated the stale pad after RPG seed 56001 turn 3 travel (`object:place:Salt Road Waystation:search` surviving `exit:sr-hub-caravan:travel`) as an engine bug. It is the catch path.
- Proof (Synapticgm diagnosis 1 Dec, temp copy of `491c80d0`, no model calls; John verified at 10:07 UK). Logs are in `C:\Users\littl\synapticgm-run-logs\diag-1201-*.txt`:
  - The double unchanged: the named walk reproduces `rpg seed=56001 turn=3 … chip-set-stale`.
  - The double returning `imagePrompt: null, rolls: []`: the named walk instead fails `litrpg seed=56000 turn=1 picked=Search the area invariant=packet-action detail=storyteller-retry-after-pick`; `liveFail57OpeningSearch.bank.ts` fails (`expected undefined to be truthy`, about lines 120 and 144); `liveFail63LiveOpeningPad.bank.ts` fails 2 of 3 (LitRPG/tabletop `missing-action-id` turn 1; RPG "shown label has chip: Try again").
- So the greens for 57, 59, 62 and 63 and the walk progress since brief 56 were measured on the catch path. That is HISTORY H18 again (tests pass, live fails), inside the test harness itself.

**Previous attempts:** H18 (tests never ran the live path), H5/H6 (catch-path recovery is a hidden fallback), failed-61 (catch-path pad rebound), brief 64 (wrong owner: travel / HERE-bound ids, which overlaps failed-61's place-bound Look/Wait ids). The PR must say how this differs from each: this changes the double so the catch is never reached, and changes nothing in `src/game/`.

## What to build

1. **One source for the writer reply shape.** In `mockAiService(...).callGm`, build the return through the live `processGmCompletion(body, state.engineMode)` from `src/game/aiServiceShared.ts`, not through a hand-written object. Take `engineMode` from the state argument the double already receives. If a static import creates a cycle with the `vi.mock` factory, import it inside the factory (dynamic `import()`), or take it from the `actual` module if it is exported there. Do not copy the function, and do not write `{ text, imagePrompt: null, rolls: [], systemLog: [] }` by hand. If neither route works without changing a `src/game/` file, stop and name the file and the reason.
2. Leave `callGmRepair` alone unless the live repair path returns a different shape than the double. If it does, apply the same rule and name the live function it now uses.
3. **No changes in `src/game/`.** In particular, no `result.rolls?.`, `?? []` or similar guards in `resolveTurn.ts`. No change to the catch at about line 4247. No change to `checkPacketInvariants`, `randomWalkInvariants.ts` or `chip-set-stale`.
4. **Must-fail-first.** Add one small fixture, `src/__tests__/replayBank/writerDoubleGmResult.bank.ts`. It calls the mocked `callGm` the way `resolveTurn` does and asserts that the result has `Array.isArray(result.rolls)` and that `imagePrompt` is `null` or an array. It also drives one headless turn and asserts that the catch path did not run. Use an existing logger or fault record if one exists; do not add a new hook to `resolveTurn`. If no existing signal exists, assert that the turn's committed `offeredPad.turn` matches the new turn, and say so in the PR. It must fail on this branch before the fix and pass after.
5. **Re-run everything on the real path and record it.** Before and after the fix, run:
   - `npx vitest run --config vitest.replayBank.config.ts` (the whole replay bank);
   - the named walk: `SGM_RANDOM_WALK_COUNT=1 SGM_RANDOM_WALK_TURNS=3 npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts`;
   - the default walk once.

   Write `C:\Users\littl\synapticgm-run-logs\65-walk-findings.md` with three things: the before/after pass/fail list for every `liveFail*.bank.ts` file and the walk; the first walk finding (mode, seed, turn, picked, invariant, detail); and the failing assertion for each red fixture. Expected, not required: LitRPG seed 56000 turn 1 **Search the area** `packet-action` / `storyteller-retry-after-pick`, `liveFail57OpeningSearch` red, and `liveFail63LiveOpeningPad` 2 of 3 red. Whatever the real first finding is becomes the next brief, written by Synapticgm, not by the runner's auto-writer.
6. **Fixtures:** only change a fixture if it asserts on the double's own return shape. Never change an assertion, skip a test, add `.todo`/`.skip`/`.fails`, or loosen an invariant to turn a red fixture green. A fixture that goes red because the success path really is wrong stays red and is listed in `65-walk-findings.md`.
7. Tick nothing else. Tick this brief's box in `00-README.md` only when items 1–5 are done.

## Duplication to remove

D21: the hand-built writer reply in the double. After this brief, the only builder of a `GmResult` from writer text is `processGmCompletion` (live proxy, live direct and the double).

## Files you may read

- `src/__tests__/replayBank/writerQueue.ts`
- `src/game/aiServiceShared.ts` (`GmResult`, `processGmCompletion`)
- `src/game/aiService.ts` (`callGm`, `callGmRepair`; read only)
- `src/game/resolveTurn.ts` around the `result.rolls` use (about 2470–2615) and the catch (about 4240–4260); read only
- `src/__tests__/replayBank/randomWalk.bank.ts`, `randomWalkInvariants.ts` (read only)
- `src/__tests__/replayBank/liveFail57OpeningSearch.bank.ts`, `liveFail60RpgOriginOptionCount.bank.ts`, `liveFail62DndOpeningAsk.bank.ts`, `liveFail63LiveOpeningPad.bank.ts`, `liveFail97.bank.ts`, `liveFail98RpgEarlyEnd.bank.ts` (read; change only per item 6)
- `vitest.replayBank.config.ts`
- `C:\Users\littl\synapticgm-run-logs\diag-1201-*.txt`, `62-walk-findings.md`, `63-walk-findings.md`
- `docs/cursor-tasks/HISTORY.md` (H5, H6, H18), `61-*.md`, `64-*.md` (for what not to repeat)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/__tests__/replayBank/writerQueue.ts`
- the new fixture `src/__tests__/replayBank/writerDoubleGmResult.bank.ts`
- a replay-bank fixture only per item 6
- `docs/cursor-tasks/00-README.md` (tick this brief)

Nothing in `src/game/`, `supabase/`, `scripts/` or the runner script.

## Edge twins

None. No `src/game/` file changes, so no `sync:gm-edge` and no gm-turn deploy. Say so in the PR body.

## Acceptance criteria

- `mockAiService(...).callGm` returns `processGmCompletion(...)` output. There is no hand-built GmResult in `writerQueue.ts` (show the `rg` for `rolls:` / `imagePrompt:` in that file).
- `writerDoubleGmResult.bank.ts` is red before and green after.
- Headless turns run the success path (no `keepGmReplyAfterClientError` from a missing field).
- `65-walk-findings.md` lists the real before/after results. The RPG 56001 turn 3 `chip-set-stale` either no longer appears, or appears on the success path (then say so plainly; it is then a real finding for the next brief).
- No change in `src/game/`; no `?.` guard; no weakened invariant; nothing skipped; no failed-61 rebound.

## How to verify

- `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/writerDoubleGmResult.bank.ts`: red before, green after.
- The whole replay bank and both walks, as in item 5, before and after.
- `git diff --stat` shows only the allowed files.
- Real check (Synapticgm or John, after review; Cursor doesn't run it): none for this brief on its own. It changes no game code. The person-read live 4/4/3 waits for the brief that fixes the first real finding.

## Forbidden

- `result.rolls?.`, `?? []` or any guard in `resolveTurn.ts`; any change to the catch path; reviving failed-61's catch-path pad rebound.
- Weakening `chip-set-stale`, `packet-action`, `missing-action-id` or any packet or walk invariant; skipping or `.fails`-marking a test.
- A second GmResult builder, a copy of `processGmCompletion`, or a phrase list or regex to shape writer text.
- Fixing the opening Search / Try again / missing-action-id faults in this brief. Record them; they are the next brief.
- Implementing brief 64.
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never use OneDrive. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Shipping warning (read, do not act)

`aec4c116` [63] is **not REVIEW OK** and must not ship. It adds a second pad rebuild (`restampLiveOpeningPad`) and phrase regexes (H2/H7), and its fixture green came from the catch path. `491c80d0` [62] and P01 `9f71ad8e` have no REVIEW: OK either. The runner's Ship-Batch pushes the **whole** branch, so shipping anything now would send [63] and [62] out with [46] and P01. This brief does not change the runner script; John and Synapticgm decide what ships.

## Suggested model

Top model to plan (3–6 lines: the one-line root cause, `processGmCompletion` as the one source, the must-fail-first fixture, and that `src/game/` is untouched). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on `local/runner-batch`. One PR for this brief only. Every commit subject starts with `[65] `. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands from this Cursor session.

Write the PR body to `C:\Users\littl\synapticgm-run-logs\65-pr-body.md`. It should have the root cause line; "How this differs from earlier attempts" (H18, H5/H6, failed-61, brief 64); the before/after fixture and walk table; and "gm-turn deploy needed: no".

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`. If the double is fixed and the real findings are recorded, the honest line is `STATUS: STOP real-path findings recorded (see 65-walk-findings.md) <commit sha>`, so that nothing ships and Synapticgm writes the next brief from the real finding.
