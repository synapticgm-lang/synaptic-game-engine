# 103 — Quest Library B: quiet-by-default NPC offers and conversation cues

**Phase:** Section 2, Quest Library part B (run order 43, 42, 102, 103, 104, 105)  
**Depends on:** 43 (places), 42 (people), 102 (library). README proposals P-Q1, P-Q2, P-Q3 and P-Q5 must be recorded as decisions. If the README still lists any of them as proposed when you start, STOP: `STATUS: STOP needs-decision P-Qn`.  
**Who does it:** Cursor, one fresh chat, Plan then Implement  
**Model:** claude-opus-5-5-high (core engine; do not switch)  
**Time cap:** 90 minutes. **Gate:** edge twins change, so a gm-turn deploy needs John's yes. Never deploy.  

Read the README (including "Runner protocol"), `CODING.md`, `HISTORY.md` (H16, H18) and `DUPLICATION.md` first. Pack spec: `C:\Users\littl\synapticgm-research\quest-library\03-BLUEPRINT-AND-CHAIN-SCHEMA.md` section 10 (read only that).

Base: `local/runner-batch` with 43, 42 and 102 committed. Find code by name.

## Goal
Most people never offer a quest. A natural giver may offer from their role pool, rarely and quietly. An ordinary person may raise a concrete problem in conversation, and the player may choose to help. Offers are spoken lines and normal chips, with no markers. One generator builds every quest.

## Verified building blocks (b9f03d63)
- Person row (after 42): `roleHint`, sheet `job` (`npcSheet.ts`, generated people), `disposition`, `said[]` topics, `shouldExit`/`exitReason`, `seenVisit`. `hasOpenAsk` (`questGiver.ts` ~50) already reads a spoken want or offer or a live quest. `currentVisitKey` is in `npcMemory.ts` (~506).
- Place row (after 43): `PlaceRecord` already holds `questCards` (`settlementQuestCards.ts`: 20 template cards).
- The one quest builder: `generateSideQuest` (`questGenerator.ts` ~143, private, takes `SideQuestSeed` ~127). Callers: `ensureQuestFloor`, `offerHubSideJobs`, `applyQuestAddProposals` (`director.ts` ~1043; `resolveTurn.ts` ~1911 and ~2556). Targets: `questTargets.ts`; routes: `questRoutes.ts`.
- Seeded rolls: `createHashRng` in `seededRng.ts` with `state.seed`. The 4/4/3 owner: `finalSceneOptionChips` (`finalOptions.ts` ~173).
- Library (102): `npcRolePools`, `problemTags`, `offerMechanics`, `libraryMode`.

## What to build
Red tests first, through `resolveTurnHeadless`: (a) seeded visits to people of class none never produce an unprompted offer; (b) never more than 1 unprompted offer per scene visit; (c) a cue turn shows an "Offer to help" chip, clicking it starts a quest with its giver and every target placed. (c) fails today because the typed id has no branch in `resolveOutcome` (HISTORY H18; D-99, D-100).
1. `src/data/quests/questOfferClasses.ts`: role -> class (none, colour, giver) from README P-Q2, one entry per `npcRolePools` key except `system`. A test fails if a key is missing or listed twice.
2. `src/game/questOffers.ts` (new; twin by sync):
   - `npcOfferClass`: the pool key is an exact normalised match of `roleHint`, else the sheet `job`, to a `npcRolePools` key. No match means none. Never a regex over prose or facts.
   - `ambientOffer`: roll `createHashRng(state.seed, npcId, visitKey, 'offer')`. Chances come from `QUEST_LIBRARY.offerMechanics.ambientOfferChance`. The modifiers exist in the pack only as sentences, so typed constants here are their one numeric source: -0.15 if any offer was made this scene, -0.10 per open side quest above 3, -0.20 if this person already offered this visit, +0.10 if friendly or better (a test pins the three chances to the JSON). Gate: no offer if the person is hostile, fleeing, in combat, unconscious, leaving (`shouldExit`), has an open ask, or the blueprint fails mode, band, repeat or genre filters. Use the typed fields that exist; the plan lists any gate the state cannot express yet, and that gate is skipped, not faked from prose.
   - Eligible blueprints: the person's role pool filtered by `libraryMode`, level band (the level source `questGenerator.ts` already reads), `repeatPolicy` and not the same archetype as the last offer. Most specific first, seeded tie-break.
   - `conversationCue`: after a Talk turn, one seeded roll per person per visit (P-Q5), only if a blueprint with `problemTags` is reachable for them (role pool, plus CNV-01 when their role is in its `npcRoles`). The cue is stored on the person row (`cue: {tag, blueprintId, turn, state}`, states flavour, offered, accepted, quiet). It is a field on the one people row, not a second memory. At most 1 pending cue; 2 cued offers per scene.
3. Binding: add `blueprintId` to `SideQuestSeed` and to `Quest` (`types.ts`). `generateSideQuest` stays the only builder; strategy comes from `engineStrategy`. Every slot binds from real state and all targets are placed at once. If any slot cannot bind, there is no offer and the cue stays flavour.
4. Surface: a typed scene fact in the writer packet says who raised what problem (the writer may voice only that). One chip, typed id `quest-offer:<npcId>:<blueprintId>`, joins the exact pad through the count owner and takes a slot per P-Q3. It never adds an option. It needs its verb branch, and the packet invariant stays as strict as it is.
5. Ignore or decline: the cue goes quiet when the scene ends. Resurfacing through another person is NOT in this brief.

Unchanged: `ensureQuestFloor`, `offerHubSideJobs`, the quest floor of 1, settlement cards, main spines. The plan states how library offers count beside them (an active library quest counts as an open side quest).

## Files you may change
New: `src/data/quests/questOfferClasses.ts`, `src/game/questOffers.ts`, their tests, `src/__tests__/replayBank/questOffers103.bank.ts`. Existing, only for the hooks above: `questGenerator.ts`, `types.ts`, `npcMemory.ts`, `finalOptions.ts`, `choiceRanking.ts` (only if the chip needs a rank), `resolveTurn.ts` (hook calls only), `completedEventPacket.ts` (the cue fact), `verbFromActionId` and `resolveOutcome` live in this file, so no extra file is needed, `saveMigration.ts` (defaults only). Twins through sync only. Nothing else; the README, `DUPLICATION.md`, `HISTORY.md` and the 3 standing untracked files are off limits.

## Checks and commit
The Runner protocol checks. One local commit: `[103] Quest Library B: quiet NPC offers and conversation cues`. Summary: `C:\Users\littl\synapticgm-run-logs\103-summary.md`. Duplication removed: none, or list it. Real checks (Synapticgm): person-read live games in all three modes with a cue and an accept, counting 4 / 4 / 3.
