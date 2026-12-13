# 69 — Offered journey chips commit from the typed record (one-source verb helper on the edge stub)

**Phase:** Root-cause follow-up to the 1 Dec review of brief 67 (`943b7e36`). 67 is **not REVIEW OK**. Do not retry 67's approach.
**Depends on:** 67 and 68 on `local/runner-batch` (`943b7e36`, `65e68a93`). Keep 66's typed pad owner (`finalSceneOptionChips`), padTurn stamp, and fake writer. Keep 67's typed chips and ids. Do not revert #98, #99 or #100. Do not implement brief 64. Do not revive failed-61.
**Who does it:** Cursor, in a fresh chat.
**Gate:** gm-turn would need a deploy if this lands, because the packet twin already imports `journeyVerbForActionId`. **Do not deploy. Do not push.** The branch must not ship until 69 is REVIEW OK, and `[63] aec4c116` still must not go out with the batch.

Read `docs/cursor-tasks/00-README.md`, `CODING.md`, `HISTORY.md` and `DUPLICATION.md` first. They win over this brief.

## Why 67 is not REVIEW OK (do not repeat this)

1. `commitTravelStep` (`src/game/travelJourney.ts` ~2499) looks the chip up by id, then sets `input = stripMarchWarn(pickedJourneyChip?.label ?? raw)` (~2504) and still recognises the click by phrase: `mapPushOnIntent(input)`, `travelEngineChip(input)`, `TURN_BACK.test(input)`, `WALK_ON.test(input)`, `facesFight(input, encounter)` (label equality or `FIGHT_WORDS`), `FLEE_WORDS.test(input)`, sneak label equality via `meetingMoveBase(input)`, `answersMeeting` / `roadMeetingMove` / `resolveRoadPassage` falling back to the label. Typed `journeyKind` / `approach` / `job` / `pushOnIntent` are only ORs. That is still H2 for offered chips.
2. `liveFail67JourneyTypedChips.bank.ts` finds Talk by `/^talk\b/i` on the label, plants an encounter by scanning `rollRoadEncounter` `kindRoll`, and only asserts `commitTravel(id)` equals `commitTravel(label)`. That cannot fail, because the id is turned back into the label.
3. `supabase/functions/_shared/gm/travelJourney.ts` is a **hand-stub** (header "Edge stub"). It does not export `journeyVerbForActionId`. The packet twin now imports it. `npm run check:gm-turn` only fails on diagnostics **in gm-turn/index.ts**, so it printed pass. `deno check --no-lock supabase/functions/gm-turn/index.ts` reports `TS2305` no exported member `journeyVerbForActionId`. Deploying gm-turn from this branch would not boot. `check:gm-edge` keeps the stub on purpose; do not force-sync the whole of `travelJourney.ts`.

## Root cause (one line)

An offered journey click is identified by exact action id, then thrown away and recognised again from the label; the edge stub never received the new verb helper from the one source.

## Goal

When `offeredJourneyChipByActionId` finds the offered chip, `commitTravelStep` acts only on that chip's typed record (`journeyKind`, `approach`, `job`, `pushOnIntent`). The label is not used to decide the move. Free-typed text that is not an offered action id keeps its existing path. No new phrase map. `journeyVerbForActionId` / `JOURNEY_APPROACH_VERB` exist in one place that both `src` and the edge stub use.

## What to build

1. **Offered chip commits from the typed record.** If `pickedJourneyChip` is set, branch on `journeyKind` / `approach` / `job` / `pushOnIntent` only. Do not set `input` from `pickedJourneyChip.label`. Do not run `WALK_ON`, `TURN_BACK`, `travelEngineChip`, `mapPushOnIntent`, `facesFight`, `FIGHT_WORDS`, `FLEE_WORDS`, sneak label equality, or label fallbacks of `answersMeeting` / `roadMeetingMove` / `resolveRoadPassage` on that click. Do not add more ORs of typed field plus phrase. Phrase tests may remain only on the free-typed path (`pickedJourneyChip` is null). Pre-existing label helpers that are not this commit path (`isJourneyOnwardLine`, `isJourneyPad`, `isWildsStretchLabel`, `TYPED_DESTINATION` for free-typed destinations) are out of scope; do not "clean" them here.
2. **One-source verb helper on the edge.** Do not copy `JOURNEY_APPROACH_VERB` into the stub. Do not hand-edit a generated twin. Preferred: move `JourneyMeetingApproach`, `JOURNEY_APPROACH_VERB` and `journeyVerbForActionId` (and whatever they truly need) into a small module that has **no** client-only imports, keep `src/game/travelJourney.ts` importing it (no second table), let `sync:gm-edge` copy that small module, and have the hand-stub re-export `journeyVerbForActionId` from that copied module. If a smaller change meets "one source, stub exports it, deno check has no TS2305 for this name", use that. Do not force-sync all of `travelJourney.ts`. Do not "fix" the other pre-existing `deno check` errors in shared modules.
3. **Must-fail-first fixture** `src/__tests__/replayBank/liveFail69JourneyTypedCommit.bank.ts`, existing writer double, no model calls.
   - Use a real underway journey from the existing starts (LitRPG 56000 and RPG 56001 are fine as the ordinary starts, not as a special case). Find chips by typed field (`journeyKind`, `approach`), never by label regex, never by `/^talk\b/i`, never by `/^travel\b/i`.
   - Do not plant an encounter by scanning `kindRoll`. If this fixture needs a meeting chip and the real engine has not put one on the pad, STOP and say so.
   - Proof the label is not the recogniser: the offered chip under test must have a label that matches none of `WALK_ON`, `TURN_BACK`, `FIGHT_WORDS`, `FLEE_WORDS`, `travelEngineChip`, `mapPushOnIntent`. Drive that through the real `journeyPadChips` lookup (a test double of the pad list that keeps the real typed fields and uses a nonsense label such as `zzzz` is allowed). Then `commitTravel(actionId)` must still do the typed action: `turn-back` turns back, `onward` / `travel-on` go on, `camp` camps, `job` takes that job, meeting `talk` is the speak path, meeting `face` / `hunt` / `champion` / `deal` is the fight path the commit actually performs for that approach, `sneak` is the sneak path. Cover every `journeyKind` you change.
   - Do **not** assert `commitTravel(id)` equals `commitTravel(label)` as proof.
   - This fixture must be red on `943b7e36` before the engine change, then green after. Record both runs.
