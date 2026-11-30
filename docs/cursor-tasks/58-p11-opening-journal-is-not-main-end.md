# 58 — Completing the opening journal must not end the main quest

**Phase:** Root-cause follow-up to brief 56 and live batch #98 (30 Nov 2026)  
**Depends on:** 56 (`0b8348cc`) and its red fixture `liveFail98RpgEarlyEnd.bank.ts`. Brief 57 is a separate root cause (opening chips without action ids); do not wait on it to start, and do not fix 57 here.  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy only if you change a file that has an edge twin. John (t2198u) already approved runner gm-turn deploys for this programme.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for the fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Goal

Finishing the opening journal (Get bearings / `opening-live-journal`) is not the story's main quest ending. `mainQuestEndPrompt` stays null, `playPhase` stays live, and ending gates do not open just because that journal completed. The player can keep playing in the open world.

## Background

Batch #98 RPG (person-read FAIL, do not revert #98) ended after three turns. Play log: `C:\Users\littl\synapticgm-work\scripts\ai-player-browser\runs\2026-11-30T12-43-39\play-log.md` (seed 746289527, salt-road-heist). After T3 "Call on Vessa: Get your bearings in Varleyholt Road", the Main Quest Complete modal appeared (`turns.jsonl` event 6: "You saw Vessa at Varleyholt Road through. You worked on the wrong side of the law." twice). The driver then reported `run ended: death at T5`. That label is a driver/UI issue (EpitaphBar hardcodes `data-run-ended="death"`); it is **not** this brief. The engine bug is the modal and any story-end path that treats the opening journal as the main quest.

Brief 56 recorded this as a must-fail-first fixture and left it red:

- `src/__tests__/replayBank/liveFail98RpgEarlyEnd.bank.ts`
- `src/__tests__/replayBank/liveFail98.fixtures.ts` (`rpgAfterOpeningBearingsComplete98`)
- `C:\Users\littl\synapticgm-run-logs\56-walk-findings.md` (row: rpg fixture, opening-journal-as-main-end)

`derivedJournalQuest` builds `opening-live-journal` with `type: 'main'`. `finishedMainQuest` returns the latest completed `type === 'main'` quest. `finishedStoryQuest` in `mainQuestEnd.ts` only excludes `opening-rite:` and `tutorial-` ids, so `mainQuestEndPrompt` opens for the opening journal. That is the source.

The other 56 finding (LitRPG seed 56000, Search the area, missing action id) is **brief 57**, not this brief.

**Previous attempts:** HISTORY H16 (quests derived or counted as if they were the spine), H18 (a live failure that tests had not pinned). `isOpeningRiteQuestId` already keeps the opening *rite* off the main-end path; the derived *journal* was left typed as main. Do not "fix" this with a name regex, a turn-count gate, or a special case that only hides the modal while `rpgEndingFacts` still sets `mainDone`. Your PR must say how this differs from the rite exclusion already in `finishedStoryQuest`.

## What to build

1. **One typed predicate** for the opening journal (next to `derivedJournalQuest` / `opening-live-journal` in `liveOpening.ts`, or extend the existing opening-rite pattern without merging the two quests). `finishedMainQuest` and `finishedStoryQuest` (and any other story-end helper that would open gates or the modal) must use that one predicate. The opening journal may still exist as a quest and still complete when Get bearings is done; it must not count as the story's main quest ending.
2. Choose one source, not two: either the journal is not typed `'main'`, or every story-end helper excludes it through the predicate. Check callers before changing `type`. Do not scatter `id === 'opening-live-journal'` tests, and do not match on the quest title.
3. **The 56 fixture goes green.** `liveFail98RpgEarlyEnd.bank.ts` must fail on `0cacf7a5` (and on this branch before your fix) and pass after: `mainQuestEndPrompt` is null, `finishedMainQuest` does not return `opening-live-journal`, `playPhase` is not `ended`. Do not skip or rewrite the fixture to assert the old bug.
4. Tick this brief's checklist box in `00-README.md`.

