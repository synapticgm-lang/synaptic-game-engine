# 52 — XP awards stay on the system log; do not inject "You gain N XP." into the story

**Phase:** LONG40 root-cause, part F  
**Depends on:** none of 47–51  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy needs John's yes.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

## Goal
Experience is recorded in the system log (and shown on the LitRPG / tabletop system panel). Story prose does not contain "You gain 25 XP." or any injected award line. The function that currently appends that sentence is removed, not wrapped in a new stripper.

## Background
RPG LONG40 T40, after a clean travel toward Checkpoint Rise, ended: "You gain 25 XP." The live driver flagged a P0 system-ledger invariant and marked the run not_ok.

The source is in `narrativeSanitize.ts`: `ensureXpNarration` looks at the system log, and if it thinks the story "never explains why" XP was awarded, it appends a canned line (`You gain ${amount} XP.` or "The clash leaves you wiser — you gain …"). `resolveTurn.ts` calls it. That is the opposite of the rule: the log already owns the award. `stripUnearnedXpProse` is a regex over those same sentences — do not extend it. Once the injection is gone, delete tests that pin the injected line.

**Previous attempts:** turnCheck.ts already treats system ledger in the story as a P0 (the harness used that on T40). A after-the-fact strip regex is a phrase list (H5, H10). The fix is to stop writing the line. Do not add another warden.

## Duplication to remove
The injected award sentence is a second copy of a fact the system log already holds. Delete the injection (`ensureXpNarration`) and any test that requires story text to repeat the award.

## Files you may read
- src/game/narrativeSanitize.ts
- src/game/resolveTurn.ts
- src/game/characterXp.ts
- src/game/litrpgSystemWindow.ts
- src/game/yalekirkOpeningCast.test.ts (pins `ensureXpNarration` — confirm and delete or rewrite)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change
- src/game/narrativeSanitize.ts (remove `ensureXpNarration` and its call contract; do not grow `stripUnearnedXpProse`)
- src/game/resolveTurn.ts (stop calling `ensureXpNarration`)
- tests that pin the injected "You gain … XP." line (delete or rewrite so they expect the log/panel, not story)
- edge twins only via `npm run sync:gm-edge`

Nothing else, and no new files except those listed.

## Edge twins
If you change a `src/game/` file that has a twin in `supabase/functions/_shared/gm/`, run `npm run sync:gm-edge` and commit the regenerated twin with it. Never hand-edit a twin. The PR must then say "gm-turn deploy needed — John's yes required".

## Acceptance criteria
- `ensureXpNarration` is gone. No path appends "You gain N XP." (or the "clash leaves you wiser" variant) to story prose.
- When XP is awarded, it appears in the system log / panel, not as a new story sentence.
- Exact 4 / 4 / 3 on judged story turns.

## How to verify
- Sanity only, not proof: `npm run typecheck`, `npm run lint`, and the targeted tests.
- `npm run check:gm-edge` must print "edge copies match". If gm-turn code changed, `npm run check:gm-turn` must pass.
- Real check (Synapticgm or John, after review; Cursor does not run it): a person-read live RPG or LitRPG game that earns XP (or reaches a beat that previously injected it, such as travel or a fight). The person confirms the award is only in the system chrome, and quotes the story if "You gain … XP." still appears.


## Forbidden
- Phrase or word lists, regex over prose or labels, cooldowns, streak caps, safety timers, canned filler, a second copy of the same logic, Fireworks, Gemini, secrets, spend, merging, deploying, or running a live or paid game.
- Anything the global rules forbid.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`.

## Suggested model
Top model to plan; Auto to edit.

## Branch and PR

- Branch: `cursor/52-p11-xp-stays-on-the-system-log` from the latest `main`.
- PR title: `[52] XP awards stay on the system log; do not inject "You gain N XP." into the story`.
- PR body: "How this differs from earlier attempts", "Duplication removed" (the injected sentence vs the log), root cause, files changed, what was deleted, sanity results, what the live check should look at, and "gm-turn deploy needed" if `supabase/functions/` changed.
- One PR for this brief only. Do not merge. Do not deploy.
