# Repair history

Chronological ledger of SynapticGM soak repairs. Append one block per repair. Do not rewrite earlier outcomes.

Sources: `git log`, `/cursor/stores/bot/astra-universal-cleanup-review.md`, `/cursor/stores/bot/astra-full-pipeline-audit-pass50.md`.

## How to append

```
### Repair #N — YYYY-MM-DD — <short sha>
- Broke / returned:
- Fixed / deleted:
- Outcome:
```

## Ledger

### Soak repairs 1–11 — 2026-12-24 — `89bd0987` … `c923aa69`
- Broke / returned: early 50- and 100-turn soaks. Facts, speakers, travel, and quest ticks drifted. Checks then rejected real pages.
- Fixed / deleted: engine-owner fixes for quest gates, talk binding, packet truth, and sealed-page faults.
- Outcome: individual faults closed. The same families returned on the next soak.

### Soak repairs 12–19 — 2026-12-25 — `d3ab0f7d` … `52ae1485`
- Broke / returned: salvage, retry pages, leftover speech, stat receipts, and canned seal pages. A temporary DeepSeek v3.2 trial did not remove the families.
- Fixed / deleted: seal and salvage patches, name scrubbers, and receipt checks.
- Outcome: wording changed. Fallback narration and hidden retries remained.

### Soak repairs 20–27 — 2026-12-25 — `24f186b6` … `ab3caf4c`
- Broke / returned: competing finalisation, craft receipts leaking across turns, and talk settlement.
- Fixed / deleted: typed primary events, `SettledTurnRecord`, one structured page, and a six-rule writer contract.
- Outcome: real consolidation. Surrounding modules could still reinterpret the same turn. Pass 23's old craft receipt contaminated later turns.

### Soak repairs 28–33 — 2026-12-26 — `862239c4` … `6f434088`
- Broke / returned: knowledge-deficit receipts, listening stubs, presence stubs, and invented dialogue.
- Fixed / deleted: successive fallback wordings and talk-slot repairs.
- Outcome: replacement narration stayed. The engine still manufactured a page when acceptance failed.

### Repair #34 — 2026-12-26 — `39d13e11`
- Broke / returned: split action, conversation, and publication contracts.
- Fixed / deleted: one publication gate and one executed action plan.
- Outcome: later passes still rejected genuine replies.

### Repairs #35–#38 — 2026-12-26 — `207e7762` … `481fc530`
- Broke / returned: empty renders, silence rewrites, and vetoes of valid speech.
- Fixed / deleted: open-talk coverage, inventory readout, and several hard vetoes.
- Outcome: Repair #38 cut listening stubs and empty drafts. Recovery paths could still replace an accepted scene.

### Repairs #39–#43 — 2026-12-27 — `c2357877` … `97234373`
- Broke / returned: receipt replacements, listening stubs, craft-claim false positives, and lost speech. LitRPG T55 and Story RPG T64 recurred.
- Fixed / deleted: contradiction-only replace, craft-record checks, and settled-turn publication.
- Outcome: the checker was still recovering mechanics from English after settlement.

### Repair #44 — 2026-12-27 — `689a5ad4`
- Broke / returned: publication edited accepted prose and reconstructed facts from the page.
- Fixed / deleted: settle objects, work, and social outcomes before the writer. Publish a valid draft unchanged. One rewrite, then an emergency page.
- Outcome: Pass 45 wrote 299 of 300 pages. Publication improved. Front-half authority stayed split.

### Repairs #45–#47 — 2026-12-27 — `e58db722` … `a3257cc9`
- Broke / returned: dropped quotes, false craft denials, and speaker-voice slips.
- Fixed / deleted: spoken-line binding, clause-level craft denials, and rewrite reasons.
- Outcome: dialogue held better. Mechanical disagreements remained.

### Repair #48 — 2026-12-28 — `fa51289c`
- Broke / returned: item use, reward boxes, knockout travel, forge search, march exhaustion, and quest deeds.
- Fixed / deleted: carried-item resolution, box settlement, and deed credit.
- Outcome: healing, boxes, and knockout recovery held. Pass 49 still saw false quest credit.

