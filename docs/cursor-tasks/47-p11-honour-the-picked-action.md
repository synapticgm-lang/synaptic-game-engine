# 47 — The written beat honours the action and target that were just committed

**Phase:** LONG40 root-cause, part A (after brief 39; John, 29 Nov 21:43 — write these seven instead of reverting PR #96)  
**Depends on:** 12, 14 (already on main)  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy needs John's yes.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

## Goal
When the player picks a chip, the next story beat is about that committed action and its bound target ids. A click that is not honoured is a failing layer (click → resolved action id → writer packet → prose), not a wording problem.

## Background
Paid 40-turn live test, 29 Nov (LONG40-SUMMARY-20261129.md), and the #96 live checks the same evening, all on gm-turn 424. Option counts were exact 4/4/3. The prose often ignored the pick.

Examples the person who reads the live game should still be able to recognise:

- LitRPG LONG40 T3, Accept the offer: "listened. Wind moved through the canvas walls…"
- LitRPG LONG40 T5, Pass them by: "did not take a single step… 'Please, I'm lost…' the child asked."
- LitRPG LONG40 T33, Follow up: Search Lowmarket for signs, while at The Weighing Cup: "Chloe Hughes searched The Weighing Cup. found a jerkin…"
- LitRPG LONG40 T38, Travel toward Lowmarket, reprinted the T37 arrival at Rowanridge Camp.
- #96 LitRPG T5, Read the signs of the rumor: "nothing answered the search." The pick is a rumor-read; the body is an empty search.
- #96 tabletop T1, Ask what they want: "Simon Parker asked Father Aldous what he wanted" while the gate CAST (and the quest overlay) was Tamsin Elder and Bertil Crane. Tamsin then speaks in the same beat.
- RPG LONG40 T1, Origin: Acolyte, and #96 RPG T1, Quick start: no new GM bubble; the opening was reprinted and the harness wait-timed-out. Origin and Quick start are a setup step before turn 1; the pick must still commit a result and paint a new page (or an honest Try again). It must not silently reprint the opening.

`questGenerator.ts` labels rumor work `Read the signs of ${object}` but can stamp `skill:${pid}`, which later resolves like a search. `padUniverse.ts` can offer "Ask what they want" (or a nameless ask) without a bound present-NPC id, so the writer fills in a catalog priest (Father Aldous) instead of the CAST who are actually here.

**Previous attempts:** HISTORY.md H2 (phrase recognisers left beside action ids; briefs 12 and 14 were meant to delete them), H10 (T10ECHO may have blanked the player's act from the packet — report what you find; do not silently undo it), H13 (travel ids must stay typed ids, already fixed in PR #92). Do not bring back label matching, offer-verb lists, or a second action id.

### Addendum — #96 RPG T1 Quick start timeout, and whether briefs 34/35 caused it
Investigate this in this brief (same class: a setup pick that does not produce a new page). Do not revert PR #96.

A cheap look at the #96 diffs (`d8a0c919..232a4f03`) does **not** pin a 34 or 35 commit as the likely culprit. Brief 34 (`7c224922`, `da3c81ce`) changed Settings / Debug / Adventurer modal shell and staff-gated HUD chrome — not `NewGameModal`, origin chips, or gm-turn. Brief 35 (`b22a7a1c`, `9d8b408b`, `e3af3ba5`) changed currency formatting, toast/autosave stacking in `App.tsx` (eight lines), and merchant/Salvage UI. None of those files own origin or Quick start. The same failure already happened on the pre-#96 40-turn RPG game (Origin: Acolyte, 90s timeout, opening repeated). Treat it as this action-commit bug, not as a reason to revert 34 or 35. If you later find a concrete 34/35 line that blocks the origin click, name it in the PR and stop; do not revert.

## Duplication to remove
None expected. Extend the existing resolved action id and writer packet (briefs 12, 14, 17, 28). Do not add a second "what the player did" string for the writer.

## Files you may read
- src/game/choicePipeline.ts
- src/game/choiceCompiler.ts
- src/game/intentParser.ts
- src/game/completedEventPacket.ts
- src/game/writerTurn.ts
- src/game/resolveTurn.ts
- src/game/npcTopicFsm.ts
- src/game/fourSlotPads.ts (talkChipTarget only)
- src/game/padUniverse.ts
- src/game/questGenerator.ts
- src/game/types.ts (option and action types only)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change
- src/game/completedEventPacket.ts
- src/game/writerTurn.ts
- src/game/resolveTurn.ts (only the stage that hands the committed action to the writer)
- src/game/intentParser.ts (only if a click is dropping or remapping the action id)
- src/game/choicePipeline.ts (only if the compiled chip id is not the one resolveTurn receives)
- src/game/questGenerator.ts (rumor/sign routes must carry a read-sign id, not a generic search/skill id)
- src/game/padUniverse.ts (an Ask chip must bind a present CAST id, or not be offered)
- targeted tests for those files
- edge twins only via `npm run sync:gm-edge`

Nothing else, and no new files except those listed.

## Edge twins
If you change a `src/game/` file that has a twin in `supabase/functions/_shared/gm/`, run `npm run sync:gm-edge` and commit the regenerated twin with it. Never hand-edit a twin. The PR must then say "gm-turn deploy needed — John's yes required".

## Acceptance criteria
- The writer packet for a story turn contains the same action id and target ids the player just committed (chip or typed).
- "Read the signs of the rumor" is not resolved as a search. "Ask what they want" (and any Ask/Talk chip) addresses someone in the current CAST, not a catalog name who is not here.
- Origin / Quick start on the setup step commits and paints a new page, or an honest Try again. It does not reprint the opening with no new bubble.
- Exact option counts stay 4 LitRPG / 4 RPG / 3 tabletop on judged story turns. Origin and setup stay their own step before turn 1.

## How to verify
- Sanity only, not proof: `npm run typecheck`, `npm run lint`, and the targeted tests (`npx vitest run <changed test files>`).
- `npm run check:gm-edge` must print "edge copies match". If gm-turn code changed, `npm run check:gm-turn` must pass.
- Real check (Synapticgm or John, after review; Cursor does not run it): a person-read live game on www.synapticgm.com in all three modes, at least 10 judged story turns each, including one "Read the signs…" or rumour-read, one Ask/Talk at a tabletop opening with a named CAST, and RPG origin or Quick start. The person lists every beat whose prose ignores the pick.


## Forbidden
- Phrase or word lists, regex over prose or labels, cooldowns, streak caps, safety timers, canned filler, a second copy of the same logic, Fireworks, Gemini, secrets, spend, merging, deploying, or running a live or paid game.
- Anything the global rules forbid.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`.

## Suggested model
Top model to plan; Auto to edit.

## Branch and PR

- Branch: `cursor/47-p11-honour-the-picked-action` from the latest `main`.
- PR title: `[47] The written beat honours the action and target that were just committed`.
- PR body: "How this differs from earlier attempts", "Duplication removed" (file:symbol, or "none" and why), root cause and failing layer, files changed, what was deleted, sanity results, what the live check should look at, the #96 Quick start finding (and that 34/35 were not reverted), and "gm-turn deploy needed" if `supabase/functions/` changed.
- One PR for this brief only. Do not merge. Do not deploy.
