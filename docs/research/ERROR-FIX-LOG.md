# SynapticGM Error Fix Log (agent reference)

**Purpose.** Stop re-patching the same symptom. Every recurring playtest failure maps to a **failure class** with one **lasting owner**. Update this file when a class gets a structural fix, not for every HUD stamp.

**Living code:** `src/game/errorRepairWarden.ts` (auto-repair on load/continue) · existing `runWarden` / `proseWarden` (post-GM prose) · `applySaveRepair` (schema) · Continuity Warden MVP is *classifier-only* — see `docs/research/continuity-warden-mvp-spec-2026-08-18.md`.

**Sources:** git history (Aug 2026), `.cursor/rules/playtest-notes.mdc` Done/Open, live event logs.

---

## Failure classes (recurrence → lasting owner)

| Class | How it keeps coming back | Lasting owner | Status |
|---|---|---|---|
| **B. Opening contract** | Alone vs crowd copy; Earth-origin always asked; templated covers; turn meter confusion | `openingStitch.applyOpeningContract` + card decks | **18a** — name-lock is HERE + spoken want (never telegram-as-book); Who/Want pads starve once logged; third same ask leaves stitch and last-resort will not reprint the identical already-told. 12g authored want/cost + 20f–20l still stand |
| **A. Turn / proxy** | Timeout → “still compiling”; empty GM; Free path dies on first post-open turn | `classifyTurnFailure` + `gmProxy` + `useGame` transport retry | **Shipped 20p + 26a** — auto-retry (2×) + longer first-post-open budget; `"no content"` → empty |
| **C. Quest / journal** | Wave/First Blood leak before open complete; wrong starter text for alone; unlock on journal open | `questPlay` + save repair + `questJournalEnrich` / STATUS dedupe + hub `linkedQuestIds` | **17e** — tabletop spines match opening family (CK/MR/BC/VB/SV/SC). **17d** — story-RPG spines match opening family; Thornferry leftover sides reveal from HERE/CAST banks (no PYOA hubs). **17c** — leftover Manus sides seed hidden on the same owner. **12b** — 16 Summoned Pact quests seed hidden; journal-visible after hub `linkedQuestIds` reveal. Alone adapt + 20l / 26a STATUS still stand |
| **D. Continuity / prose** | Nearby-building tautology; perspective slips; canned stubs; invented kit; talk to absent NPCs; prose≠buttons; empty-search→loot; combat invent weapon; atmosphere-as-room; auto-fight deny-kill; mode-craft ignore | `runWarden` + `proseWarden` + `searchContinuity` + `combatAuthority` + `questPlay` place harvest + `craftBookCompiler` + `closedScenePerson` + `sceneContextTail` + `oneCameraFight` + `slotGlue` + `padUniverse` + `entityRegistry` + `beatCommitGate` + `beatContract` sealed card + `neverCast` + `closedFactLedger` + `arcDirector` + `beatRegistry` + `graphChoices` + `xpPolicy` + `completedEventPacket` + `ledgerNounObey` | **13c** — always `callGm` after page 1 (13b held); invented First Last / CAST-as-permit rewritten on the accept path, not stitch-as-writer. Harvest occupancy ⊆ ledger allowlist. **13b** — hall stitch / Silent Look-Wait / drought banks are not the book. **13a** — sign/read/outline the offered page is `isOpeningCardActLine`; retired `Whatever you tried had already happened` cannot be the body. **12g** — Look/Wait banks stay last-resort; lastKill inspect/wait/talk/settle are corpse or leave; E-talk fail uses `spokenTalkFallback`. **08a** packet stitch is last-resort, not the novelist. **02ac** systems + 02aa locks kept |
| **E. Chrome / HUD** | Stamp vs bug chip; HP/MP squash on ~384px; theme frame over name; LitRPG panel mentioned but not shown; Ashrise display font eats story spaces | `HudLayout` + `litrpgSystemWindow` (diegetic SYSTEM plate) + play prose CSS | **13a** — play log/chips/input/feedback force Libre Baskerville / Georgia (`sgm-prose-face`); Playfair/Cinzel only on titles / HUD brand. **12g** catalog `fontStory` alone was not enough. **10h** — System plate uses UI mono. **10e** — LitRPG System window |
| **F. Hosted art** | Model ID churn; Free blamed for missing key; Milestone fail slab; CORS | `generate-image` + memorable policy | Better; still fragile when OpenRouter renames models |
| **G. Save schema drift** | New fields break old Continue | `repairSaveSchema` / revision bump | Good pattern — extend, don’t fork |
| **H. Deploy / ops** | Build syntax; edge not redeployed; HUD stamp vs CDN / stale tab; thumbs `getUser()` fails while play session lives | Checklist + `forceLatest` boot gate (31d) + `resolvePlayAuthUser` | **13a** — thumbs use `getSession()` play JWT; clear signed-out copy. **31d** — one-shot reload vs deployed `sgm-build` / `version.json`; SW + caches cleared, saves kept |

