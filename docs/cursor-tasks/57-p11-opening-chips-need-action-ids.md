# 57 — Opening scene chips must carry action ids; a real Search must not fail loud

**Phase:** Root-cause follow-up to brief 56 (walk STOP, 30 Nov 2026)  
**Depends on:** 55 (`986dc727..85c75c56`) and 56 (`fb945fc7`, `0b8348cc`), still local on `local/runner-batch`  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy only if you change a file that has an edge twin. John (t2198u) already approved runner gm-turn deploys for this programme.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

## Goal

Every chip shown after the opening, including "Search the area", is a real engine chip: it has an action id in the verb union and target ids that exist in state. Picking it builds an honest packet, does not trip `checkPacketInvariants`, and does not paint "Sorry, something backfired — try again". Brief 55's loud fail stays; it must not fire on a legal opening pick.

## Background

Brief 56's no-model walk stopped on the first seed (`C:\Users\littl\synapticgm-run-logs\56-walk-findings.md`):

- LitRPG, seed **56000**, turn 1, picked **Search the area**.
- Invariant: `packet-action` / `storyteller-retry-after-pick`.
- A reproduction on this branch logged `packet-invariant` `missing-action-id` (actionId null). The player saw "Sorry, something backfired — try again". No writer call. `state.offeredPad.chips` was empty; the four labels were `Search the area`, `Refuse the pact`, `Reach into the pocket`, `Look around`.

Those labels are painted as bare strings by `coverLookPads` / `liveCoverPads` in `openingEstablishment.ts` (around 2594–2612) and then folded into the opening pad by `withOfferPads`. The same "Search the area" already has a typed chip in `collectSceneAffordances` (`sceneAffordances.ts` around 778–796): `actionId: object:place:${place}:search`, `entityId: place:${place}`. The opening path never uses that chip. Brief 55 then correctly refuses to send a packet with no action id.