Do not fix the live-check driver, EpitaphBar's hardcoded "death" label, or opening chip action ids (brief 57).

## Duplication to remove

None expected, other than any second "is this the opening journal?" check you would otherwise add beside the new predicate.

## Files you may read

- `src/game/mainQuestEnd.ts` (`finishedStoryQuest`, `mainQuestEndPrompt`, `finishMainQuest`)
- `src/game/rpgEndings.ts` (`finishedMainQuest`, `rpgEndingFacts`, `rpgEndingGates`)
- `src/game/liveOpening.ts` (`derivedJournalQuest`, opening journal id)
- `src/game/openingRite.ts` (`isOpeningRiteQuestId` — pattern only; the rite is a different quest)
- `src/__tests__/replayBank/liveFail98.fixtures.ts` and `liveFail98RpgEarlyEnd.bank.ts`
- `C:\Users\littl\synapticgm-run-logs\56-walk-findings.md`
- the #98 run `C:\Users\littl\synapticgm-work\scripts\ai-player-browser\runs\2026-11-30T12-43-39\` (play-log.md, salt-road-heist/turns.jsonl, summary.json)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/game/liveOpening.ts` (the predicate, and `type` only if you choose that one source)
- `src/game/mainQuestEnd.ts`
- `src/game/rpgEndings.ts`
- `src/__tests__/replayBank/liveFail98RpgEarlyEnd.bank.ts` only if the comments must say the fixture is now the passing check (the assertions stay the desired behaviour)
- `docs/cursor-tasks/00-README.md` (tick this brief)

If a caller of `finishedMainQuest` lives in a file not listed and would still treat the opening journal as the story end, stop and name it rather than leaving a second path.

## Edge twins

If you change a file that has a twin under `supabase/functions/_shared/gm/`, run `npm run sync:gm-edge` and commit the twins. Never hand-edit a twin. Then the PR must say "gm-turn deploy needed — John's yes required" and `npm run check:gm-turn` must pass. If there is no twin, say so.

## Acceptance criteria

- The #98 fixture fails before the fix and passes after. The PR shows both runs.
- After Get bearings completes the opening journal, `mainQuestEndPrompt` is null and `playPhase` is not `ended`. Ending facts / gates do not flip solely because that journal completed.
- No regex over quest titles or player-facing labels.
- Brief 56's other fixtures stay as they are. Do not weaken walk invariants. Option counts stay 4/4/3 on judged story turns.

## How to verify

- Sanity only, not proof: `npm run typecheck`, `npm run lint`, `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/liveFail98RpgEarlyEnd.bank.ts`, and `npm run check:gm-edge` (plus `check:gm-turn` if twins changed).
- Real check (Synapticgm or John, after review; Cursor doesn't run it): a person-read live RPG game on www.synapticgm.com. Completing Get bearings must not open "You have completed the main quest." Count 4/4/3.

## Forbidden

- A title or phrase regex for "Vessa at Varleyholt Road" / "Get bearings".
- Hiding only the modal while `finishedMainQuest` or `rpgEndingFacts` still treat the journal as the main quest.
- Changing EpitaphBar, the live driver, or opening chip action ids (57).
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Suggested model

Top model to plan (3–6 lines naming the predicate, which story-end helpers use it, and the #98 fixture). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on the runner's local batch branch (`local/runner-batch`). One PR for this brief only. Every commit subject starts with `[58] `. Tick this brief's checklist box in `docs/cursor-tasks/00-README.md` in the same commits. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands from this Cursor session. The runner, not this session, ships the batch (55, 56, 57 and 58 together) and may deploy gm-turn under John's standing yes.

Write the PR body to `C:\Users\littl\synapticgm-run-logs\58-pr-body.md`. It should cover how this differs from the existing rite exclusion, the before and after fixture runs, and whether gm-turn deploy is needed.

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