### Repair #49 — 2026-12-28 — `ec8a2cae`
- Broke / returned: quest credit for the wrong act, title fragments as people, mis-aimed attacks, journeys ended by looking, and a repeated page.
- Fixed / deleted: step credit tied to its own act, title-piece cast blocks, aimed attacks, and travel-only journey legs.
- Outcome: Pass 50 finished 900 turns and still failed. Long rests parsed as loot. Iron and Funny were minted. Spire entry credited without the live move. A handover completed while blocked. Level-ups stayed off the page. LitRPG T112 reprinted T111.

### Repair #50 — 2026-12-28 — `31ad05af`
- Broke / returned: Pass 50 NO-GO on `ec8a2cae`. Several modules still decided what happened. `vignetteLock` minted people from prose. The take check beat rest. Quest credit did not require the settled deed. Publication could reprint the previous page. Level-ups and quest steps were not guaranteed on the page.
- Fixed / deleted: deleted `extractCastFromProse` and prose prop minting. Harvest no longer seats a person who was not already here. Save repair strips unverified cast and keeps generated people. Rest, named search, flee, and parley stay on the ordered-step plan. Enter credit requires movement. Handover transfers the carried load. Arrival on Floor 1 engages the Floor Warden. Post-prose parley settlement and prose quest haystack were removed. `bagIssue` no longer decides publication. An exact reprint is not published. Level-up, quest, and loot lines go on the engine readout.
- Outcome: Pass 51 (3×300 live DeepSeek, 28 Dec 2026) NO-GO. Fixed: phantom Iron/Funny NPCs gone, long rests parse as rest, 0 exact-repeat pages, level-ups and loot on the readout, "Hand Axe worn for warmth" gone. Partly fixed: Spire entry moves Jax but credits First Ascent on the road. Failed: blocked actions still earn quest credit and the Medallion leaves inventory (Story RPG T222, T242, T262, T282); Tabletop long rests at Blighted Farm restore no HP (17/31 from T208 to T300) because the hubless safe-rest check does not count a farm, yet the rest is recorded as done.

### Repair #51 — 2026-12-28 — `e01d8cb9`
- Broke / returned: Pass 51 NO-GO on `31ad05af`. A blocked handover still completed quests and moved the Medallion. Spire entry credited on the road. A long rest at Blighted Farm restored nothing and was still recorded as done. Brief rests, scrap searches, "exit and register", and unnamed persuasion were read as the wrong act. Props, corpses, and LitRPG bounty titles crossed into later scenes, and an emergency page dropped the NPC answer.
- Fixed / deleted: a blocked settled deed restores the quests and the bag. Entry credit waits until the player arrives, and the Floor Warden engages after that credit. A peaceful hubless place can finish a long rest; a rest that cannot happen settles blocked with the reason. Brief rest is rest. Search and take stay search and take. Exit-and-register is not a leave. Unnamed persuasion addresses the hostile who was here. Props and corpses stay at their place. Story RPG steps use the place, not a LitRPG bounty title. An open answer stays on the emergency page without repeating the player's question.
- Outcome: Pass 52 (3×300 live DeepSeek, 28 Dec 2026) NO-GO. Big wins: 900/900 AI pages, 0 emergency pages, 0 exact-repeat pages, Spire entry + Floor Warden fixed, 0 LitRPG bounty leaks in Story RPG, exit-and-register no longer travels. Two root causes still failed: (1) restBlockedReason/isSafeHubRest checked state.activeDungeon instead of isExplorableDungeon, treating the ordinary local street map as an open dungeon — blocking all 100 Tabletop rests and marking healing LitRPG camps (T173/T238/T272) as blocked, while typedFreeText.ts still logged "done: rest"; (2) LitRPG T142 ("I exit and register") was resolved as success in resolveTurn.ts (completing First Ascent 4/4) while completedEventPacket.ts independently marked the plain other action blocked for the writer.

