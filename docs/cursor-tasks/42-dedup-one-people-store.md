# 42 — One people store keyed by NPC id (D9, step 1)

**Phase:** De-dup, second of the Section 2 queue (run order 43, 42, 102, 103, 104, 105)  
**Depends on:** 43 merged or committed first (both change `types.ts` and `saveMigration.ts`). Brief 40 is not a prerequisite (README D-102).  
**Needed by:** Quest Library briefs 103–105  
**Who does it:** Cursor, one fresh chat, Plan then Implement  
**Model:** claude-opus-5-5-high (core state change; do not switch)  
**Time cap:** 90 minutes. **Gate:** edge twins change, so a gm-turn deploy needs John's yes. Never deploy.  

Read the README (including "Runner protocol"), `CODING.md`, `HISTORY.md` (H8, H10, H18) and the `DUPLICATION.md` row D9 first. The Runner protocol is part of this brief.

Base: `local/runner-batch`, written against `b9f03d63` (PR #103). Find code by name.

## Goal
Everything the game remembers about a person lives on one row keyed by NPC id in `state.npcMemories`. The second memory store is folded into it and deleted. No behaviour change.

## Verified state (13 Dec 2026, b9f03d63)
- `state.npcMemories: NpcMemory[]` (`types.ts` ~1167) already is the person row: id, name, `disposition`, `facts`, `currentMood`, `roleHint`, `durability`, the sheet fields picked once by `npcSheet.ts`, `said[]`, `meetCount`, `seenVisit`. It stays the one store.
- The second store: `state.arcDirector.npcMemories: NpcMemoryLedger[]` (`arcDirector.ts` ~192; type in `npcMemoryLedger.ts`: npcId, keyMoments, memories, lastUpdated, dedupeKeys). The old brief called these "two entry shapes"; they are two stores for the same person. `saveMigration.ts` (~252) already normalises ledgers to one shape; keep that as the migration's input.
- Ledger users, production: `arcDirector.ts`, `npcCrossIntegration.ts` (~66–106), `npcMemoryRetrieval.ts` (~277, ~335), `qualityGovernance.ts` (~389), `evalHarness.ts`, `saveMigration.ts`. Tests: `src/game/__tests__/ws2-wave-b-memory.test.ts`, `ws2-wave-d-cross-integration.test.ts`, `waveA/C/D.test.ts`, fixture `src/game/__fixtures__/companions.ts`.
- Edge twins: `types.ts` and `npcRecords.ts`. `npcMemory.ts`, `npcMemoryLedger.ts`, `npcSheet.ts` have none.
- Left alone on purpose (list as follow-up 42b in the plan): `castNpcIds` and `pinnedNpcNames` (21 files), `personaMood` (keyed by place; goes with 43b), the name list in `entityRegistry.ts`, `npcRoleRegistry.ts` (static roles), `memorableMoments.ts`. Reason: the README ~600-line and 90-minute caps.

**Previous attempts:** HISTORY H8 and H10: name guards and renamers per symptom. This brief removes a store, so no guard is needed. The summary must say how it differs.

## What to build
Red test first, through `resolveTurnHeadless`: after a turn that records a key moment for an NPC (use the route the wave tests already use), the moment is on that person's `NpcMemory` and `state.arcDirector?.npcMemories` does not exist. Add the old-save case: a save with ledgers and social rows loads as one row per npcId. Add the stranger case: a ledger with key moments and no social row must not make that person count as met or present (check `isMetNpc` and the presence readers).

1. Add optional `keyMoments`, `memories`, `lastUpdated`, `dedupeKeys` to `NpcMemory`, reusing the types in `npcMemoryLedger.ts` (move them to `types.ts` only if import direction needs it). The ledger helpers then work on `NpcMemory`; delete `npcMemoryLedger.ts` if nothing remains.
2. Repoint every user above to one lookup by npcId.
3. `MAX_NPC_MEMORIES` (`npcMemory.ts` ~719) trims the social list; ledgers were never trimmed. The plan states what trimming does to a trimmed person's moments. If the only fix is a new cap rule, STOP with the plan.
4. `saveMigration.ts`: migrate ledgers onto rows (create a bare row only if the stranger test stays green), then drop `arcDirector.npcMemories` from the type and defaults.
5. Run `npm run sync:gm-edge`; list the twins changed.

Tests that fail only because they read `arcDirector.npcMemories` are rewritten in the same commit and listed old -> new. More than 25 changed tests: stop and report the blast radius.

## Files you may read
The files named above, `src/game/npcMemory.ts` (search by export), `src/game/npcSheet.ts`, `src/game/questGiver.ts` (`hasOpenAsk` only). Nothing else.

## Files you may change
- `src/game/types.ts`, `npcMemoryLedger.ts` (reduce or delete), `arcDirector.ts`, `npcCrossIntegration.ts`, `npcMemoryRetrieval.ts`, `qualityGovernance.ts`, `evalHarness.ts`, `saveMigration.ts`, `npcMemory.ts`, `defaults.ts` if it seeds the ledger
- the tests and fixture named above
- new replay-bank fixture `src/__tests__/replayBank/peopleStore42.bank.ts`
- twins through sync only; `known-failing.json` only to shrink

Not allowed: anything else, the README, `DUPLICATION.md`, `HISTORY.md`, `CODING.md`, the 3 standing untracked files.

## Duplication removed
`arcDirector.ts:ArcDirectorState.npcMemories`, `npcMemoryLedger.ts:NpcMemoryLedger` (as a separate row type), and the two-shape handling in `saveMigration.ts`.

## Checks and commit
The Runner protocol checks. One local commit: `[42] One people store: key moments and memories live on the NpcMemory row (D9 step 1)`. Summary: `C:\Users\littl\synapticgm-run-logs\42-summary.md`.

## Real check (Synapticgm, after review)
A person-read 20-turn game in each mode with at least three named people: names, roles and what each remembers stay consistent, nobody is introduced twice, and the options count 4 / 4 / 3.