---

## Chronology (condensed — structural fixes only)

### Turn / proxy (Class A)

| When | Symptom | Patch that landed | Why it recurred |
|---|---|---|---|
| 16a / earlier | Cancel/timeout ate player line | Keep bubble + restore draft | Timeout still opaque |
| 16e / 17 | Hung turn / 30s abort | Cancel after 15s; persist last commit | Message still “compiling” |
| 17 playtest | Empty/abort burned capacity | Refund text turns | First post-open still dies |
| 19ak | `forceFreeModel` missing import | Import fix | Model swaps without compile gate |
| 20a | Free → DeepSeek | Catalog change | First real turn after open: compile timeout (20e log) |
| 20e open | “Where am I” / connection drop | Classify toast only | No auto-retry / 30s budget |
| **20p** | Connection drop / first-post-open timeout | Auto-retry ×2 + 75s/55s budgets + exhausted toast | — |
| **26c** | Mid-game Free still timing out at 30s | Default 55s / Free hosted 60s / busy retry copy | DeepSeek cold starts |
| **26i** | Free/DeepSeek cold-start latency | Free writer → `google/gemini-2.5-flash-lite` (John-approved) | Rare Google cold starts remain |
| **29g live** | First chip after name: “That turn did not land” ×2; dump empty | Opening `freeCallRef` ReferenceError + silent stitch; Continue wiped log. `callOpeningGm` + last-session buffer | |

### Opening (Class B)

