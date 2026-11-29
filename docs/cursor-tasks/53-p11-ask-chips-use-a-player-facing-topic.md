# 53 — Ask chips use a player-facing topic from the agenda, not a raw want sentence

**Phase:** LONG40 root-cause, part G  
**Depends on:** none of 47–52  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy needs John's yes.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

## Goal
An Ask chip is `Ask {name} about {topic}` only when `topic` is a short player-facing topic stored on that NPC's agenda. First-person want lines ("I only want this town to sleep easy again…") and role-template strings ("the job they need done", "a secret worth selling") never become the chip's object. No new strip regex.

## Background
LONG40 tabletop chips were unreadable because they pasted want-text onto the button:

- "Ask Oskar the Woodcutter about my daughter back"
- "Ask Greta the Hunter about to know what is getting at the livestock"
- "Ask Mira the Apothecary about I keep the town in remedies"
- "Ask Father Aldous about this town to sleep easy again"
- "Ask The Entity Below about a secret worth selling"
- RPG: "Ask Edda Cinder about the job they need done" / "Ask Hobb Jessop about the job they need done" (#96 T4)

The owner is `npcChipWant` / `chipWantFromMotiveLine` in `openThreadUtils.ts`, used by `sceneAffordances.ts` as ``Ask ${name} about ${about}``. `chipWantFromMotiveLine` already tries to strip `I (only) want/need` and cut at a comma — that is a phrase regex, and it left "to know what is getting at the livestock" and "this town to sleep easy again". `ROLE_AGENDA_TEMPLATES` in `npcMemory.ts` also uses first-person-ish targets (`the job they need done`, `a secret worth selling`) as `goal.target`, which `npcChipWant` prefers.

The agenda already has structured fields (motivation, target, need). Give the agenda a short player-facing topic (or use a field that is already one), and build the chip from that only. Stop feeding motive lines and template want-sentences through a stripper.

**Previous attempts:** a comment in `npcMemory.ts` already records that bible hooks leaked onto chips (T10I) and tried to bind a "motive line" instead. `chipWantFromMotiveLine` is that approach. Do not tighten the regex. Do not add a deny-list of first-person openings. `isSheetPlaceKey` is already a small word list — do not extend it.

## Duplication to remove
`chipWantFromMotiveLine` as the source of chip topics. Replace its use for labels with the agenda's player-facing topic field. Do not keep a second "pretty-print the want sentence" helper.

## Files you may read
- src/game/openThreadUtils.ts
- src/game/sceneAffordances.ts
- src/game/npcMemory.ts (ROLE_AGENDA_TEMPLATES and agenda ensure only)
- src/game/types.ts (NpcMemory / goal fields only)
- src/game/padUniverse.ts (the "Ask {p} what they want" fallback — report if it still mints a nameless Ask)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change
- src/game/openThreadUtils.ts (`npcChipWant` / `chipWantFromMotiveLine` — stop using raw want-text for labels)
- src/game/sceneAffordances.ts (Ask label stays one format, fed by the player-facing topic)
- src/game/npcMemory.ts (template `target` must not be a want sentence; add or use a player-facing topic on the agenda, one field, no second store)
- src/game/types.ts (only if the agenda needs that topic field)
- targeted tests for those files
- edge twins only via `npm run sync:gm-edge`

Nothing else, and no new files except those listed.

## Edge twins
If you change a `src/game/` file that has a twin in `supabase/functions/_shared/gm/`, run `npm run sync:gm-edge` and commit the regenerated twin with it. Never hand-edit a twin. The PR must then say "gm-turn deploy needed — John's yes required".

## Acceptance criteria
- Ask chips never contain first-person want wording, template strings like "the job they need done" / "a secret worth selling", or a mid-sentence slice of a motive line.
- The topic on the chip comes from one player-facing field on that NPC's agenda.
- Exact 4 / 4 / 3 on judged story turns. Talk / Ask still binds a present person id (brief 47).

## How to verify
- Sanity only, not proof: `npm run typecheck`, `npm run lint`, and the targeted tests.
- `npm run check:gm-edge` must print "edge copies match". If gm-turn code changed, `npm run check:gm-turn` must pass.
- Real check (Synapticgm or John, after review; Cursor does not run it): a person-read live tabletop and RPG game, at least 10 judged story turns each, with several Ask chips. The person quotes every Ask label that still reads like a want sentence.


## Forbidden
- Phrase or word lists, regex over prose or labels, cooldowns, streak caps, safety timers, canned filler, a second copy of the same logic, Fireworks, Gemini, secrets, spend, merging, deploying, or running a live or paid game.
- Anything the global rules forbid.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`.

## Suggested model
Top model to plan; Auto to edit.

## Branch and PR

- Branch: `cursor/53-p11-ask-chips-use-a-player-facing-topic` from the latest `main`.
- PR title: `[53] Ask chips use a player-facing topic from the agenda, not a raw want sentence`.
- PR body: "How this differs from earlier attempts" (no tighter I-want regex), "Duplication removed", root cause, files changed, what was deleted, sanity results, what the live check should look at, and "gm-turn deploy needed" if `supabase/functions/` changed.
- One PR for this brief only. Do not merge. Do not deploy.