4. Re-run `liveFail57`, `60`, `62`, `63`, `67`, `69` and `writerDoubleGmResult`. Named walk `SGM_RANDOM_WALK_COUNT=1 SGM_RANDOM_WALK_TURNS=3` (litrpg 56000, rpg 56001, dnd 56002). Default walk once. Record findings. The known default STOP LitRPG 56000 T4 `Reach into the pocket` / `packet-action` / `storyteller-retry-after-pick` is record-only; do not fix it. A named-walk STOP is a real finding: STATUS: STOP, do not paper it.
5. Edge evidence, required: `npm run sync:gm-edge` if a new small module must be copied; `npm run check:gm-edge`; `npm run check:gm-turn`; and `deno check --no-lock supabase/functions/gm-turn/index.ts` with **no** `TS2305` / missing export for `journeyVerbForActionId`. Quote that absence in the PR body. `check:gm-turn` printing pass is not enough.

## Files you may read

- `src/game/travelJourney.ts`, `src/game/rules/pushOnChoice.ts`, `src/game/completedEventPacket.ts`
- `src/game/finalOptions.ts` (read only), `src/game/playTranscript.ts`, `src/game/playerOptions.ts` (read only unless a consumer must take the typed record)
- `supabase/functions/_shared/gm/travelJourney.ts`, `supabase/functions/_shared/gm/completedEventPacket.ts`, `scripts/sync-gm-edge-shared.mjs`, `scripts/check-gm-turn-entry.mjs`
- `src/__tests__/replayBank/liveFail67JourneyTypedChips.bank.ts`, other liveFail files, `writerQueue.ts`
- `src/__tests__/replayBank/randomWalk.bank.ts`, `randomWalkInvariants.ts` (read only)
- `docs/cursor-tasks/HISTORY.md` (H2, H11, H13, H18), `67-p11-journey-pads-typed-at-source.md`, `66-*.md`, `64-*.md`
- `C:\Users\littl\synapticgm-run-logs\67-walk-findings.md`, `67-pr-body.md`

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/game/travelJourney.ts`
- a new small `src/game/` module only if item 2 needs it, plus `src/game/travelJourney.ts` / `completedEventPacket.ts` imports of it
- `src/game/completedEventPacket.ts` only if the import path of `journeyVerbForActionId` must follow that module
- `supabase/functions/_shared/gm/travelJourney.ts` only to re-export `journeyVerbForActionId` from the one synced source
- generated twin of the new small module, via `sync:gm-edge` only
- the new fixture `src/__tests__/replayBank/liveFail69JourneyTypedCommit.bank.ts`
- `docs/cursor-tasks/00-README.md` (untick 67 in this brief's docs commit if not already; tick 69 only on STATUS: DONE). Do not tick 66.

Do not edit `randomWalk.bank.ts` or `randomWalkInvariants.ts`. Do not weaken `chip-set-stale`.

## Acceptance criteria

- Offered journey clicks commit from the typed record. Label phrase tests are not consulted when the chip was found by id.
- The 69 fixture is red before and green after, and does not use label regex, kindRoll planting, or id-equals-label.
- Edge stub exports `journeyVerbForActionId` from the one source. `deno check` has no TS2305 for that name. No second verb table.
- liveFail57/60/62/63/67 and `writerDoubleGmResult` stay green. Named walk does not STOP. Default walk recorded.
- Walk files untouched. `chip-set-stale` unchanged.

## Forbidden

- More ORs of typed field plus phrase; `input = pickedJourneyChip.label`; any new phrase list or regex bind (H2).
- Finding Talk or any chip by label text. Asserting id-commit equals label-commit as proof. Scanning `kindRoll` to plant an encounter.
- A second copy of `JOURNEY_APPROACH_VERB`. Force-syncing all of `travelJourney.ts`. Hand-editing a generated twin. Fixing unrelated deno errors.
- Editing walk files; weakening, skipping or `.fails`-marking any test or invariant. `result.rolls?.` or other guards in `resolveTurn.ts`.
- Implementing 64; reviving failed-61; reverting #98/#99/#100; reverting 66 or 67 wholesale.
- Model API / OpenRouter calls. Secrets. OneDrive. `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Cloud Agents. Worktree. Fireworks. Gemini. Loops. One fix attempt per failing check.

## Suggested model

Stronger model to plan in 3–6 lines (how offered-chip commit will branch on the typed record, where the one-source verb helper will live, how the fixture will be red on this commit), then implement in the same session. Do not switch into plan mode or end after the plan.

## Branch and PR

Work on `local/runner-batch`. Every commit subject starts with `[69] `. Don't merge, don't deploy, don't `git push`, don't run `gh`. Tick README 69 only when the last line is `STATUS: DONE`. Write `C:\Users\littl\synapticgm-run-logs\69-walk-findings.md` and `C:\Users\littl\synapticgm-run-logs\69-pr-body.md` with "How this differs from 67", the red-then-green fixture evidence, and the deno TS2305 evidence. Do not write `PROGRESS.md`. Leave the two untracked `.cursor/rules` files untracked.

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.