| When | Symptom | Patch | Why it recurred |
|---|---|---|---|
| Many | Name/clothes mixups | Parsers + tests | Per-bible prompts still static |
| 15y–19w | Same registrar feel | Hook decks / bible openings | Covers still same three questions |
| 19s | Earth city after apartment named | Skip leftover chips | Still always asks Earth by default |
| 20b–20e | Alone + “someone in the scene” | Alone covers + quest adapt | Earth ask + template stack still open |
| 20e open | Copy-paste covers + turn feel | *Noted* | No OpeningContract |
| 20f | Instant stitch | Banks + cards | Continue still used bible `startingLocation` |
| 20k | War camp → cathedral after covers; bag glued to clothes | `resolveLockedOpeningPlace` + kit not concat onto appearance | Class B place lock |
| **30T** | Inspect surroundings → canned “They are still waiting for a name you will own.” | `applyOpeningAnswer` defers look-around to play; pad drops name/origin/kit chips | Cover parse treated inspect as a failed name |
| **09c** | Cover-continue novelist echo / `","` HERE / Inspect chip dump | Cover-continue is local `stitchOpeningContinue` (never `callOpeningGm`); `classifyOpeningContinue` + `isWriterMonologueLeak` reject packet lecture; Silent empty uses `mudDisplayBody`; fallback never prints `lastBeat` chips or `At alone in…` | 09b only locked page 1; covers + Silent empty still hit the 08a packet / 31i chip fallback |
| **10a** | Live Drive Gemini ~2/10: quest titles as CAST, play pads on name ask, shared continue ground, inspect-during-fight, HERE/ACT book | `canHarvestAsNamedPerson` rejects quest-slot last words; `resolveOfferedChoices` never compiles play pads while covers pending; `stitchOpeningContinue` grounds in this card's page 1; live encounter graph is combat-only; Silent `composeFreeMudTurn` displays `assemblePacketStitch` | Symptom scrubs / Gemini rewrite paste would miss the owners |
| **10f** | Treaty tent talk died as one-line Silent / stitch telegrams | `shouldStitchOpeningContinue` cover-only; `shouldUseSilentMudTurn` talk → `callGm`; treaty CAST + want line | 10d pad-lock kept questions on stitch; Silent CAST empty = “No one listed” |
| **10g** | First typed line Failed to fetch; catch `contentSanitized is not defined` | Hall Q&A back on local stitch; edge `searchContinuity` / `openingEstablishment` stubs; catch uses `sanitizedInput` | 10f sent talk to `gm-turn`; edge sceneFacts imported a missing export; Silent had hidden the 503 |
| **10h** | Watchtower: Inspect the panel → room look; explore-or → force door; name ask after Jax; “Jaxax” plate | `hallTalkAsksPanel` + Silent skip; explore compound-target; drop locked name-ask tail; System UI mono | 10g hall regex required “blue panel”; 21j skip missed `explore`; authored page1 always asks a name |
| **10i** | Cathedral: name+why → “They have the name Jax.” (felt like no reply); who-ask denied the locked name | Stitch answers why via `playerAskedWhyPulled`; name-plus-more always gets HERE+want; who-line honors locked name; auto-named pads stay cover-only; `hasRealGmStory` paints ≥8 so a 23-char telegram is not invisible | 10f only glued want onto `whats going on` / `why.*name`; Usual Self made cover-pad lock miss; 24-char paint gate hid the stitch |
| **10j** | West wall: who/want/where reprint the card; Who are you → panel; start still barks for a name | Occupancy beats `no priests`; CAST speaks the want; second ask is already-told; Continue restamps occupied openings | Hall talk stayed a slot dump; `aloneArrival` early-return skipped page CAST |
| **11b** | Who/why stubs; Pactborn on Greyhollow; Wren as panel; “pull me here” invent-gate | Spoken CAST quote; mode-safe identity; Wren/Vessa/innkeep before priest; `pull out` only; hall talk skips hard gate | Cover stayed on stitch (10g) but banks still refused to speak |
| **11c** | Why-help reprinted the Who already-told line | `openingAlreadyToldLine(who\|want)`; empty want fallback is not spoken; refuse phrases stay hall talk | Who and want shared one identity already-told |
| **11d** | Refuse reprinted the want already-told line | `hallTalkAsksRefuse` + `openingAlreadyToldLine(refuse)` / `shortCardCost`; empty refuse fallback is a different sentence | 11c glued refuse onto the want slot |
| **11e** | Greyhollow T10 Ask-what-they-want left stitch; writer invented kit + reused Who quote | `headlessFateTurn` uses `shouldStitchOpeningContinue` after covers (same as live `useGame`); first ask speaks, repeat is already-told | Live Drive T9+ Fate-picks chips; Fate never called the live hall-talk gate |
| **11f** | Salt/PYOA T2 name never locked after covers; actually-want → Silent; kit inspect harvested Carrying | `applyLedgerDeficit` writes unlocked name/species ignoring empty `pending`; hall topics by inclusion; kit inspect is a carry receipt; leftover ask same turn | `coversPending` was treated as the write gate; want regex was exact-phrase; `I am [token]` harvested gerunds |
| **12c** | Phase 4 “200 hooks” was a target, not a rewrite. Honest **24** unique SP cards + New Game preview of the same seed/card stitch will use | `summonedPactPhase4Hooks` on `openingHooks`; `previewOpeningHook` / `firstOpeningLine` on premade picker (`opening-hook-preview`); **Another opening** rerolls seed. No `callOpeningGm`. Other bibles keep existing catalogs | Writing 200 clones would be fat, not variety |
| **18a** | Flash tester thumbed UP name telegrams + Fen/Reed already-told loops; Who/Want chips stayed after answered | Name-lock stitch is HERE + spoken want; pad starve on logged who/want/refuse; last-resort refuses telegram / identical already-told; `hasRealGmStory` rejects telegram and STATUS-only. Owners: `openingEstablishment` + `openingStitch` + `choiceCompiler` + `turnAsk` + `completedEventPacket` | 17f left dead chips; 17i last-resort still a ledger telegram when Token Prose empty |
| **17i** | Hosted SP T10 after 17h: writer empty → same `The name Jax already stood. The room waited` for T2–T8 | `lastResortStoryBody` after a lock prefers `assemblePacketStitch` for this line and refuses the last GM / ledger-wait telegram / page-1 name-ask. Owners: `completedEventPacket` + `useGame` / `fateAutoplay` | 17h ledger advance was one sentence for every empty writer beat |
| **17f** | 4×T10: locked-name page-1 reprint; same who/want stub forever; combat chips on a name-cover; Inspect the panel on tabletop / Story RPG | Site-wide: drop name-ask once `lockedOpeningPcName`; already-told then leave stitch at 3+; starve Attack/Flee/Parley on cover; panel chips LitRPG only. Owners: `openingEstablishment` + `openingStitch` + `choiceCompiler` / `graphChoices` + `applyErrorRepairs` | Per-bible deny-lists / 13b never-stitch after page 1 left hall talk on `callGm` last-resort reprint |
| **12g** | Silent Look/Wait one-liners; empty Greyhollow/Salt/Thornferry want; lastKill stitch still “X answered”; E-fail Silence-held | Authored inspect/wait/corpse banks; card want/cost; `spokenTalkFallback`; already-told variants. Owners: `completedEventPacket` + `openingEstablishment` + `openingHookDecks` + `talkEnvelope` + `useGame` / `fateAutoplay` | Stitch as novelist (08a) is still the dead end |

### Quest / journal (Class C)

| When | Symptom | Patch |
|---|---|---|
| 15f–16a era | First Blood / Wave leak | Lock until opening complete; retire leaked saves |
| 20e | Alone still “hear Pellane” | `adaptStarterQuestsForArrival` |
| 20e open | Continue of pre-20e alone save | Soft repair via Error Repair Warden rev bump |
| **26o/30f** | Explore-cell + bearings paid +12 quest-tick and +20 daily | `isLookAroundAction` + bearings-style skip in `sandboxXp` / `dailyMilestoneLedger` |
| **12b** | Phase 3 journal empty until travel | 16 SP quests seed hidden; `revealQuestsFromHubLinks` on new hub `linkedQuestIds` |

