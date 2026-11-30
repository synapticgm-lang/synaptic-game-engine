# 56 — Random-walk engine tests: hundreds of seeded games, no model calls, invariants every turn

**Phase:** Root-cause testing (second opinion, 30 Nov 2026)  
**Depends on:** 55 (the typed verb union and packet checks it asserts against)  
**Who does it:** Cursor, in a fresh chat  
**Gate:** none (tests and docs only; no gm-turn change).

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

## Goal

The engine gets played hundreds of times without a model. Each game starts from a seeded origin in each mode, picks engine chips at random for 30 turns, and checks the engine's own invariants on every turn. Bugs like #97 (`chose` becoming `unchanged`), Get bearings with no place, chip loops, XP in prose and Search inventing loot should show up here before a live game. From now on, every live failure also becomes a fixture that has to fail before its fix.

## Background

- **The replay bank only checks paths someone already played.** `src/__tests__/replayBank/` replays recorded tapes with a mocked `callGm` (`writerQueue.ts`), so it can't find a verb or chip nobody picked. Brief 47 passed 5/5 and failed live, and brief 54 then needed the live tape to find the bug.
- **The 40-turn test only showed the gaps live.** The 29 Nov LONG40 run (`C:\Users\littl\synapticgm-live-checks\LONG40-SUMMARY-20261129.md`) found these only in a paid live game:
  - loops (RPG T3–T5 repeating the same four chips);
  - repeated paragraphs;
  - empty slots;
  - "You gain 25 XP." in prose;
  - Search inventing loot or NPCs.
- **HISTORY lesson 9 still holds.** Tests that pin one seed's old output aren't evidence. This brief checks invariants across many seeds instead of pinning outputs.

**Previous attempts:** HISTORY H4 (autoplay and test counts treated as proof), H12 (autonomous loops) and lesson 9. This brief doesn't make the walk acceptance. Acceptance stays a person-read live game. The walk is a free sanity net that finds unrecorded paths. It must not call a model, retry anything, or loop until green. Your PR must say how this differs from the replay bank and from fate-autoplay.

## What to build

1. **One walk harness inside the existing replay bank.**
   - Add `src/__tests__/replayBank/randomWalk.bank.ts`, run by the existing `npm run replay-bank` config (`vitest.replayBank.config.ts`).
   - Reuse the existing mocked `callGm` and `writerQueue` host. The double returns a minimal valid token-prose reply built only from the packet's own ids. Don't write a second mock host or a second engine driver.
   - It drives the same `resolveTurn` live play uses (brief 15/16).
2. **Seeded starts.**
   - For each mode (LitRPG, RPG, tabletop), use a fixed list of seeds covering every origin path: Quick start and each origin choice.
   - Default size: 100 walks per mode × 30 turns. Make it an env var for longer local runs, and keep the default under about 2 minutes.
   - The random chip pick uses a seeded PRNG, so any failure reprints its seed and turn and replays exactly.
3. **Invariants on every turn.** These are typed checks on state, packet and chips, never on English prose:
   - exactly 4 options in LitRPG and RPG and exactly 3 in tabletop, on story turns (setup and origin steps are their own step and are checked separately as setup);
   - a picked chip never resolves to a no-op (brief 55's outcome union: never `unchanged` for a real pick);
   - the packet carries the committed action id and verb, and every target id exists in state;
   - the chip set (by action ids) isn't identical to the previous turn's after a state-changing pick;
   - the packet differs from the previous turn's (no repeated beat from an identical packet);
   - no empty slot in any prose-bound packet field (no `[]`, empty display name or unfilled template slot reaching the writer);
   - XP, level and loot awards appear only in the system-log channel, never in a prose-bound packet field;
   - every Search commits `found: [ids]` or found-nothing (brief 51) before the writer step, and the found ids exist in state;
   - completing the opening journal objective (Get bearings / the opening `type: 'main'` quest) does not make `finishedMainQuest` / `mainQuestEndPrompt` treat that quest as the story's main quest, and does not set `playPhase` to `ended`.
4. **Failure output.** Each failure prints mode, seed, turn, the picked action id, the failed invariant and a short packet excerpt. The bank fails. It doesn't skip, and it doesn't retry.
5. **Rule: live failure → failing fixture first.**
   - Add a short section to `docs/cursor-tasks/CODING.md` titled "Live failures become fixtures first". Every brief written for a live FAIL must:
     - add a fixture built from that live tape (state plus picked chip) under `src/__tests__/replayBank/`;
     - show in the PR body that the fixture's test fails on the commit before the fix and passes after.
   - Add the #97 RPG Quick start and LitRPG Get bearings tapes as the first two such fixtures. Their packets come from brief 54's test data, so they aren't copied twice.
   - Add a third must-fail-first fixture from the #98 RPG live FAIL (do not revert #98). Source: `C:\Users\littl\synapticgm-work\scripts\ai-player-browser\runs\2026-11-30T12-43-39\play-log.md`, plus `salt-road-heist\turns.jsonl` and `summary.json` in that run folder (seed 746289527). After T3 “Call on Vessa: Get your bearings in Varleyholt Road”, the engine treated the derived opening journal quest “Vessa at Varleyholt Road” (`type: 'main'`) as a finished main quest. `finishedStoryQuest` in `mainQuestEnd.ts` only excludes `opening-rite:` and `tutorial-` ids, so `mainQuestEndPrompt` opened the Main Quest Complete modal (`turns.jsonl` event 6: “You saw Vessa at Varleyholt Road through. You worked on the wrong side of the law.” twice). Completing the opening Get bearings objective must not complete the story's main quest, must not open that modal, and must not set `playPhase` to `ended`. This fixture has to fail on `0cacf7a5` (PR #98 / current main) before any later fix; do not fix that engine bug in this brief — record it as a known failure if the walk hits it, per “Files you may change”.

## Duplication to remove

None expected. Don't add a second engine driver, a second mocked writer, or a second option-count function (use brief 13's). If `fate-autoplay` already has a no-model walk mode that does this, extend that and stop to report instead of building a parallel one.

