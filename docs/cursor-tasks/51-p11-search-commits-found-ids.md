# 51 — Search commits what was found (or that nothing was); the writer may only bind those ids

**Phase:** LONG40 root-cause, part E  
**Depends on:** 47  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy needs John's yes.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

## Goal
A Search (and a bounty or follow-up search) first commits a found-item or found-person id, or an honest found-nothing. The writer may only bind those ids. factGate already compares ids (brief 25): it drops a span whose item or NPC id is not in that committed result. No loot is invented in prose.

## Background
Search kept minting things that were not in the scene:

- LitRPG LONG40 T2 jerkin, T29 "a small pendant, tarnished silver", T33 another jerkin (and that search was meant for Lowmarket while the player was at The Weighing Cup).
- RPG LONG40 T2 and T9 hand axes, T23 and T39 maces pulled off the road or from under boards.
- #96 tabletop T4, Search the area at Greyhollow Inn: "Near the cold hearth, the goblin warrior watched Simon Parker from across the floor" — no goblin was in the CAST or the committed search result.

HISTORY.md H9 already recorded the #93 RPG Search that narrated a ruins longsword: the bound `kit:longsword` was not a committed id, and a unit test was meant to pin the id gate. The live games show the gate still cannot cut these spans, because Search often has no committed found-id at all — so the writer is free to invent, and an id comparison has nothing to compare against.

**Previous attempts:** H9 — fact gate was consolidated three times and kept coming back to English word sets (`PLACED_VERBS`, `sells|offers`). Brief 25 said ids decide. Do not add a weapon, goblin, or "found a" word list. Do not delete a good line on doubt. If brief 25's id path is already there, hook it to a real Search result; do not write a second gate.

## Duplication to remove
None expected. Extend factGate and the existing search / scene-facts commit. Do not add a second found-loot table.

## Files you may read
- src/game/factGate.ts
- src/game/resolveTurn.ts
- src/game/writerTurn.ts
- src/game/actionResolution.ts
- src/game/sceneAffordances.ts (isSearchTargetEmpty / search route only)
- src/game/factGate.test.ts
- src/game/playtestBatch93LiveFix.test.ts (the longsword id-gate pin, if still present)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change
- the file that already commits a Search outcome (actionResolution.ts or the resolveTurn search stage — extend that one, do not add a second)
- src/game/factGate.ts (cut spans whose item/NPC ids are not in the committed search result)
- src/game/writerTurn.ts (targeted: the writer is given the committed found-ids or found-nothing)
- targeted tests (including Search inventing a person or item that is not in the result; no word list)
- edge twins only via `npm run sync:gm-edge`

Nothing else, and no new files except those listed.

## Edge twins
If you change a `src/game/` file that has a twin in `supabase/functions/_shared/gm/`, run `npm run sync:gm-edge` and commit the regenerated twin with it. Never hand-edit a twin. The PR must then say "gm-turn deploy needed — John's yes required".

## Acceptance criteria
- After Search, the committed state has found-ids or found-nothing before prose is accepted.
- Prose may not introduce a person or item id that is not in that result (the #93 longsword and the #96 goblin warrior are the same class).
- A Search for a place you are not in does not invent loot in the current room (LONG40 LitRPG T33).
- Exact 4 / 4 / 3 on judged story turns.

## How to verify
- Sanity only, not proof: `npm run typecheck`, `npm run lint`, and the targeted tests.
- `npm run check:gm-edge` must print "edge copies match". If gm-turn code changed, `npm run check:gm-turn` must pass.
- Real check (Synapticgm or John, after review; Cursor does not run it): a person-read live game in all three modes, at least 10 judged story turns each, including two Searches (one in a quiet room, one after travel). The person lists every invented item or creature.


## Forbidden
- Phrase or word lists, regex over prose or labels, cooldowns, streak caps, safety timers, canned filler, a second copy of the same logic, Fireworks, Gemini, secrets, spend, merging, deploying, or running a live or paid game.
- Anything the global rules forbid.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`.

## Suggested model
Top model to plan; Auto to edit.

## Branch and PR

- Branch: `cursor/51-p11-search-commits-found-ids` from the latest `main`.
- PR title: `[51] Search commits what was found (or that nothing was); the writer may only bind those ids`.
- PR body: "How this differs from earlier attempts" (H9: commit the found-ids, then the existing id gate; no word list), "Duplication removed", root cause, files changed, sanity results, what the live check should look at, and "gm-turn deploy needed" if `supabase/functions/` changed.
- One PR for this brief only. Do not merge. Do not deploy.
