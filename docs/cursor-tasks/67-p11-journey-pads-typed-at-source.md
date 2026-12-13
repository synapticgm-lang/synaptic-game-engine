# 67 — Journey pads are typed chips where each pad is made (no label→id regex)

**Phase:** Root-cause follow-up to brief 66 review (1 Dec 2026)  
**Depends on:** 66 on `local/runner-batch` (`2338ef2e`, `cf3036f6`, `3d8377b0`, `20e1d950`). Keep 66's typed pad owner (`finalSceneOptionChips`), its padTurn stamp, and its fake writer. Do not revert the 66 commits wholesale, and do not revert #98, #99 or #100.  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy if `travelJourney.ts` or `completedEventPacket.ts` changes (both have edge twins). John (t2198u) already approved runner gm-turn deploys for this programme. **The branch must not ship until 67 is REVIEW: OK** (with 66's H2 journey regex gone).

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication).

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for the fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Root cause (one line)

Journey pads are made as strings, and brief 66 then guessed their action ids by regex:
- `journeyActionIdForLabel` (`src/game/travelJourney.ts` ~717) matches walk on / travel on / press on / turn back and a verb list `face|deal with|talk|skirt|approach|slip|give|help`, which becomes `journey:meeting:<label>`;
- `normalizeJourneyActionInput` (~2316) maps the ids back to labels by regex before `commitTravelStep`.

That is H2 (recognising clicks by phrase). In addition, `verbFromActionId` (`completedEventPacket.ts` ~395) reads every `journey:*` id as `traveled`, so a road meeting (talk, face, hunt, toll) is told to the writer as travel (H18 class).

## Scope: one class only

This brief is the H2 journey bind only.

The walk stop after 66 (LitRPG 56000 T2 `journey:turn-back` `chip-set-stale`) is **not** a HERE or pad-source fault. It is a misfire in the walk's wiring and needs its own test-only brief (68, to be written). Diagnosis 1 Dec ~10:50 UK: `diag67-walk-turnback.txt`.
- T1 `exit:sp-hub-cathedral-close:travel` changed place to "On the road between places". The pad changed correctly to road chips (`journey:onward`, `journey:turn-back`, …).
- T2 Turn back returned to the starting place. The pad after it is the starting place's pad again, which is correct.
- `randomWalk.bank.ts` builds `snap` with `prevChipActionIds: prevChipIds`. That compares the pad *after* this pick with the pad from *two* picks back, so a round trip fires `chip-set-stale`.

Do not touch `randomWalk.bank.ts` or `randomWalkInvariants.ts` in 67. Do not weaken `chip-set-stale`. Expect the named walk to STOP at that same T2 misfire until 68 lands. Record it; do not fix it here.

## Goal

Every journey pad is created as a typed chip `{ label, actionId, kind, slotCategory }` by the function that makes it. The label and the id come from the same constant or record, and nothing recognises the label afterwards. A picked journey id is resolved by id lookup in that same source. Meeting chips carry a typed approach, and their verb comes from that approach, not from the label.

## What to build

1. **Typed at the source.** Each builder that today returns label strings returns typed chips instead (or alongside, from one record):
   - `journeyPadLabels`: Walk on and Travel on;
   - `encounterPads` (`travelJourney.ts` ~574): `LIVES_PAD`, `HUNT_ANIMAL_PAD`, `TALK_PAD`, the camp pads, `FIXED_ENCOUNTER_PADS`, `NAME_PASSAGE_PAD`, `TOLL_PASSAGE_PAD`, `GO_AROUND_PAD`;
   - `jobChip` (~1807, `JOB_CHIP`);
   - `CAMP_CHIP`;
   - the turn-back chip;
   - `pushOnChoiceSet` (`rules/pushOnChoice.ts` ~93, including the confirm/cancel chips).

   Ids are structured from what the builder already knows:
   - `journey:onward`, `journey:travel-on`, `journey:turn-back`, `journey:camp`;
   - `journey:push-on:<option>`, `journey:job:<job>`;
   - `journey:meeting:<encounter.kind>:<approach>`, where `<approach>` is a typed key owned next to the pad constant (talk, face, deal, skirt, approach, sneak, champion, hunt, name, toll, go-around…). It is never derived from the label text.

   The march-warn tail (`stampMarchWarn` / `withMarchWarnPads`) changes the label only; the id stays the same.