### Continuity (Class D)

| When | Owner growth |
|---|---|
| Pack 11 / 17 / 19 | IntentContract, claim scrub, prose warden, folk voice, fluid chat rails |
| **26a** | NPC body-part perspective scope; PC-name/chore choice filter; Free English + sleeper rail |
| **26p** | `sceneFacts.searchedEmpty` / emptyContainers + SNAPSHOT/binding; invent-loot scrub on re-search; auto-fight + prose `scrubInventedWeapons` (PC-attributed; sealed kit stays unarmed) |
| **30X** | `crowdAuthority` locks headcount (present people + companions + encounter). Warden rewrites any size-class mismatch (pair ↔ group ↔ few ↔ large), not only hundreds. Harvest writes occupancy; enter/leave required to change. |
| **30Y** | `chromeAuthority` — UI chrome / cover slots (blue panel, Place, Registration, Eye Level) are not people. Strip from `present[]` / pins / harvest; warden rewrites chrome+slot+body-pronoun clauses; talk-to-Place pads drop. |
| **30Z** | Leading-sentence collage: first N sentences / ~40–80 words vs last K GM beats. Strip recycled prefix when tail is a new beat; retry once if no tail. 30R whole-beat ≥0.85 still stands. |
| **31a** | `hookLock` — first committed why-you’re-here (accident / intended / bargain / pawn) persists. SNAPSHOT BINDING + warden + sealedManifest block silent reversals (accident ↛ pawn) unless player/ledger revises. |
| **31b** | `rewriteChromeSpeakerTags` — chrome may hum; never `states`/`says`/`their voice`/`has need`. Reattribute to named person or “the handler” role; `handlers` is not a name slot. |
| **08a** | Retrospective Narrator prototype. `completedEventPacket` builds immutable facts after ArcDirector / encounter FSM; writer leaf is past-tense packet + allowlist (no SNAPSHOT/CRAFT lecture). `proseViolatesEventPacket` + packet stitch. lastKill attached on HP-zero in `commitClear`. Owners: `completedEventPacket` + `beatCommitGate` + `arcDirector` / `encounterTerminalFsm`. No new Continuity-Warden LLM. |
| **02ac** | Systems-first pivot (all 4 phases). `shouldSpawnCombat` / `selectCombatBeat` / `beatRegistry` / `graphChoices` / `xpPolicy`. Combat drought every 8–15 turns; pads from legal edges when beat sealed; L1→L2 = 150. Slim BEAT atmosphere line only — no SNAPSHOT/CRAFT dump. Free writer back to DeepSeek. Owners: `arcDirector` + `beatRegistry` + `graphChoices` + `xpPolicy` + `choiceCompiler` + `characterXp`. 02aa locks kept. |
| **02aa** | Five structural locks after 02z Gemini 2/10. `neverCast` + `isHubContactProperName` article/place-morphology reject so ledger titles never CAST. `closedFactLedger` harvests givenAway / resolvedCrises; `isFactClosedViolation` blocks item-back and crisis rewind. Talk Q&A shape (last 3 GM) starves all talk/ask pads. Ambient stub fingerprint rejects the third copper-stone+shift-expect in last 10. `rewriteNpcSubjectPcBody` scopes NPC-subject clauses. Owners: `neverCast` + `closedFactLedger` + `entityRegistry` + `slotGlue` + `beatCommitGate` + `padUniverse` + `semanticLoopDetector` + `perspectiveWarden`. No SNAPSHOT/CRAFT. |
| **02z** | Path A inversion. `buildSealedBeatCard` / `formatWriterFacingPacket` replace writer-facing SNAPSHOT + kit dump. Live `buildMasterPrompt` no longer dumps GROUND TRUTH inventory/HP or duplicate RAILS/CLAIM-GROUNDING/fluid AUTHORITY (kid-mode + mode-voice stay). `classifyBeatCommit` fails invented CAST / wrong HERE / excluded-pad-only progress; one retry then `codedSceneMove` (CAST-only names). Pad oracle: named talk needs CAST; use-charter needs live charter; ask 3×-in-5 starve. `leftBehind` + harvest skip after leave. Owners: `beatContract` + `situationPacket` + `systemPrompt` + `masterPrompt` + `beatCommitGate` + `padUniverse` + `presentAuthority` + `sceneContextTail`. Gender lock skipped (no existing CAST gender field). Travel critic miss is Gemini harness, not a new LLM. |
| **02y** | UI/pronoun/planner chips never CAST (`isPlannerUiPersonToken`). Place-title object glue from ledger titles. Charter fact-close on prose burn (keep ≥3 uses). Imperative-craft widen. Opening pin/role as HERE after leave. Near-exact talk ultimatum recycle (3× in 5). Owners: `chromeAuthority` + `entityRegistry` + `slotGlue` + `pyoaBranchLedger` + `sceneContextTail` + `semanticLoopDetector` + `beatCommitGate`. |
| **02x** | Lock B `canHarvestAsNamedPerson` named-only (no novel Title-Case / role compounds / title invent). Lock C charterUses≥3 destroy + chest hold; lastKill talk + kill-connect recycle; exact prior GM body; opening pin trim + `isOpeningOccupancyReset`. Lock D planner-voice + HP/RECORD/bracket/SNAPSHOT chrome. Owners: `entityRegistry` + `closedScenePerson` + `beatCommitGate` + `combatAuthority` + `sceneContextTail` + `pyoaBranchLedger`. |
| **12a** | Aldous-class re-intro loop. Extend existing `NpcMemory` (`introSpoken` / `knownPlayerName` / `meetCount` / `completedTopics`). Harvest first-meet vs repeat; pad-starve identity chips after covers; warden sentence-strip of a second self-intro (keep original if strip empties). No parallel `GameState.npcMemory`, no commit reject, no packet pile. Owners: `npcMemory` + `narrativeHarvest` + `choiceCompiler` + `proseWarden` + `openingEstablishment.applyLedgerDeficit`. |
| **12b** | Manus Phase 2–3 without a second combat FSM or packet pile. Authored encounter catalog (`encounterBible` + `src/data/encounters/`) is the only director foe source; `shouldSpawnCombat` + `encounterTerminalFsm` stay. lastKill catalog foe is not living Talk. Summoned Pact +7 hubs / +30 named NPCs / +16 quests on existing bible + hub graph + `seedLocalStarterQuest` / `revealQuestsFromHubLinks`. Roster seed is dormant `npcMemories[]` (no introSpoken). Owners: `encounterBible` + `arcDirector` + `graphChoices` + `outdoorHubs` + `entityRegistry` + `npcMemory.seedBibleNpcRoster` + `questPlay`. |
| **12c** | Phase 4 opener variety without a 200-clone rewrite or GM preview. 24 unique SP cards on the existing seed pick; New Game paints Place/Why/Cast/first line from `previewOpeningHook` (same card as stitch). Owners: `summonedPactPhase4Hooks` + `openingEstablishment.previewOpeningHook` + `NewGameModal`. |
| **12g** | Look/Wait banks quote HERE/focus/CAST (not “looked through” / “room waited”). lastKill inspect/wait/talk/settle are corpse or leave. E-talk empty/fail uses `spokenTalkFallback` (card pool). Owners: `completedEventPacket` + `talkEnvelope` + `combatAuthority` + `useGame` / `fateAutoplay`. |
| **13a** | Crown archive T7 sign/read/outline fell to settle drought. Card-act verbs + folio/page/ribbon nouns; `openingCardActLine` spoken paragraph; retire `st2`. CAST `Archivist Lene Quill`. Owners: `openingEstablishment` + `openingStitch` + `completedEventPacket` + `freeMudPresentation`. |
| **13b** | Premade 1–2 liners were the book (Silent Engine + hall stitch + packet stitch on commit/empty). After `sceneWritten`, `shouldStitchOpeningContinue` false; `shouldUseSilentMudTurn` false; `lastResortStoryBody` is last good GM / page-1 card + STATUS. Owners: `openingEstablishment` + `freeMudPresentation` + `useGame` + `fateAutoplay` + `beatCommitGate` + `completedEventPacket`. |
| **13c** | Hall talk hitting DeepSeek invented High Chanter Orel Vane; Lene treated as a permit. 13b always-`callGm` kept. `YOU MAY ONLY MENTION` from ledger; accept path `obeyLedgerNouns` rewrites novel people / CAST-as-permit (keep AI sentences). Harvest will not persist off-card First Last. Owners: `ledgerNounObey` + `completedEventPacket.compileNounAllowlist` + `narrativeHarvest` + `proseWarden` + `useGame` / `fateAutoplay`. 14a fallback when JSON is unusable. |
| **14a** | Token Prose. Writer JSON `{ refs, lines }` with `@tN`; code paints ledger display. Bind / mid-sentence capital / fixed unbound-animate fail the **line**. Unparseable → 13c. Empty/timeout → last good / page-1, never Dust-hung. Harvest from `refs` ids when JSON succeeded. Owners: `tokenProse` + `compileRefEnum` + `beatCommitGate` + `narrativeHarvest` + `useGame` / `fateAutoplay` + `openRouterChat` / `gm-turn`. |
| **1214** | DeepSeek 1214 live faults: turn-back swapped the unreached destination into `journey.from`; weather/mud/no-walls/gate access never entered the sealed packet; typed threats with “the watch” parsed as observe so the addressee never bound; tabletop search rolled Investigation twice; speech shape asked the writer to put attribution inside quotes. Follow-up: hall talk omitted present speakers from the REF ENUM, the shape bound the first person token, place/item tokens could lead an action, generic Talk landed stock motive lines, and travel openers said “where Jax was”. Later Talk follow-up: a missing addressed reply was repaired against a canned “I will answer” stub, bystander speech was dropped without a retry, and the opening talk pad followed harvest order. Soak follow-up: generic Search completed quest stages even on a failed check; Read chips and failed Insight; non-travel location snaps; hostile-ground fight pacing; packet resource/weather locks; player-act binding; cafe place twins; one-sentence pages. 100-turn follow-up: offer/deal lines were bag claims; repair-hold Look around had no action id; deed stages ticked on ask/look; failed social checks; placeholder witness names; debug STATUS leaks; apprenticeship parsed as take; lifeline defeat missing from the packet; fights spent no SP; quiet-road loiter never finished the leg; consumed item and cleared weather were not locked. Pass 2: drink-for-their-trouble bag claims; Confirm push on action id; proof/survive/study stages; completed quest re-issue; witness placeholder in route seeds; non-rain weather narrated as rain; doubled item and place strings. Pass 3: Walk on after arrival was re-read as an unplaced move; mid-leg Travel toward restarted the trip; rain survived the ledger accept path and the draft gate; answer repair spliced a quote beside silence; a blade in a repair offer classified as intimidation; auto-success d20 20 was reused as the social die. Pass 4: `rollDay` now locks `sceneFacts.weather` from the travel roll, including clear; unknown weather no longer harvests writer rain; `Antechamber` counts as indoor; a failed weather rewrite strips rain sentences; `finalSceneOptionChips` drops mid-road `Travel toward`; silence beside an existing quote is stripped instead of splicing a second quote; a failed answer repair still rewrites; silence-beside-quote is checked on non-talk turns; a fact-gate stub is rewritten; an NPC name repeated as subject and object fails the actor gate. Pass 5: a place name cannot fill a person or recipient slot; a Defeat stage ticks only after that foe's live-combat victory; SAID lines no longer print `Name [quoteId]`, and the line gate plus sealed page reject or strip `Name [Alias]`; `mouth stayed closed` and `lips stayed pressed` count as silence beside a quote; a landed talk quote drops the indirect sentence that repeats it. Pass 6: townsfolk chip ids match `town-…` memories without a doubled `npc:` prefix; prose never promotes a locked sky into rain or storm, and `high table` rooms count as indoor; silence beside a quote is stripped on every turn type; a quoted stub counts as one sentence, and a dangling determiner apostrophe fails the draft; the escape turn hides the remembered fight, and a later parked chip is `Confront` rather than `Press the attack`; stray all-caps gibberish fails the draft. Pass 11: a defeated foe stays off seats, chips, and the writer cast, and cannot hit again after the kill; craft, drink, and stat-spend prose must match the engine delta; invented full names, reversed arrivals, and a quiet road while a foe is present fail the draft; Talk and successful Read need a concrete answer, an NPC cannot speak the player's line, and a place-name echo is stripped. Pass 12: a rejected draft is repaired at final seal and salvage, so invented names, item body-part owners, unrecorded craft or stat spends, flee-subject swaps, choice labels in quotes, empty Talk or Read, reversed travel, and a hit after the foe is down cannot ship raw. Pass 13: Talk and Read fallbacks never speak internal memory notes; the name scrubber leaves items and places intact and still catches an ungrounded full name such as Elric Frost; travel keeps a distinct origin; an NPC cannot echo the player's question or address themselves; unspent points, a held draught, an unmade craft, a failed vouch, and `a new player` stay off the sealed page. Pass 14: a usable HTTP 200 draft is kept instead of the storyteller retry page; Talk completeness never runs on climb, charge, hunt, rest, or stat-spend, and canned Talk fallbacks are gone; Read tells strip Flavour seed / Datasworn / Bible roster tags; travel chips still resolve after the pad clears and arrival prose is fresh; set-out cannot name the destination as the origin; inventory stacks keep their count; an explicit Constitution spend still lands; and a vouch target that is the addressed NPC cannot vouch for the player to themselves. Pass 16: a beaten road-thug leader leaves the living cast, and an unintroduced generated name is not handed to the writer on the victory turn; a panel line that also spends a point settles the spend before a read-only System readout, and remaining unspent points stay exact; a usable HTTP 200 draft is sealed instead of Try again; the player name cannot seat as an NPC; unknown-name repair never prefixes `The stranger,` onto a known person or noun phrase; an NPC quote cannot echo the player's typed line; Read tells never speak a raw manner fragment or a dangling `said,`; travel cannot leave the arrival place behind; unmade forge praise stays off the page; and the packet locks time of day. Pass 19: a spend attempt with no points left stays a spend and refuses; System reads compare the previous explicit read; one idempotent finalizeWriterPage replaces the stacked seal chain; canned stay lines, Read-tell injection, and name rewrites into role labels are gone; craft praise follows the craft record. Pass 20: a settled stat spend or zero-point refusal is the primary writer event; an explicit System read supplies the full sheet; Story RPG forge and repair record a craft and advance smithing; help is recorded only for a completed favour; Read pages are not stamped with a canned observation; a known NPC keeps their name. Pass 21: System reads, spends, refusals, and crafts are typed primary events chosen once before the packet; System reads ask for current sheet values; Story RPG craft uses a resolved product and the current-place forge; the first-fight gate owns its exclusive chips; ledger refs paint once as `@tN`. Pass 22: the settled turn record owns the packet, manifest, fact sheet, talk envelope, and page; XP and level-ups settle before the writer; System-read and progression facts are code-owned slots; a recognised craft with no local forge settles as a typed missing-forge failure. Pass 17: one typed stat-spend line settles once, the receipt remaining count matches the sheet, and a Constitution spend still owns the committed scores; a usable HTTP 200 draft stays a page when seal or the fact gate would empty it; unknown-name repair never leaves `The stranger` in front of a known surname; raw `hit them N times` combat-log lines, `said.,` joins, and a doubled `the` before a place phrase leave the sealed page; an NPC cannot speak the player's offer or call the player by the NPC's own name; unmade metalwork praise stays off the page; Read tells never speak a trait look, and the stock pause fallback is not reused while another tell is free; a held healing draught cannot be narrated as missing; and duplicate unequipped items stack as one counted row. Pass 18: a LitRPG level-up receipt names the real waiting point count; a Strength spend receipts the points that remain; the live panel-and-Constitution line routes as a spend, lands CON, and cannot claim an allocation that did not happen; a System readout names the current level and a recent HP drop; a Read tell fallback is injected once and uses creature cues for beasts; raw tells, quoted stage directions, and unquoted Read speech leave the page; `The stranger` prefixes, broken joins, placeholder speakers, bare unintroduced first names, and inventory `xN` suffixes leave prose; unmade craft praise and fabricated feats stay off the page; a successful persuasion yields a concession; and talk, forge, call-out, loot, take stock, and skill-check turns keep a grounded outcome. Pass 15: final seal repairs only the offending sentence and never paints `stayed at` / `question landed` boilerplate; barter stays a commercial act; a Constitution spend lands from typed points, `+1 CON`, and `stat:CON`; `@?` is stripped; unknown names become a grounded role on the sealed page, including salvage; a failed persuasion cannot agree; and an NPC cannot repeat the player's question. Pass 10: an NPC name used as both subject and target (`looked at`, `spoke to`) fails the actor gate; a lowercase clause after a full stop is dropped, and a missing space after a stop is restored; a flee turn cannot narrate a weapon swing, and an NPC cannot praise a forged piece Jax does not hold. Pass 9: an exact `Name [Name]` bracket echo and a doubled place article are stripped from the sealed page; ungrounded forged work (`the knife`, `the work`, `the steel`) and an empty-room crowd fail the draft, and the packet states the empty place; an addressed encounter target must own the Talk quote, and a sentence ending on a dangling adverb fails the draft. Pass 8: a usable HTTP 200 draft is salvaged and Pass 7 leaks are repaired instead of the storyteller retry page; a function word such as `Neither` cannot seat or mint a Read / Talk / Ask chip; a repeated clause anywhere on the page is dropped, and a lowercase `and`/`but`/`or` fragment is cleaned; a typed forge or offer of an unheld knife, hammer, or anvil is grounded in inventory and the room. Pass 7: stray `@word` tokens and a doubled surname fail the draft and are stripped from the sealed page; a stall good such as `Purses` cannot be harvested or stand as a person; an adjacent repeated sentence or closing clause fails the draft and the later copy is dropped; `the player` and `the game window` fail the draft, and the writer prompt forbids them; a Talk turn needs the addressed NPC's own quote, and `the answer did not come` counts as silence beside that quote. Owners: `travelJourney.rollDay` + `sceneFacts` + `placeAuthority` + `finalOptions` + `writerTurn` + `tokenProse` + `completedEventPacket` + `padUniverse` + `placeThreats` + `engineFight` + `resolveTurn` + `questTargets` + `sceneBlock` + `narrativeHarvest` + `entityRegistry` + `chromeAuthority` + `scenePresence` + `writerIntroductions` + `presentAuthority` + `npcRecords` + `npcRelationships` + `sceneAffordances`. `prose:check` flags nested speech tags, place+NPC splice, present-tense drift, location-as-actor, and item-as-anatomy; it never rewrites live prose. |

