# 104 — Quest Library C: seeded chain roll, completion bonus and packet facts

**Phase:** Section 2, Quest Library part C (run order 43, 42, 102, 103, 104, 105)  
**Depends on:** 103 committed (it adds `Quest.blueprintId` and the offer path). README proposal P-Q1 must be recorded as a decision; if it is still listed as proposed, STOP: `STATUS: STOP needs-decision P-Q1`.  
**Who does it:** Cursor, one fresh chat, Plan then Implement  
**Model:** claude-opus-5-5-high (core engine; do not switch)  
**Time cap:** 90 minutes. **Gate:** edge twins change, so a gm-turn deploy needs John's yes. Never deploy.  

Read the README (including "Runner protocol"), `CODING.md`, `HISTORY.md` (H16, H18) and `DUPLICATION.md` first. Pack spec: `C:\Users\littl\synapticgm-research\quest-library\03-BLUEPRINT-AND-CHAIN-SCHEMA.md` sections 8 and 9 (read only those).

Base: `local/runner-batch` with 102 and 103 committed. Find code by name.

## Goal
When a library quest ends, a seeded roll decides whether the story chains on or stops. A finished chain pays a modest, capped bonus from the engine. The writer is told the result and narrates it; it never invents steps, rewards or completion (synapticgm-rules 3).

## Verified building blocks (b9f03d63)
- `followOnHook` in `questCompletionSchema.ts` (~17–70) is a fixed string ("Unlocks next story chapter") read only by `qualityGovernance.ts`. Replace it with the typed edge; do not add a second field beside it.
- Completion pay and the repeat ladder: `sandboxXp.ts` (~366–447) with `repeatShare` and `questIdentity` in `rules/xpPace.ts`. XP award: `awardQuestXp` (`xpPolicy.ts` ~73). Reward fields: `Quest.rewards` (xp, gold, items, `standingStake`). Standings: `factionStandings.ts`.
- Chain edges in the data (102): each blueprint has only `chain.onSuccessUnlocks`, `onFailureUnlocks` and `onCompromiseUnlocks` plus `chainChance` (0.25 to 0.60). The spec's flags, blocks and `delayTurns` are NOT in the v0.3 data. Do not invent them; list them as a follow-up in the plan.
- Rules text: `QUEST_LIBRARY.chainMechanics` (`chainRoll`, `chainBonus` with its `rules` array; read it through the loader).
- Rolls: `createHashRng` (`seededRng.ts`), `state.seed`.

## What to build
Red tests first, through `resolveTurnHeadless`: (a) the same save seed and quest id give the same chain result on replay; (b) over 2,000 seeded resolutions at base 0.30 with no modifiers the chain rate is within 3 points of 0.30; (c) completing the last quest of a 3-step chain adds the 20% XP and gold and one extra loot roll; (d) tabletop (`dnd`) gets no XP bonus. All fail today.
1. `src/game/questChain.ts` (new; twin by sync), the one home for chain logic:
   - `chainRoll(state, quest)`: roll `createHashRng(state.seed, quest.id, 'chain')`; p = clamp(`chainChance` + modifiers, 0.10, 0.85); chain if roll < p. Modifiers (typed constants; the pack holds them only as sentences): +0.10 giver friendly or better, +0.10 giver's role pool still has unseen eligible quests, -0.20 two or more open chains, -0.15 the giver's last two quests both chained. Rolled once at resolution (success or compromise); failure uses the failure edges with the same roll.
   - On chain: weighted pick, 3 for the outcome's edge list and 1 for any other eligible quest in the same giver, role or scenario pool, filtered as in 103. The follow-on is not pushed on the player: it becomes a pending offer on the giver's person row and surfaces through 103's quiet offer path (same chip, same limits). No chain means the quest ends as a one-off.
   - Chain record on the quest: `Quest.chain: {id, step}` (extend `types.ts`; `blueprintId` is already there).
2. Bonus table (typed constants, with a test that parses `chainMechanics.chainBonus.table` and compares): length 1 +0%; 2 +10% XP and gold; 3 +20% and one extra loot roll at the chain's highest band; 4–5 (cap) +30%, extra roll with rarity +1 tier (max Rare) and +1 standing with the giver's faction. Applied once, to the final quest of a chain ending in success or compromise, on the engine reward after the repeat ladder, never on writer-suggested rewards. Tabletop: no XP bonus (SRD as written); gold, loot roll and standing only. A chain broken by failure that never recovers pays nothing. Read the `rules` array for the rest.
   - The extra loot roll must call the existing chest or loot roll. If none can be called from the completion path without a second loot table, STOP with the plan and put the question.
   - The bonus shows as an engine receipt (the existing receipts path; the LitRPG System panel may show it), never as writer prose.
3. Replace `followOnHook` with a read of the typed edge; update `qualityGovernance.ts` and its tests (list old -> new).
4. Packet: one typed fact in `completedEventPacket.ts` (twin) on the offer turn ("follows: <earlier quest name> and how it ended") and on the completion turn (the receipt), built from the committed chain record only. Add the fact to the `doNot` side too: the writer states no rewards.

## Files you may change
New: `src/game/questChain.ts`, its tests, `src/__tests__/replayBank/questChain104.bank.ts`. Existing, only for the hooks above: `questCompletionSchema.ts`, `qualityGovernance.ts`, `sandboxXp.ts`, `xpPolicy.ts` (only if the bonus needs a seam), `questOffers.ts` (pending offer), `types.ts`, `completedEventPacket.ts`, `resolveTurn.ts` (hook calls only), `saveMigration.ts` (defaults only). Read-only: `factionStandings.ts`, the loot roll you name in the plan. Twins through sync only. Nothing else; the README, `DUPLICATION.md`, `HISTORY.md` and the 3 standing untracked files are off limits.

## Checks and commit
The Runner protocol checks. One local commit: `[104] Quest Library C: seeded chain roll, capped completion bonus, packet facts`. Summary: `C:\Users\littl\synapticgm-run-logs\104-summary.md`, with the bonus numbers a 4-step chain pays against four standalone quests (the pack says about 7.5% more in total). Duplication removed: `questCompletionSchema.ts:followOnHook`. Real checks (Synapticgm): person-read live games, a chain taken to its end in each mode, counting 4 / 4 / 3, the receipt visible and no reward stated in prose.
