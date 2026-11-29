# 49 — A new GM bubble is a new beat, not the last paragraph again

**Phase:** LONG40 root-cause, part C  
**Depends on:** 47, 48  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy needs John's yes.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

## Goal
The writer is told what has already been shown (the last committed story, by turn id). It does not reprint that paragraph as a new bubble. If the new action did not change committed facts, the page says so honestly — it does not paste the previous beat.

## Background
LONG40 reprinted whole paragraphs:

- LitRPG T23 = T24 = T25: "The back streets were dark,. Chloe Hughes read the notice board nailed up there… and narrow…" Walk on at T25 still did not leave until T26.
- LitRPG T33 = T34 (jerkin under the Weighing Cup table) and T37 = T38 (arrival at Rowanridge Camp, including when the pick was Travel toward Lowmarket).
- RPG T15 = T16: "They said the word favour. A person across the counter nodded once and held out a flat wooden token."
- RPG T18 = T19 = T20: "The last buildings of Salt Road Waystation fell away behind Roger Turner…"
- Tabletop: Father Aldous's "I only want this town to sleep easy again, myself included" spoken more than once as if new.

The likely layer is the writer packet: it does not carry the last committed story (or its turn id) as already-shown, so a second call with the same scene facts produces the same paragraph. Brief 48 should have stopped some of the "state did not move" cases; this brief stops the reprint even when the player clicks again.

**Previous attempts:** HISTORY.md H10 — proseWarden, Warden v2, 8-turn quote recall, 85% word-overlap echo filters. They guessed by wording and came back. Brief 44 is meant to delete leftover wardens; do not add a new one. Do not compare sentences by overlap, first-four-words, or a phrase list. The packet already has (or should have) committed turn ids — extend that.

## Duplication to remove
None expected. Do not add a second already-shown store. Use the existing turn record / completed packet.

## Files you may read
- src/game/writerTurn.ts
- src/game/completedEventPacket.ts
- src/game/resolveTurn.ts
- src/game/writerContract.ts
- src/game/types.ts (turn / story fields only)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change
- src/game/writerTurn.ts
- src/game/completedEventPacket.ts
- src/game/resolveTurn.ts (only the stage that builds or accepts the writer packet)
- src/game/writerContract.ts (only if the contract must name the already-shown turn id)
- targeted tests for those files
- edge twins only via `npm run sync:gm-edge`

Nothing else, and no new files except those listed. Do not revive or extend `proseWarden.ts`.

## Edge twins
If you change a `src/game/` file that has a twin in `supabase/functions/_shared/gm/`, run `npm run sync:gm-edge` and commit the regenerated twin with it. Never hand-edit a twin. The PR must then say "gm-turn deploy needed — John's yes required".

## Acceptance criteria
- The writer packet includes the last committed story turn id (or equivalent) as already-shown.
- A second click that does not change committed facts does not reprint the previous paragraph as a new GM bubble.
- Exact 4 / 4 / 3 on judged story turns.

## How to verify
- Sanity only, not proof: `npm run typecheck`, `npm run lint`, and the targeted tests.
- `npm run check:gm-edge` must print "edge copies match". If gm-turn code changed, `npm run check:gm-turn` must pass.
- Real check (Synapticgm or John, after review; Cursor does not run it): a person-read live game in all three modes, at least 15 judged story turns each, including a repeat click on the same legal chip. The person quotes every new bubble that is the same paragraph as the last one.


## Forbidden
- Phrase or word lists, regex over prose or labels, cooldowns, streak caps, safety timers, canned filler, a second copy of the same logic, Fireworks, Gemini, secrets, spend, merging, deploying, or running a live or paid game.
- Anything the global rules forbid.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`.

## Suggested model
Top model to plan; Auto to edit.

## Branch and PR

- Branch: `cursor/49-p11-no-repeated-paragraphs` from the latest `main`.
- PR title: `[49] A new GM bubble is a new beat, not the last paragraph again`.
- PR body: "How this differs from earlier attempts" (H10: no overlap warden), "Duplication removed", root cause, files changed, sanity results, what the live check should look at, and "gm-turn deploy needed" if `supabase/functions/` changed.
- One PR for this brief only. Do not merge. Do not deploy.
