# 102 — Quest Library A: one data file and one loader (no behaviour change)

**Phase:** Section 2, Quest Library part A (run order 43, 42, 102, 103, 104, 105)  
**Depends on:** nothing in code. It is queued after 43 and 42 only to keep one job in flight; run it earlier if allowance allows just one job.  
**Needed by:** 103, 104, 105  
**Who does it:** Cursor, one fresh chat, Plan then Implement  
**Model:** auto (do not switch)  
**Time cap:** 90 minutes. Nothing live imports the library yet, so no edge twin changes and no deploy.  

Run-order override (13 Dec 2026): Brief 102 is authorised to run before 43 and 42 while 43 is stopped. It changes only three new files and no live behaviour. Brief 103 still waits for 43, 42 and 102.

Read the README (including "Runner protocol"), `CODING.md`, `HISTORY.md` (H16, H18) and `DUPLICATION.md` (skim; no row applies). The Runner protocol is part of this brief.

Base: `local/runner-batch` after 43 and 42 (or `b9f03d63`). Find code by name.

## Goal
Bring the verified v0.3 Quest Library pack into the repo as one data file with one typed loader and one validator, so later briefs read it and nothing else. Side quests and chains only; main-quest spines and opening hook decks stay the single source for main quests and openings.

## Source (outside the repo; never edit it)
`C:\Users\littl\synapticgm-research\quest-library\quest-blueprints-full.json`: 469,253 bytes, sha256 `DF1A09984E34E4F1FDA917C9637A5207DD25E0AEE4E851EF9A518F6CC36726DF`, version `0.3-research` (13 Dec 2026). Design text is in the same folder: `03-BLUEPRINT-AND-CHAIN-SCHEMA.md` (read sections 1, 5, 6 and 10 only). Do not open the 470 KB JSON in the editor; inspect it with the validator or a one-line `node -e`.

## Verified shape (13 Dec 2026)
Top-level keys: `meta`, `chainMechanics`, `twists` (40), `skills` (33), `scenarios` (14), `npcRolePools` (88 role -> blueprint ids), `blueprints` (412), `chainWebs` (25, 150 edges), `offerMechanics`, `problemTags` (25), `conversationExamples` (6). Blueprints: 96 core, 231 skill, 84 scenario, 1 conversation (CNV-01 The Lost Pet). Real blueprint fields are `id`, `title`, `archetype`, `archetypeName`, `modes`, `combat`, `levelBand`, `length`, `repeatPolicy`, `engineStrategy`, `hookConcept`, `worldSlots` (strings such as `giver:resident`, `target:person@nearby-place`, `clue-people:2`), `resolutionPaths`, `twistIds`, `chain` (`onSuccessUnlocks`, `onFailureUnlocks`, `onCompromiseUnlocks`), `chainChance`, `pool`, `scenarios`, `problemTags` (43 blueprints), `npcRoles` (CNV-01). Spec section 1 sketches `slots` and `stages` objects; the data does not have them. The data wins.

## What to build
Red test first: `src/game/__tests__/questLibrary.test.ts` imports the loader and fails because it does not exist.
1. Copy the JSON byte for byte to `src/data/quests/questLibrary.json` and verify the sha256 matches. This is the only repo copy and the live source from now on (the research copy becomes an archive; say so in the summary). Each blueprint carries `status: "research-only (not in repo)"`; leave it and ignore it.
2. `src/data/quests/questLibrary.ts`, typed readers over that file:
   - `QUEST_LIBRARY` (parsed once, read-only), `questBlueprint(id)`, `blueprintsInPool(key)`, `rolePool(role)`, `blueprintsForProblemTag(tag)`.
   - `libraryMode(engineMode)`: `litrpg` -> `litrpg`, `dnd` -> `tabletop`, `rpg` -> `story-rpg`; `pyoa` -> none (the pack has no PYOA mode; PYOA never gets library quests). `EngineMode` is in `types.ts` (~1851).
   - `parseWorldSlot(str)`: one parser returning a typed slot (key, kind, role or ref, nearness, count). A slot string it cannot parse is a validator error.
   - `engineStrategy` is checked against `QUEST_STRATEGIES` in `writerContract.ts` (import it; never retype the list).
   - `validateQuestLibrary(lib)`, pure, returns a list of error strings.
3. The test runs the validator on the real file and asserts the counts above plus: no duplicate ids or titles; 1,360 chain links, every link, twin, pool id, problem-tag id and web edge resolves; every web edge is present on its source blueprint's `chain`; every `engineStrategy` and `modes` value is known; every blueprint has at least 3 `worldSlots` and 3 `resolutionPaths` (as the pack claims). If a pack claim is false on the real file, do not edit the data: assert what is true and list the exact ids in the summary. Add mutation cases (duplicate id, dangling link, unknown strategy) that make the validator fail.
4. `npm run check:gm-edge` must still print "edge copies match" (nothing imports the library from an edge file yet).

## Files you may read
The source JSON (by script), the spec sections above, `src/game/writerContract.ts` (`QUEST_STRATEGIES` only), `src/game/types.ts` (`EngineMode` only).

## Files you may change
`src/data/quests/` already holds the three main-spine files; leave them alone. Only these three new files: `src/data/quests/questLibrary.json`, `src/data/quests/questLibrary.ts`, `src/game/__tests__/questLibrary.test.ts`. Not `questGenerator.ts`, not `settlementQuestCards.ts` (its 20 cards stay until 103 decides how the pools extend them), not anything else.

## Duplication
Removes none. Adds no second quest table or strategy list: the test fails if `questLibrary.ts` declares its own copy of the strategy names.

## Checks and commit
The Runner protocol checks. One local commit: `[102] Quest Library: one data file and loader (pack v0.3, no behaviour change)`. Summary: `C:\Users\littl\synapticgm-run-logs\102-summary.md`, including any false pack claim.