### Chrome (Class E)

| When | Symptom | Patch |
|---|---|---|
| Many stamps | “Which build am I on?” | HUD + meta stamp |
| 19d / 20e | Frame over name; stamp on bug | CSS hide / icon-only |
| 20e open | HP/MP overlap @ 384px | *Still open* — needs layout owner |
| **26f** | Debug open → “realm fractured” after deploy | Stale Vite `lazy()` chunk (`DebugModal-*.js` 404). `safeLazy` one-shot reload + modal `LazyChunkBoundary` |
| **26l** | Hide text shows title art; Hide toggles undo after remount | `invisible` punched static bg through story panel; 25f clear-ref reset on remount. Opaque flex spacer + sessionStorage cleared-for saveId |
| **29e live** | Hide text = black void; Hide options no-op at opening; saveId flip re-clears | `userSetHideRef`; never key `'opening'` then flip to saveId |
| **29f live** | Hide text hid story; Hide options hid TURN_ASK | Hide text = bottom action box; Hide options = choice chips only |
| **30U live** | Home cannot scroll; Active Save clipped; title floats on art | `html/#root` `overflow:hidden` + `MainMenu` `min-h-screen overflow-hidden`. `.sgm-home` `min-h-0 overflow-y-auto`; opaque `.sgm-home-title-panel` |
| **30V live** | Site-wide no-scroll; HUD “Dark Elf Umb…” dead truncate | Same `#root overflow:hidden`; modal `flex-1` without `min-h-0`. `.sgm-scroll-page` + `.sgm-modal-body`; HUD two-row + tap popover for equipped set |
| **10i** | Send landed, bubble never painted | `hasRealGmStory` ≥24 hid “They have the name Jax.” (23). Paint floor is ≥8; empty / What-do-you-do stay hidden |
| **12g** | Ashrise story smashed book text (Playfair as `--sgm-font-story`) | Ashrise `fontStory` = Libre Baskerville / Georgia; Playfair on `--sgm-font-display` titles / HUD brand only. System plate stays mono |
| **13a** | 12g catalog face still smashed live play (spaces gone on log + chips) | `.sgm-prose-face` + Ashrise play panel `!important` Libre Baskerville; `readablePlayStoryStack` strips Playfair/Cinzel from `--sgm-font-story` |