### Repair #52 — 2026-12-28 — `488e280e`
- Broke / returned: Pass 52 NO-GO on `80e99556`. The local street map was treated as an open dungeon, so peaceful rests and LitRPG camps were refused or marked blocked while HP still healed, and a refused rest was still logged as done. Quest credit and the writer packet could settle different outcomes for the same plain action, including LitRPG T142. Story RPG scenes still carried Iron Grate, Stone Doors, and mountain-pass corpses, and a scrap search still spawned a Jerkin.
- Fixed / deleted: rest and safe-hub checks use `isExplorableDungeon`, so only a real dungeon blocks rest. A refused rest is recorded as not done with the refusal reason. `sealSettledTurn` owns the settled outcome, including travel arrival, a refused path, a road fight, a kill, and a slip past the meeting; quest rollback and `completedEventPacket` read that same outcome. Props and corpses stay at their place. A named scrap search does not roll unrelated loot.
- Outcome: Pass 53 (3×300 live DeepSeek, 28 Dec 2026, built SRD Human Fighter, `combatResolveMode: 'full'`) NO-GO. Typed attacks in a live Tabletop round fight ran a generic Attack roll and dealt 0 damage (Tabletop T23, T126). Road `Make camp` healed HP and still settled `journey:camp:blocked` (LitRPG T173, T238, T295; Story RPG T173; Tabletop T72). Blocked brief rests still logged `done: rest` (LitRPG T76, T215, T235). `Confront <foe>` settled as talk and could finish or mis-handle a turn-by-turn fight (Tabletop T31, T100, T130, T160, T284). `combatResolveMode` was not stamped onto fight resolution, so `'auto'` still ran rounds for a built sheet.

### Repair #53 — 2026-12-28 — `665c65f0`
- Broke / returned: Pass 53 NO-GO on `03ccf1de`. A typed attack on the foe already in a live round fight was read as speech about someone who was not here, so only the enemy swung. Road camp healed and then settled blocked because the hub-rest check refused the road before the journey camped. A rest during a fight was logged done. Confront of a living hostile stayed talk, and a foe name containing "Blade" also rolled a grab threat. Fight resolution ignored `settings.combatResolveMode`.
- Fixed / deleted: a generic live-foe referent aims the round weapon attack, and a live round attack skips the generic strike check. Journey camp is owned by travel, and a rest that restored HP settles as rested unless the camp was broken. A refused rest, including one typed during a fight, is `not done` with the reason. Confront of a living hostile is an attack; Confront of a person who is not hostile stays talk. Threat words ignore the named person's name. Each turn stamps `combatResolveMode`: `'full'` stays round by round, `'auto'` settles the fight at once.
- Outcome: Pass 54 (3×300 live DeepSeek, 28 Dec 2026, random rolled 4d6 drop lowest Tabletop stats, `combatResolveMode: 'full'`) passed every Repair #53 headline fix: typed round attacks, road camps, Confront round combat, and rolled stats end-to-end. Left two receipt bugs and two prose/prop slips: a LitRPG rest that restored nothing still logged `done: rest` (T235); a downed healing drink healed and still logged `not done: use_item` (Tabletop T201); foes dropped Jax before he acted and the page invented a missed swing (Tabletop T200); Stone Doors of the Side Chapel and chapel eaves leaked onto Orchard Terrace and later road legs (Story RPG T147, T156, T180, T293).

### Repair #54 — 2026-12-28 — `221fa0db`
- Broke / returned: Pass 54 on `d6dc9a25`. A LitRPG rest refused because it could restore nothing still logged `done: rest`. A healing drink while dying spent the draught and healed, then the typed receipt said nothing like that was carried. Round facts did not say the PC was dropped before acting. Chapel props and landmark names reached the writer after the player had left that place.
- Fixed / deleted: one rest-refusal check covers both a blocked place and a rest that restores nothing, and the typed receipt reads the turn-start state. A drink already spent this turn is `done: use_item` and is not spent again. Round facts say the PC did not get an attack and was dropped before acting. Scene props and landmark names stay on the settled place and clear on a road leg before the writer sees them.
- Outcome: Pass 55 (600 Story RPG + 230 Tabletop turns, DeepSeek v4.1 Flash 1214, `combatResolveMode: 'full'`) NO-GO. The rest and potion receipts held. The chapel filter did not: `The Stone Doors of the Side Chapel` still reached the writer on road legs (Story RPG T109, T117, T126, T133, T136, T240, T577, T598) and at Delve Mouth (T294, T544–T547). Also failed: a successful Tabletop parley left `roundCombat` set and locked the player in a fight with no foe (T28, then 202 turns of no hostile); Story RPG full combat still settled both fights in one turn (T135, T417); the package never reached the bag; Hand Axe repair often missed the writer; `Travel on` that arrived logged an unplaced move; the bag showed `Jerkin x3` and a separate `Jerkin`.

