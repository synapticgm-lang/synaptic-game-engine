# 48 — Next options come from the scene after the committed action, not a stale pad

**Phase:** LONG40 root-cause, part B  
**Depends on:** 47  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy needs John's yes.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

## Goal
After a committed action, the next option pad is built from the new place, CAST, and open leads. A chip that names a place you have left, or the same Pursue/Ask/Travel loop with no change in committed state, is a stale-state bug, not a reason to hide repeats.

## Background
LONG40 (29 Nov) and the #96 live checks kept offering the same work after the world should have moved:

- RPG: "Get your bearings in Cranemoor Place" (or Craneridge Loft in #96) stayed on the pad in every later place, including Harbor Fence, Bribe Market, and the roadside at T40. LONG40 T3–T5 picked it three times on the same four-chip list. T10–T17 stayed at Salt Road Waystation pursuing Edda Cinder's favour.
- LitRPG: "Read the signs of the rumor" was on almost every list (sometimes twice, as the same label and a Follow-up). Travel bounced Rowanridge Camp / Lowmarket / West Wall / The Weighing Cup / Contract Hall. High Chanter Orel Vane was asked in empty rooms and was still offered at T40.
- Tabletop: leave a place and immediately "Turn back toward" it; "Pursue The Entity Below's charge" four times running at Greyhollow Church with little change; sneak into a camp twice, then walk on.

`liveOpening.ts` still mints `Get your bearings in ${place}` from the opening place. If that chip is reused from a frozen opening place rather than `currentLocation`, it follows the player around the map. `sceneAffordances.ts` already tries to drop a re-Ask after one pick in the scene (`pickedCountInScene`); Follow-up / Pursue / favour chips and the bearings default are slipping past that, or the scene key resets so the count never sticks. That is the layer to fix.

**Previous attempts:** HISTORY.md H3 — cooldowns and streak caps removed legal options and were reverted (G-OCD twice, then G-OCD2/3, later streak and death-farm caps). John's 27 Nov decision, brief 19: repeats stay on screen and are only ranked lower. Never re-add a cooldown, streak cap, or starve rule. H13 — travel bounce from reading English out of action ids was fixed in PR #92; do not re-parse labels. This brief is about building the next pad from committed place and leads, not about hiding chips.

## Duplication to remove
None expected. Extend the existing affordance / final-options path (brief 19's ranking stays). Do not add a second pad builder.

## Files you may read
- src/game/sceneAffordances.ts
- src/game/finalOptions.ts
- src/game/fourSlotPads.ts
- src/game/liveOpening.ts
- src/game/questPlay.ts
- src/game/choiceRanking.ts
- src/game/openThreads.ts
- src/game/writerCueLines.ts

Open nothing else. If you need another file, stop and name it and why.

## Files you may change
- src/game/sceneAffordances.ts
- src/game/finalOptions.ts
- src/game/liveOpening.ts (bearings chip must use the current place, or not be offered off that place)
- src/game/openThreads.ts (Follow-up / Pursue only while the lead is still open in this scene)
- targeted tests for those files
- edge twins only via `npm run sync:gm-edge`

Nothing else, and no new files except those listed.

## Edge twins
If you change a `src/game/` file that has a twin in `supabase/functions/_shared/gm/`, run `npm run sync:gm-edge` and commit the regenerated twin with it. Never hand-edit a twin. The PR must then say "gm-turn deploy needed — John's yes required".

## Acceptance criteria
- "Get your bearings in X" is only offered while the player is in X. It does not follow them to later places.
- After a travel, turn-back, or walk-on that commits a new place, the next pad is built for that place (exits and people here), not the one just left.
- A Pursue / Ask / Follow-up that has already been resolved in this scene is not re-offered as if nothing happened. Repeated labels that are still legal may stay and be ranked lower (brief 19). No cooldown.
- Exact 4 / 4 / 3 on judged story turns. Setup stays before turn 1.

## How to verify
- Sanity only, not proof: `npm run typecheck`, `npm run lint`, and the targeted tests.
- `npm run check:gm-edge` must print "edge copies match". If gm-turn code changed, `npm run check:gm-turn` must pass.
- Real check (Synapticgm or John, after review; Cursor does not run it): a person-read live game in all three modes, at least 15 judged story turns each, including travel away from the opening place and one Ask or Pursue. The person lists every treadmill (same pad and place after a committed move, or bearings in a place you are not in).


## Forbidden
- Phrase or word lists, regex over prose or labels, cooldowns, streak caps, safety timers, canned filler, a second copy of the same logic, Fireworks, Gemini, secrets, spend, merging, deploying, or running a live or paid game.
- Anything the global rules forbid.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`.

## Suggested model
Top model to plan; Auto to edit.

## Branch and PR

- Branch: `cursor/48-p11-loops-from-stale-scene-state` from the latest `main`.
- PR title: `[48] Next options come from the scene after the committed action, not a stale pad`.
- PR body: "How this differs from earlier attempts" (especially H3: no cooldown), "Duplication removed", root cause, files changed, sanity results, what the live check should look at, and "gm-turn deploy needed" if `supabase/functions/` changed.
- One PR for this brief only. Do not merge. Do not deploy.