### Quest / STATUS (Class C)

| When | Symptom | Patch |
|---|---|---|
| 20r / 19c / 26a | No-op Location/Quest Focus / Perception SUCCESS | `suppressNoOpStatusEcho` + filter |
| **26f** | Empty STATUS “No XP or loot changes this turn” | `isEmptyStatusNoiseLine` — omit STATUS chrome when filter empties |

### Art (Class F)

| When | Theme |
|---|---|
| 16g–20c | Cap policy, hosted proxy, fail-visible story, Pro on Mid/High, Free gray |

### Save repair (Class G)

| When | What |
|---|---|
| 19ae | `repairSaveSchema` + revision + toast |
| 20e+ | Error Repair Warden extends revision for alone quest / arrival stamp |

---

## Error Repair Warden — contract

**Not** the Continuity Warden (no LLM classify). This is **deterministic auto-repair + turn recovery**.

1. **On load / import / Continue** — `applyErrorRepairs(state)` after schema repair:
   - Stamp `aloneArrival` from hook if missing
   - Rewrite alone-mismatched starter quest copy
   - Normalize opening gate (`pending` empty ⇒ complete)
2. **On turn fail** — single path:
   - Classify: `timeout` | `network` | `empty` | `rate_limit` | `auth` | `client_bug`
   - Always: refund capacity, restore draft, clear in-flight
   - Up to 2×: auto-retry on `timeout`/`network`/`empty` (backoff; longer proxy budget for first post-open / honeymoon)
   - Toast: human class on fail; “retrying…” during transport retry; exhausted copy if retries die
3. **On New Game** — OpeningContract decides covers (no ad-hoc string patches in `useGame`)
4. **Logging** — `debugLogger` + event-log codes `ERR_*` so playtest exports map to class

When a playtest ticket looks like a prior Done item, **extend the class owner** instead of a new one-off stamp.

---

## Open tickets (as of 2026-08-20e playtest) → class

| Open note | Class |
|---|---|
| HUD still squashed | E |
| Skip Earth-origin at start | B (deferred by 20f; confirm in play) |
| Covers copy-pasted + burn turns | B (mostly shipped 20f+) |
| No response after opening / connection drop | A — **shipped 20p** |

---

## How agents should use this

1. Read Open playtest notes.
2. Map each to a **class** above.
3. Prefer fixing the **lasting owner** (warden / contract / layout).
4. Append a row here only when the class gains structural capability or a new class appears.