### Repair #55 — 2026-12-28 — `9a84f6ee`
- Broke / returned: Pass 55 NO-GO on `3d9719c5`. A successful flee or parley cleared the encounter and left the rounds in place, so a later attack stayed in combat with no foe. Repair #54's `propsHere` filter only checked `sceneFacts.props`, required an exact place-name match, and missed the articled landmark `The Stone Doors of the Side Chapel`; FactSheet features, the packet, and other writer sources still read the raw names. Story RPG and LitRPG ignored `combatResolveMode: 'full'` because round combat required an SRD sheet, so those fights still settled in one turn. A take-from quest step ticked without putting the load in the bag. Repair wording dropped the Hand Axe. `Travel on` on the arrival leg was re-read as an unplaced move. Duplicate gear rows did not stack when one row lacked a type.
- Fixed / deleted: every encounter clear, including flee, parley, win, loss, and surrender, clears `roundCombat`, and an attack with no hostile clears leftover rounds. A live-fight parley receipt names the encounter foe. Place-bound names are scoped once: articles do not make a new place, a name that contains another place stays with that place, and a road leg carries none of them. FactSheet features and the packet use that same scope. Story RPG and LitRPG full combat uses the same rounds, spends stamina each round, and fires the lifeline at 0 HP; a failed road Talk still leaves the meeting open. A successful take-from puts the named load in the bag. Repair keeps the held item and tells the writer it was repaired. `Travel on` stays a journey chip after arrival. Unequipped duplicates stack by name.
- Outcome: Pass 56 (600 Story RPG + 442 Tabletop turns, DeepSeek v4.1 Flash 1214, `combatResolveMode: 'full'`) NO-GO. The round clear, Story RPG full combat, travel receipt, and same-rarity Jerkin stack held. Failed: a failed Tabletop parley still ended the fight and paid XP (T41, T47) because the spine rolled parley again after the fight engine had already refused, and the writer packet treated a missing encounter as accepted terms. The #55 package fix covered `take the package from Col Elder`, but the live line `take Col Elder's package` still parsed as a search of Col Elder, rolled Perception, and the blocked take rolled the quest back. Chapel doors still reached the writer because the quest step and ALLOWED CAST named the landmark after the place filter. Hand Axe repair matched only the bare verb, so `repairing` missed. Duplicate Jerkins of different rarity still showed as two unnamed rows.

### Repair #56 — 2026-12-29 — `a8f67627`
- Broke / returned: Pass 56 NO-GO on `3cb38033`. A failed parley ended the fight and paid XP. Ordinary attacks made a bystander pull away. Tabletop XP reset to 0 at level 2. Story RPG XP stalled because the package take failed, a confront step named the chapel doors, and the doors leaked off-site. A carried Hand Axe was not the fight weapon. Repair wording with `repairing` missed. Split Jerkin rows did not name rarity. Places were listed as cast, and ordinary talk was at risk of being read as intimidation.
- Fixed / deleted: the fight engine owns a live `parley` line, and the spine does not roll it again. The writer packet says the foe stood down only when the settled result says so. A hard leave happens only when the line names the person, and an attack is not handling a bystander. Tabletop XP is the cumulative total and does not reset on level-up. `Col Elder's package` targets the package, and taking that load does not roll a search. A Story RPG confront step names a creature, never a place. Off-site quest steps drop landmark names, and ALLOWED CAST lists people. A carried Hand Axe fights as a Handaxe. `repairing` and `sharpening` repair the held item. Split gear rows name their rarity.
- Outcome: Pending the next soak.

### Repair #57 — 2026-12-31 — `48cf61f2`
- Broke / returned: The Pass 56 logs still failed the exact line `I take the package from Col Elder.` Repair #56 had tested only `take Col Elder's package`. The take targeted the holder, rolled a search, and could grant unrelated loot. `Talk to Hired Blade` was read as intimidation because the name contains Blade. In a live fight, `I try to persuade my opponent to stop fighting and settle this peacefully.` split into a second step, rolled an easy social check, and told the writer the Skeleton could not speak instead of recording the parley.
- Fixed / deleted: `take X from Y` targets the thing when Y is a known person, and that hand-over is not theft and not a ground search. Threat words are ignored inside a known name. A purpose clause after a persuade stays on that persuade. A live-fight persuade is rolled once by the fight parley, the sealed fact follows that parley, and a failed parley is recorded as not done.
- Outcome: Pending the next soak. The live run key was missing, so these fixes are not yet checked in play.