The other 56 finding (opening journal counted as the story's main quest, live #98) is **brief 58**, not this brief. Do not touch `mainQuestEnd.ts` / `finishedMainQuest` here.

**Previous attempts:** HISTORY H2 (phrase lists to recognise clicks), H5 (canned or fallback packets), H6 (hidden retries), H7 (a special opening pad beside the live path), H18 (tests on helpers while the live pad still ships labels). Briefs 47, 54 and 55 put action ids and real targets on scene chips and made a broken packet fail loud; they did not stop the opening cover pad from offering labels with no chips. Brief 51 still owns Search *results* (`searchFound`). This brief only makes the Search *chip* real so that path can run. Your PR must say how this differs from 47, 51, 54 and 55.

Do not weaken `checkPacketInvariants`, skip the loud fail on openings, or add a "Search the area" regex in `resolveTurn`.

## What to build

1. **One chip source for the opening pad.** Opening cover choices ("Search the area", "Look around", and the other live opening labels on that pad) must come from the existing affordance / engine-chip path (`collectSceneAffordances` or the same function that already builds those action ids), not from a second list of bare strings. Extend `openingEstablishment.ts`; do not add a new pad module.
2. **`offeredPad.chips` is populated** for those opening labels, each with a union action id and real target ids. `storyChipTargetsAreReal` must pass for every chip on the seed-56000 opening pad.
3. **Must-fail-first fixture.** Add a replay-bank (or targeted `resolveTurn`) fixture from LitRPG seed 56000, turn 1, "Search the area", built the same way the walk starts a game (`buildNewGameState` / `stampOpening` / `resolveTurn` or `resolveTurnHeadless`, existing writer double, no paid call). On `0cacf7a5` (and on this branch before your fix) the fixture must fail: packet has no action id and/or the turn paints `PACKET_INVARIANT_RETRY_MESSAGE`. After the fix it must pass: the packet has a real Search action id, `checkPacketInvariants` is null, there is no Try-again page, and if this is a Search verb the packet has `searchFound` (found ids in state, or found-nothing), per brief 51.
4. **The walk.** After the fix, `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts` must get past LitRPG seed 56000 turn 1 Search (set `SGM_RANDOM_WALK_COUNT=1` and `SGM_RANDOM_WALK_TURNS=3` for the named check, then run the default walk once). If the walk then fails on a *different* invariant, do not expand this brief and do not weaken the invariant. Record the new finding in `C:\Users\littl\synapticgm-run-logs\57-walk-findings.md` and end `STATUS: STOP walk found further engine bugs (see 57-walk-findings.md)`, except the already-known #98 opening-journal main-end case, which is brief 58 (`liveFail98RpgEarlyEnd.bank.ts` stays red until 58).
5. Tick this brief's checklist box in `00-README.md`.

## Duplication to remove

The bare label lists in `coverLookPads` / `liveCoverPads` (and any other opening string list that re-states Search / Look around). One affordance source must own those chips. Do not add a second Search action-id builder.

## Files you may read

- `src/game/openingEstablishment.ts` (`coverLookPads`, `liveCoverPads`, `withOfferPads`, and the `finish` / pad-write path around 2242–2255)
- `src/game/sceneAffordances.ts` (`collectSceneAffordances`, Search chip around 778–796)
- `src/game/completedEventPacket.ts` (`checkPacketInvariants`, `storyChipTargetsAreReal`, `verbFromActionId`) — the checks stay
- `src/game/resolveTurn.ts` (the brief 55 loud-fail block only, to see when it fires)
- `src/game/liveOpening.ts` if the opening pad is also written there
- `src/__tests__/replayBank/randomWalk.bank.ts` and `randomWalkInvariants.ts`
- `src/game/playtest51SearchCommitsFoundIds.test.ts` (Search results; do not redo 51)
- `C:\Users\littl\synapticgm-run-logs\56-walk-findings.md`

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/game/openingEstablishment.ts`
- `src/game/liveOpening.ts` or `src/game/playTranscript.ts` only if that is where opening `offeredPad` is actually written; say why in the PR body
- `src/__tests__/replayBank/` fixture + test for seed 56000 (new), or `src/game/playtest57OpeningChipsNeedActionIds.test.ts` if you can drive the same `resolveTurn` path there without a second harness
- `docs/cursor-tasks/00-README.md` (tick this brief)

Nothing else. Do not change `checkPacketInvariants`, `mainQuestEnd.ts`, or `rpgEndings.ts`. Do not weaken walk invariants.

## Edge twins

If you change a file that has a twin under `supabase/functions/_shared/gm/`, run `npm run sync:gm-edge` and commit the twins. Never hand-edit a twin. Then the PR must say "gm-turn deploy needed — John's yes required" and `npm run check:gm-turn` must pass. If you only change client opening-pad code with no twin, say so and do not claim a deploy is needed.

## Acceptance criteria

- Fail the packet, not the wording. No word lists or regex scrubs.
- The seed-56000 fixture fails before the fix and passes after. The PR shows both runs.
- After the fix, picking "Search the area" on that opening does not paint "Sorry, something backfired — try again", and `checkPacketInvariants` is null.
- Every chip on that opening pad has an action id and real targets, not only Search.
- Briefs 51, 54 and 55 tests still pass. Option counts stay exactly 4 LitRPG / 4 RPG / 3 tabletop on judged story turns.
- `liveFail98RpgEarlyEnd.bank.ts` is left red for brief 58.

## How to verify

- Sanity only, not proof: `npm run typecheck`, `npm run lint`, `npm run check:gm-edge`, the new fixture, `npx vitest run src/game/playtest51SearchCommitsFoundIds.test.ts src/game/playtest55ExhaustiveOutcomes.test.ts`, and the walk command in "What to build" step 4. If you touched a twin, also `npm run check:gm-turn`.
- Real check (Synapticgm or John, after review; Cursor doesn't run it): a person-read live LitRPG game on www.synapticgm.com. Turn 1 may include Search the area; that pick must get a real beat, not the backfired line. Count 4/4/3.

## Forbidden

- Weakening or skipping `checkPacketInvariants` or the brief 55 loud fail (including an opening-only exemption).
- A regex or word list over "Search the area" / "Look around" in `resolveTurn` or the packet.
- A second Search chip builder, a canned packet, or a hidden retry (H2, H5, H6, H7).
- Fixing brief 58's opening-journal main-end bug in this brief.
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Suggested model

Top model to plan (3–6 lines naming the opening pad source, the affordance chip, and the seed-56000 fixture). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on the runner's local batch branch (`local/runner-batch`). One PR for this brief only. Every commit subject starts with `[57] `. Tick this brief's checklist box in `docs/cursor-tasks/00-README.md` in the same commits. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands from this Cursor session. The runner, not this session, ships the batch (55, 56, 57 and 58 together) and may deploy gm-turn under John's standing yes.

Write the PR body to `C:\Users\littl\synapticgm-run-logs\57-pr-body.md`. It should cover how this differs from 47, 51, 54 and 55; the before and after fixture runs; walk results; and whether gm-turn deploy is needed.

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