2. **Delete `journeyActionIdForLabel` and `normalizeJourneyActionInput`.** `journeyPadChips` returns the builders' chips. `commitTravelStep` (and any other consumer of a journey pick) resolves the picked action id by exact lookup in the chips the same owner offered for that state, then acts on the typed record (approach, job, option). No regex on ids or labels. Free-typed text keeps its existing path; do not add a new phrase map.
3. **Verb from the typed approach.** `verbFromActionId` maps `journey:onward`, `travel-on`, `turn-back` and `push-on` to `traveled`. It maps `journey:meeting:*:<approach>` through one table keyed by the typed approach (talk/name/toll → `spoke`, face/champion/hunt → `attacked`, skirt/sneak/go-around → `traveled`; decide the rest from what `commitTravelStep` actually does for that approach, and list the table in the PR). It maps `journey:camp` and `journey:job:*` to the verb their commit really performs. Neither is `traveled` unless the commit moves the player. Keep this table in one place.
4. **Must-fail-first fixture**, `src/__tests__/replayBank/liveFail67JourneyTypedChips.bank.ts`, using the existing writer double, with no model calls.
   - Start a LitRPG and an RPG journey (for example seed 56000, T1 `exit:sp-hub-cathedral-close:travel`).
   - Assert every shown journey chip has an id produced by its builder.
   - Put a road meeting on the stretch through the existing encounter source (no seed special case). Assert that its Talk chip's verb is `spoke` (not `traveled`) and that picking it reaches the same commit as before.
   - Also assert `rg "journeyActionIdForLabel|normalizeJourneyActionInput" src` is empty after the fix. Express this in the PR evidence, not as a test that greps.
   - It must fail on this branch before the fix (meeting verb `traveled`) and pass after.
5. Re-run liveFail57, 60, 62, 63 and 67 plus `writerDoubleGmResult` (all green), the named walk (expected STOP at the T2 turn-back misfire; record it) and the default walk once. Write `C:\Users\littl\synapticgm-run-logs\67-walk-findings.md`.

## Files you may read

- `src/game/travelJourney.ts`, `src/game/rules/pushOnChoice.ts`, `src/game/completedEventPacket.ts` (`verbFromActionId`)
- `src/game/finalOptions.ts` (`finalSceneOptionChips`, read only), `src/game/playTranscript.ts`, `src/game/playerOptions.ts` (read only unless a consumer must take the typed record)
- `src/__tests__/replayBank/randomWalk.bank.ts`, `randomWalkInvariants.ts` (read only), the liveFail files, `writerQueue.ts`
- `C:\Users\littl\synapticgm-run-logs\66-walk-findings.md`, `diag67-walk-turnback.txt`
- `docs/cursor-tasks/HISTORY.md` (H2, H13, H18), `61-*.md`, `64-*.md`, `66-*.md`

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/game/travelJourney.ts`
- `src/game/rules/pushOnChoice.ts`
- `src/game/completedEventPacket.ts` (`verbFromActionId` journey mapping only)
- `src/game/playTranscript.ts` / `src/game/playerOptions.ts` only if a consumer must take the typed record (no label matching)
- the new fixture `src/__tests__/replayBank/liveFail67JourneyTypedChips.bank.ts`
- `docs/cursor-tasks/00-README.md` (tick this brief only if the last line is `STATUS: DONE`)

If a changed `src/game/` file has an edge twin (`travelJourney.ts`, `completedEventPacket.ts`), run `npm run sync:gm-edge`, commit the twins, and run `npm run check:gm-edge` and `npm run check:gm-turn`. Never hand-edit a twin.

## Acceptance criteria

- `journeyActionIdForLabel` and `normalizeJourneyActionInput` are deleted. No regex or phrase list maps journey labels to ids or ids to labels.
- Every journey chip's id comes from the builder that made the pad. A pick is resolved by id lookup in that owner.
- Meeting verbs come from the typed approach. `journey:meeting:*` is `traveled` only for approaches that move the player.
- The new fixture is red before and green after. liveFail57/60/62/63 and `writerDoubleGmResult` stay green. 66's typed owner is unchanged.
- `chip-set-stale` is not weakened. The walk files are not touched.

## Forbidden

- Any regex, phrase list or name match binding labels to ids (H2); `label:` ids; a second journey pad list.
- A stale filter in `finalOptions`, a restamp, or a catch-path rebound (failed-61); implementing brief 64.
- Editing `randomWalk.bank.ts` / `randomWalkInvariants.ts`, or weakening, skipping or `.fails`-marking any test or invariant.
- `result.rolls?.` or other guards in `resolveTurn.ts`.
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never use OneDrive. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Shipping

`local/runner-batch` must not ship until 67 is REVIEW: OK. Ship-Batch pushes the whole branch ([46], [63], [62], P01, [65], [66], 67). The runner script is unchanged.

## Suggested model

Top model to plan (3–6 lines: the builders that make journey pads, the typed id shape, the approach→verb table, and deleting the two regex functions). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on `local/runner-batch`. Every commit subject starts with `[67] `. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands. Tick this brief's box only when the last line is `STATUS: DONE`. Write the PR body to `C:\Users\littl\synapticgm-run-logs\67-pr-body.md` with "How this differs from earlier attempts" (H2, 66's regex bind, H18) and "gm-turn deploy needed".

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`. A walk STOP at the known T2 turn-back misfire (brief 68) does not make 67 a STOP. Record it, and finish with DONE if items 1–5 are met.
