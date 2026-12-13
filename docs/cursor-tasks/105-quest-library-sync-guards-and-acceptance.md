# 105 — Quest Library D: edge sync, guards across all three modes, live acceptance

**Phase:** Section 2, Quest Library part D (run order 43, 42, 102, 103, 104, 105)  
**Depends on:** 102, 103, 104 committed  
**Who does it:** Cursor, one fresh chat, Plan then Implement  
**Model:** auto (do not switch). This brief is checks and guards. If a check finds a real engine fault, STOP with findings; do not fix it inside this brief (it gets its own brief).  
**Time cap:** 90 minutes. **Gate:** a gm-turn deploy needs John's yes. Never deploy.  

Read the README (including "Runner protocol"), `CODING.md`, `HISTORY.md` (H11, H17, H18) and `DUPLICATION.md` first.

Base: `local/runner-batch` with 102, 103 and 104 committed. Find code by name.

## Goal
Make the Quest Library safe to ship: the edge copies are generated and boot, every fix from 103 and 104 has a permanent guard in all three modes, and Synapticgm has an exact live checklist.

## What to do
1. **Edge sync.** Run `npm run sync:gm-edge`, then `npm run check:gm-edge` ("edge copies match") and `npm run check:gm-turn`. List every new or changed twin (expected: `questLibrary` data and loader, `questOffers`, `questChain`, the offer-class table, packet, types). `check:gm-edge` green is not enough (H17): run a Deno type check of `supabase/functions/gm-turn/index.ts` with the installed Deno (`deno check`; find the entry by name) and paste the result. Report the byte size the 470 KB library adds to the edge bundle. If the JSON cannot be imported by the edge runtime through the existing sync, STOP with the plan; never hand-copy a twin.
2. **Guards.** One new fixture file `src/__tests__/replayBank/questLibrary105.bank.ts`, run by `npm run replay-bank`, covering LitRPG (`litrpg` seed 56000), Story RPG (`rpg` seed 56001) and tabletop (`dnd` seed 56002) through `resolveTurnHeadless`:
   - quiet by default: over 200 seeded scene visits, class none offers 0 unprompted quests, colour about 10% and giver about 35% (within a stated tolerance), never more than 1 unprompted offer per visit;
   - a conversation cue (CNV-01 The Lost Pet) shows one "Offer to help" chip inside the exact pad on every turn it appears: 4 in LitRPG and RPG, 3 in tabletop, never 5, never 2;
   - accept starts a quest with a giver and every target placed; the typed chip id passes the packet invariant (no `missing-action-id`);
   - the chain roll is identical on replay; the chain bonus applies once; tabletop gets no XP bonus;
   - PYOA gets no library quest.
   Extend the Brief 56 random-walk invariants (`src/__tests__/replayBank/randomWalk.bank.ts`) with two invariants only: option count stays exact on every turn once library offers exist, and no unprompted offer comes from a class-none person. Do not weaken any existing invariant.
3. **Stub walk.** Run `scripts/stub-walk.ts` (no model) for litrpg 56000, rpg 56001 and dnd 56002, taking at least one Talk and one Travel pick; the counts must be 4 / 4 / 3 and match the new HERE.
4. **Prose check.** `npm run prose:check` offline. No new word-list rule (rule 16); a structural rule is allowed only if a fault has a detectable shape, and must flag, never rewrite.
5. **Drafts for Synapticgm.** In the summary, draft the HISTORY.md line (owner file, decision id, guard test) and the DUPLICATION.md progress line for 102–104. Cursor does not edit those files.

## Files you may change
New: `src/__tests__/replayBank/questLibrary105.bank.ts`. Existing: `src/__tests__/replayBank/randomWalk.bank.ts` (two invariants), generated twins (sync only), `docs/cursor-tasks/baseline/known-failing.json` only to shrink. Nothing else.

## Live acceptance checklist (Synapticgm runs this; Cursor does not)
Rule 1 and rule 25. A person reads the prose of every checked turn and counts options on the PR preview or www.synapticgm.com after the gm-turn deploy has John's yes.
1. Pre-ship: `test:gate`, `check:gm-edge`, `check:gm-turn` clean; prose check clean on a fresh walk; brief 63 excision check empty; #98, #99, #100 not reverted; Vercel build quota checked; backup tag and bundle saved to Drive.
2. LitRPG, Story RPG and tabletop, one fresh game each, at least 20 turns. Every turn: 4 / 4 / 3 options.
3. A quiet person (child, passer-by) never pitches a quest unprompted; a guildmaster or captain may, rarely, once per visit.
4. A cue appears in conversation (try a farm, an inn and a market); the "Offer to help" chip sits inside the exact pad; accepting starts a quest whose giver and targets are real and present; declining leaves a plain conversation and no nagging.
5. Take one quest to its end and read the chain result: either a follow-on offered quietly through its giver, or a clean stop. A 2-step or longer chain shows the bonus as a receipt, not in the prose. Tabletop shows no XP bonus.
6. No "something backfired", no raw tokens, no repeated paragraph, no reward stated in prose. Then one real-prose walk per mode (rule 22), the decision-jury, and John's yes for gm-turn, then push, boot check (no BOOT_ERROR) and one live game per mode.

## Checks and commit
The Runner protocol checks. One local commit: `[105] Quest Library D: edge sync, cross-mode guards, acceptance checklist`. Summary: `C:\Users\littl\synapticgm-run-logs\105-summary.md` with the Deno result, bundle size, twins list and the two drafted lines.
