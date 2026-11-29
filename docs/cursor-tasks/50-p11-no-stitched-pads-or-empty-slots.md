# 50 — Story text is whole sentences; item and name slots are filled or dropped

**Phase:** LONG40 root-cause, part D  
**Depends on:** 47  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy needs John's yes.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

## Goal
The page never shows a mid-clause stub, two fragments glued with a stray "and", or an empty `[]` slot. Tokens and bound names are painted by the existing token owner, or the slot is dropped. Nothing is concatenated from leftover clause parts.

## Background
LONG40 and the #96 live checks were full of broken sentences:

- Mid-clause openings: "listened.", "looked over the sealed package…", "ran their bare hands along the loose gravel.", "stood before. and asked him…"
- Glue after a cut: "their gaze catching what others had missed. and sorted through…"; "into the gap where wood met stone,. found the haft of a hand axe"; #96 tabletop T6: "between the inn. the church, scanning the road… and the church, eyes low to the ground."
- #96 LitRPG T2, Search the area: "his fingers closed around the haft of a []." An item (or token) slot was left blank.
- #96 RPG T2–T3 mid-clause stubs ("looked around. They asked Hobb Jessop…").

The likely layers: `tokenProse.ts` already paints `@tN` and `|N|` (PR #94) but an item slot can still reach the page as `[]`; and a later stage (fact-gate cut, sanitize, or book compile) joins the remaining fragments without making a new sentence. Brief 33 removed hall-talk stitch; this is the leftover glue and empty-slot path, not a new stitch bank.

**Previous attempts:** HISTORY.md H5 (partial stitch removals, fallback paths kept "just in case"), H8/H10 (`|N|` leaks fixed by painting the token, not by a final-prose regex). Do not add a sentence-shape regex, a banned-stub list, or a new stitch bank. Do not reintroduce `openingStitch` / `STITCH_BANKS` if they are gone.

## Duplication to remove
None expected. Extend `tokenProse.ts` (the existing slot painter) and the one compile/sanitize step that joins fragments. Do not add a second painter or a post-warden.

## Files you may read
- src/game/tokenProse.ts
- src/game/writerContract.ts
- src/game/writerTurn.ts
- src/game/resolveTurn.ts
- src/game/narrativeSanitize.ts
- src/game/openingEstablishment.ts

Open nothing else. If you need another file, stop and name it and why.

## Files you may change
- src/game/tokenProse.ts (fill or drop every slot, including item slots that today can paint `[]`)
- src/game/writerTurn.ts or src/game/resolveTurn.ts (only the stage that joins or accepts the final page — no fragment glue)
- src/game/narrativeSanitize.ts (only if it is the joiner; do not add strip-regexes)
- targeted tests for those files (including a blank `[]` item slot)
- edge twins only via `npm run sync:gm-edge`

Nothing else, and no new files except those listed.

## Edge twins
If you change a `src/game/` file that has a twin in `supabase/functions/_shared/gm/`, run `npm run sync:gm-edge` and commit the regenerated twin with it. Never hand-edit a twin. The PR must then say "gm-turn deploy needed — John's yes required".

## Acceptance criteria
- An unbound item or name slot is dropped or filled from the bound id; the page never shows `[]`.
- The shown story is whole sentences, not a clause stub or two fragments glued with "and" after a cut.
- Exact 4 / 4 / 3 on judged story turns.

## How to verify
- Sanity only, not proof: `npm run typecheck`, `npm run lint`, and the targeted tests.
- `npm run check:gm-edge` must print "edge copies match". If gm-turn code changed, `npm run check:gm-turn` must pass.
- Real check (Synapticgm or John, after review; Cursor does not run it): a person-read live game in all three modes, at least 10 judged story turns each, including one Search. The person quotes every mid-clause stub, glued fragment, or `[]`.


## Forbidden
- Phrase or word lists, regex over prose or labels, cooldowns, streak caps, safety timers, canned filler, a second copy of the same logic, Fireworks, Gemini, secrets, spend, merging, deploying, or running a live or paid game.
- Anything the global rules forbid.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`.

## Suggested model
Top model to plan; Auto to edit.

## Branch and PR

- Branch: `cursor/50-p11-no-stitched-pads-or-empty-slots` from the latest `main`.
- PR title: `[50] Story text is whole sentences; item and name slots are filled or dropped`.
- PR body: "How this differs from earlier attempts" (H5/H8: paint or drop the slot, no stub list), "Duplication removed", root cause, files changed, sanity results, what the live check should look at, and "gm-turn deploy needed" if `supabase/functions/` changed.
- One PR for this brief only. Do not merge. Do not deploy.