## Files you may read

- src/__tests__/replayBank/bank.ts, src/__tests__/replayBank/writerQueue.ts and one existing `*.bank.ts` as a pattern
- vitest.replayBank.config.ts
- src/game/resolveTurn.ts (entry and stages only)
- src/game/completedEventPacket.ts (the verb union, outcome and packet fields from brief 55)
- src/game/sceneAffordances.ts (how chips are offered)
- the brief 13 4/4/3 function (search by symbol)
- scripts/fate-autoplay/README.md (only to confirm there is no existing no-model walk)
- src/game/playtest54LivePacketNotUnchanged.test.ts (its #97 fixtures)
- src/game/mainQuestEnd.ts and src/game/rpgEndings.ts (`finishedMainQuest`, `finishedStoryQuest`) — read only, for the #98 fixture
- the #98 RPG run `C:\Users\littl\synapticgm-work\scripts\ai-player-browser\runs\2026-11-30T12-43-39\` (play-log.md, salt-road-heist/turns.jsonl, summary.json)
- docs/cursor-tasks/CODING.md

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- src/__tests__/replayBank/randomWalk.bank.ts (new)
- src/__tests__/replayBank/ fixture files for the two #97 tapes and the #98 RPG early-end tape (new, or shared from 54's test data)
- src/__tests__/replayBank/writerQueue.ts (only to let the double build a minimal reply from the packet ids)
- docs/cursor-tasks/CODING.md (the new "Live failures become fixtures first" section)

Nothing else. Don't change engine code in this brief. If the walk finds a real engine bug, don't fix it here. List each failing invariant with its seed and turn in the PR body and in `C:\Users\littl\synapticgm-run-logs\56-walk-findings.md`, mark those cases as a known failure with a pointer to that file (not a skip), and end with `STATUS: STOP walk found engine bugs (see 56-walk-findings.md)` so Synapticgm can brief the fixes.

## Acceptance criteria

- `npm run replay-bank` runs the walk by default: 100 walks × 30 turns per mode, zero model calls (the writer double counts calls to OpenRouter and asserts zero), under about 2 minutes on LokiLaptop.
- Every invariant in "What to build" step 3 is checked on every turn, and each one has a small test showing that it fires on a hand-broken state.
- The two #97 fixtures fail on `692533fa` (pre-54) and pass on the current branch. The PR shows both runs.
- The #98 RPG early-end fixture (opening journal completed as the main quest after Get bearings; source run `2026-11-30T12-43-39`) fails on `0cacf7a5`. Do not make it pass by changing engine code in this brief.
- CODING.md has the "Live failures become fixtures first" rule.
- No word list or regex over English prose. Checks read typed fields only.

## How to verify

- Sanity only, not proof: `npm run typecheck`, `npm run lint`, `npm run replay-bank`, and `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts`.
- Real check: none for this brief beyond review. It changes no player-facing code. Acceptance for engine fixes stays the person-read live game with 4/4/3.

## Forbidden

- Calling any model, OpenRouter or gm-turn. Running autoplay, live-drive or `ai-player-*` scripts.
- Fixing engine bugs inside this brief, weakening an invariant to make the walk pass, skipping a failing seed, or retrying (H4, H12).
- Pinning one seed's prose output as a passing test (HISTORY lesson 9).
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Suggested model

Top model to plan (3–6 lines: harness, PRNG, invariants, fixtures). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on the runner's local batch branch (`local/runner-batch`). One PR for this brief only. Every commit subject starts with `[56] `. Tick this brief's checklist box in `docs/cursor-tasks/00-README.md` in the same commits. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands from this Cursor session.

Write the PR body to `C:\Users\littl\synapticgm-run-logs\56-pr-body.md`. It should cover:
- how this differs from the replay bank and fate-autoplay
- the invariants
- run time
- the zero-model-calls proof
- the before and after fixture runs
- any walk findings

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
