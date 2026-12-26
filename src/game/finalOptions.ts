/**
 * One owner of the scene option count (DUPLICATION.md D5 / HISTORY.md H1).
 * LitRPG and story RPG: exactly 4. Tabletop: exactly 3.
 * Setup chips (class / stats / reward box / origin / tabletop creation) never enter this list.
 * Brief 66 — the owner works on typed chips; display never rebinds by label.
 */
import type { AttributeKey, EngineMode, GameState } from './types';
import {
  allocateAffordanceSlots,
  collectSceneAffordances,
  isFreeInputChip,
  isWayOut,
  wayOutMovesPlayer,
} from './sceneAffordances';
import {
  actionFamily,
  chipProgressScore,
  gatherChip,
  huntChip,
  isPresentPersonTalk,
  seekFightChip,
  seekFightIsWayOn,
  stepChip,
} from './choiceRanking';
import { placeIdForStep } from './questRoutes';
import { rewardBoxPad } from './rules/achievements';
import { STAT_SYSTEM_CHOICE_CHIP, statChip, statPointPad } from './rules/abilityPoints';
import { classOfferChips, classOfferPad, classSetupCatalog } from './rules/characterClass';
import { modeProfile } from './rules/modeProfile';
import { originPadChips, originSetupCatalog } from './rules/rpgOrigin';
import { creationSetupCatalog } from './tabletop/creationFlow';
import {
  closedUniverseFallbackChips,
  excludedPadFamilies,
  isLeaveFamilyPad,
  isTravelPad,
  travelPadBlocked,
} from './padUniverse';
import { isJourneyUnderway, journeyPadChips } from './travelJourney';
import { failedOpeningPads, isStorytellerRetryPage } from './openingWriterNotes';
import { openingOfferChips, openingCastNames, openingCastStanding, openingCastStillHere } from './openingEstablishment';
import { mentionsName } from './scenePresence';
import { openingRiteOpeningChips } from './openingRiteFacts';
import { spinePadChips } from './pyoaSpine';
import { tagTriggerChips } from './tagTrigger';
import { rememberedThreatChips } from './placeThreats';
import { questOfferChips } from './questOffers';
import { dyingPadChips } from './tabletop/combatChips';
import { isDying } from './tabletop/roundFight';
import { eligiblePyoaPadsAfterLock, pyoaLockPadChips } from './pyoaBranchLedger';
import { merchantHere } from './merchant';
import { shopChips } from './shopChips';
import { dispositionBlocksPad, isRepeatPurchasePad } from './npcMemory';

/** Typed scene chip the pad owner commits and display shows (brief 66). */
export type ScenePadChip = {
  label: string;
  actionId: string;
  kind: string;
  slotCategory?: 'move' | 'talk' | 'act' | 'scene';
  entityId?: string;
};

/** True when label is a place-bound open-step chip for a place the player has left (brief 48). */
function isOffSitePlaceBoundChip(state: GameState, label: string): boolean {
  const want = (label ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!want) return false;
  const here = (state.currentLocation ?? '').trim().toLowerCase();
  const quests = state.quests ?? [];
  for (let q = 0; q < quests.length; q++) {
    const objs = quests[q]!.objectives ?? [];
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i]!;
      if (o.completed || o.optional) continue;
      const place = placeIdForStep(o);
      if (!place) continue;
      const chip = stepChip(o);
      if (!chip || chip.toLowerCase() !== want) continue;
      const p = place.trim().toLowerCase();
      if (here && (here === p || here.includes(p) || p.includes(here))) return false;
      return true;
    }
  }
  return false;
}

/** True when label is a quest-pinned Travel toward <step place> chip (T10AA). */
function isQuestPinTravelChip(state: GameState, label: string): boolean {
  const want = (label ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!want.startsWith('travel toward ')) return false;
  const dest = want.slice('travel toward '.length).trim();
  if (!dest) return false;
  for (const q of state.quests ?? []) {
    if (q.status === 'completed' || q.status === 'failed') continue;
    for (const o of q.objectives ?? []) {
      if (o.completed || o.optional) continue;
      const p = (placeIdForStep(o) ?? '').trim().toLowerCase();
      if (p && p === dest) return true;
    }
  }
  return false;
}

const LITRPG_STAT_KEYS: AttributeKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

/**
 * Typed exceptions (death saves, first-fight triad, a road with a waiting threat).
 * None enabled: every normal scene turn uses {@link sceneOptionCount}.
 * Candidates for a later John decision: death-save pad, first-fight choice set, exclusive road threat.
 */
export type FinalOptionsException = 'none';

export function sceneOptionCount(mode: EngineMode | undefined): number {
  return modeProfile(mode).sceneOptionCount;
}

/** Refill may not re-birth Travel/Leave after starve (02i/02w) — same gate as isFourSlotLegal's excluded families. */
function refillLegal(state: GameState, label: string): boolean {
  const excluded = excludedPadFamilies(state);
  if (excluded.has('travel') && isTravelPad(label)) return false;
  if (excluded.has('leave') && isLeaveFamilyPad(label)) return false;
  return true;
}

/** Labels that belong on the setup / System row, not the scene pad. */
export function setupOptionLabels(state: GameState): Set<string> {
  const out = new Set<string>();
  const add = (labels: string[] | null | undefined) => {
    for (const raw of labels ?? []) {
      const label = (raw ?? '').replace(/\s+/g, ' ').trim();
      if (label) out.add(label.toLowerCase());
    }
  };
  // Union every setup family. Catalogs stay after settle so a just-picked setup chip
  // is still setup (walk stale-pad / option-count); open pads alone go empty on settle.
  add(classOfferPad(state));
  add(statPointPad(state));
  add(rewardBoxPad(state));
  if (state.engineMode === 'litrpg') {
    add(LITRPG_STAT_KEYS.map(statChip));
    add([STAT_SYSTEM_CHOICE_CHIP]);
    add(classSetupCatalog());
  }
  if (state.engineMode === 'rpg') {
    add(originSetupCatalog());
  }
  if (state.engineMode === 'dnd') {
    add(creationSetupCatalog(state));
  }
  return out;
}

export function isSetupOption(state: GameState, label: string): boolean {
  const low = (label ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  return !!low && setupOptionLabels(state).has(low);
}

/** Writer wording that names the same wait / look / search action keeps its label on the engine id. */
function sourceForWriterLabel(
  state: GameState,
  byLabel: Map<string, ScenePadChip>,
  label: string,
): ScenePadChip | undefined {
  const fam = actionFamily(label);
  if (fam === 'wait') {
    for (const chip of byLabel.values()) {
      if (chip.actionId === 'INTENT_WAIT' || chip.actionId.startsWith('INTENT_WAIT')) return chip;
    }
  }
  if (fam === 'look') {
    for (const chip of byLabel.values()) {
      if (chip.actionId === 'INTENT_LOOK_AROUND') return chip;
    }
  }
  if (fam === 'search') {
    for (const chip of byLabel.values()) {
      if (chip.actionId.endsWith(':search')) return chip;
    }
  }
  const refused = Object.values(state.arcDirector?.topicCommits ?? {}).some((stage) => stage === 'refusalFinal');
  if (refused && fam === 'talk') {
    for (const chip of byLabel.values()) {
      if (chip.actionId.endsWith(':press')) return chip;
    }
  }
  return undefined;
}

/** After a final refusal, the first-speech Talk lecture drops; later leverage / leave chips stay. */
function firstSpeechDroppedAfterRefusal(state: GameState, chip: ScenePadChip): boolean {
  const commits = state.arcDirector?.topicCommits ?? {};
  const talk = chip.slotCategory === 'talk' || chip.actionId.endsWith(':talk');
  if (!talk) return false;
  const low = chip.label.toLowerCase();
  for (const [key, stage] of Object.entries(commits)) {
    if (stage !== 'refusalFinal') continue;
    const name = key.replace(/-/g, ' ');
    if (low.includes(name) || low.includes(key.toLowerCase())) return true;
  }
  return false;
}

function openingPage1Holds(state: GameState): boolean {
  const est = state.openingEstablishment;
  if (!est?.sceneWritten || est.complete !== true) return false;
  if (est.aloneArrival !== true) return false;
  // A compiled New Game card is a real opening place with recorded exits; keep those travel chips.
  if (est.card) return false;
  if (state.journey || state.activeEncounter) return false;
  if ((state.log ?? []).some((e) => e.role === 'player')) return false;
  const here = (state.currentLocation ?? '').trim().toLowerCase();
  const cardPlace = (est.card?.place ?? est.answers?.where ?? est.instance?.placeName ?? '').trim().toLowerCase();
  if (cardPlace && here && here !== cardPlace && !here.startsWith(cardPlace) && !cardPlace.startsWith(here)) return false;
  return true;
}

function normalizeCandidate(raw: string | ScenePadChip): ScenePadChip | null {
  if (typeof raw === 'string') {
    const label = (raw ?? '').replace(/\s+/g, ' ').trim();
    if (!label || isFreeInputChip(label)) return null;
    return null; // bare labels need a source id — bound below from maps, not stamped here
  }
  if (!raw || typeof raw !== 'object') return null;
  const label = (raw.label ?? '').replace(/\s+/g, ' ').trim();
  const actionId = (raw.actionId ?? '').trim();
  if (!label || !actionId || isFreeInputChip(label)) return null;
  return {
    label,
    actionId,
    kind: raw.kind || 'compiled',
    ...(raw.slotCategory ? { slotCategory: raw.slotCategory } : {}),
    ...(raw.entityId ? { entityId: raw.entityId } : {}),
  };
}

/**
 * Final scene options as typed chips (brief 66). One owner applies the 4/4/3 count.
 * Draws from candidate chips plus journey / affordance / closed-universe chips that already
 * carry action ids at their source. Labels without a source id are never offered.
 */
export function finalSceneOptionChips(
  state: GameState,
  candidates: Array<string | ScenePadChip>,
  reserveActionIds: string[] = [],
): ScenePadChip[] {
  // Miss page owns the bar — never refill Try again to 4/4/3 (live fault after #82).
  if (isStorytellerRetryPage(state)) {
    return failedOpeningPads.map((label) => ({
      label,
      actionId: state.pendingWriterRetry?.act ? 'story:try-again' : 'opening:try-again',
      kind: state.pendingWriterRetry?.act ? 'story-retry' : 'opening-retry',
    }));
  }

  // q73-DYING: death saves own the bar — only the dying builder's chips (turnInvariants dying-options).
  if (isDying(state)) {
    return dyingPadChips(state).map((c) => ({
      label: c.label,
      actionId: c.action,
      kind: c.kind,
      ...(c.slotCategory ? { slotCategory: c.slotCategory } : {}),
      ...(c.entityId ? { entityId: c.entityId } : {}),
    }));
  }

  // T10W: the Story RPG origin step owns the bar — only the origin builder's chips (no scene mix).
  const origin = originPadChips(state);
  if (origin.length) return origin;

  // The LitRPG System class offer owns the bar the same way — only its typed chips.
  // T10AG: a journey underway still leads with Walk on; class chips stay beside it.
  const classOffer = classOfferChips(state);
  if (classOffer.length && !isJourneyUnderway(state)) return classOffer;

  const n = sceneOptionCount(state.engineMode);
  const setup = setupOptionLabels(state);
  const seen = new Set<string>();
  const pool: ScenePadChip[] = [];

  const byLabel = new Map<string, ScenePadChip>();
  const remember = (chip: ScenePadChip) => {
    const low = chip.label.toLowerCase();
    if (!byLabel.has(low)) byLabel.set(low, chip);
  };

  const chipFromAffordance = (a: {
    label: string;
    actionId: string;
    slotKind?: string;
    slotCategory?: 'move' | 'talk' | 'act' | 'scene';
    entityId?: string;
  }): ScenePadChip => {
    // Exit affordances historically store a bare hub key as entityId; the packet
    // invariant expects place:… (matchHub). Stamp the place: form on the typed chip.
    let entityId = a.entityId?.trim() || undefined;
    if (a.slotKind === 'exit' && entityId && !entityId.includes(':')) {
      entityId = `place:${entityId}`;
    }
    return {
      label: a.label,
      actionId: a.actionId,
      kind: 'affordance',
      ...(a.slotCategory ? { slotCategory: a.slotCategory } : {}),
      ...(entityId ? { entityId } : {}),
    };
  };

  const sceneAffordances = collectSceneAffordances(state);
  // 31t P0-5: a live fight owns the bar — travel / look refill cannot displace Press / Flee / Parley.
  const liveEnc = state.activeEncounter;
  if (liveEnc && (liveEnc.hp == null || liveEnc.hp > 0) && liveEnc.phase !== 'pending') {
    const fight = sceneAffordances
      .filter((a) => a.slotKind === 'fight')
      .map((a) => chipFromAffordance(a));
    if (fight.length) return fight.slice(0, n);
  }
  const journeyChips = journeyPadChips(state);
  // The journey owner mints these typed chips for the road that is underway. Some of them, such as
  // the plain "Turn back" and the push-on "Confirm push on" / "Cancel", do not read as a move by
  // label, so the label check below must not drop them from the pad.
  const offeredJourneyIds = new Set(journeyChips.map((c) => c.actionId));
  const excludedFamilies = excludedPadFamilies(state);
  const fallbackChips = closedUniverseFallbackChips(state, excludedFamilies);

  for (const a of sceneAffordances) {
    remember(chipFromAffordance(a));
  }
  for (const c of journeyChips) remember(c);
  for (const c of fallbackChips) remember(c);
  const merchant = merchantHere(state);
  if (merchant) {
    const rawMerchantId = (merchant.npcId || merchant.npcName || 'merchant').trim();
    const entityId = rawMerchantId.startsWith('npc:') ? rawMerchantId : `npc:${merchant.npcName || rawMerchantId}`;
    for (const shop of shopChips(state)) {
      remember({
        label: shop.label,
        actionId: `shop:${entityId}:${shop.item.toLowerCase().split(' ').join('-')}:${shop.kind}`,
        kind: 'shop',
        slotCategory: 'scene',
        entityId,
      });
    }
  }
  const spine = spinePadChips(state);
  for (const c of spine) remember(c);
  const pyoaLock = pyoaLockPadChips(state);
  for (const c of pyoaLock) remember(c);
  const seekFight = seekFightChip(state);
  if (seekFight) remember(seekFight);
  // OPEN5/OPEN6: Hunt and Gather reach the bar only where rankChoices placed them; these are their ids.
  const hunt = huntChip(state);
  if (hunt) remember(hunt);
  const gather = gatherChip(state);
  if (gather) remember(gather);

  const travelBlocked = travelPadBlocked(state) || openingPage1Holds(state);
  const movesCache = new Map<string, boolean>();
  const movesPlayer = (label: string): boolean => {
    const k = label.toLowerCase();
    let v = movesCache.get(k);
    if (v === undefined) {
      v = wayOutMovesPlayer(state, label);
      movesCache.set(k, v);
    }
    return v;
  };
  const isMovingWayOut = (c: ScenePadChip): boolean => isWayOut(c) && movesPlayer(c.label);

  const pushChip = (chip: ScenePadChip | null | undefined, requireLegal: boolean) => {
    if (!chip?.label || !chip.actionId) return;
    if (isFreeInputChip(chip.label)) return;
    if (state.openingEstablishment?.complete && isRepeatPurchasePad(state, chip.label)) return;
    if (state.openingEstablishment?.complete && dispositionBlocksPad(state, chip.label)) return;
    const low = chip.label.toLowerCase();
    const classOnRoad = classOffer.length > 0 && isJourneyUnderway(state) && classOffer.some((c) => c.label.toLowerCase() === low);
    if ((setup.has(low) && !classOnRoad) || seen.has(low)) return;
    if (isOffSitePlaceBoundChip(state, chip.label)) return;
    if (state.engineMode === 'pyoa' && !eligiblePyoaPadsAfterLock(state, chip.label)) return;
    if (firstSpeechDroppedAfterRefusal(state, chip)) return;
    const isExitMove =
      chip.slotCategory === 'move'
      || chip.actionId.startsWith('exit:')
      || chip.kind === 'exit'
      || chip.kind === 'hub';
    if (isExitMove) {
      if (travelBlocked) return;
      if (
        !movesPlayer(chip.label)
        && !isQuestPinTravelChip(state, chip.label)
        && !(chip.kind === 'journey' && offeredJourneyIds.has(chip.actionId))
      ) return;
    }
    if (requireLegal && !refillLegal(state, chip.label)) return;
    seen.add(low);
    pool.push(chip);
  };

  // s79: the open card offer's accept / refuse lead the bar while it is live.
  for (const c of openingOfferChips(state)) pushChip(c, false);
  // D-139: the open rite's own accept / refuse lead the bar while undecided in the starting area.
  for (const c of openingRiteOpeningChips(state)) pushChip({ ...c, kind: 'opening' }, false);
  // 31r: PYOA is chips-only — the spine's legal exits lead the bar.
  for (const c of spine) pushChip(c, false);
  for (const c of pyoaLock) pushChip(c, false);
  for (const c of classOffer) pushChip(c, false);
  // 08c: a live world tag's pad is on the bar while the tag holds here.
  for (const c of tagTriggerChips(state)) pushChip(c, false);
  // 29y: a threat remembered at this place offers its fight on the bar.
  for (const c of rememberedThreatChips(state)) pushChip(c, false);
  // Pending push-on confirm owns the road pad so Confirm / Cancel cannot be crowded out.
  if (state.pendingPushOnConfirm && isJourneyUnderway(state) && !state.activeEncounter) {
    for (const c of journeyChips) pushChip(c, false);
  }
  const pinnedLabels = new Set(pool.map((c) => c.label.toLowerCase()));

  for (const raw of candidates) {
    const typed = normalizeCandidate(raw);
    if (typed) {
      pushChip(typed, false);
      continue;
    }
    if (typeof raw !== 'string') continue;
    const label = (raw ?? '').replace(/\s+/g, ' ').trim();
    if (!label) continue;
    const fromSource = byLabel.get(label.toLowerCase()) ?? sourceForWriterLabel(state, byLabel, label);
    if (fromSource) pushChip({ ...fromSource, label }, false);
    // else drop — no source id (brief 66)
  }

  const affordanceSlots = allocateAffordanceSlots(sceneAffordances, undefined, state);
  if (!travelBlocked && !spine.length && !pool.some(isMovingWayOut)) {
    if (isJourneyUnderway(state)) {
      for (const c of journeyChips) {
        if (isMovingWayOut(c)) pushChip(c, true);
      }
    }
    for (const a of affordanceSlots) {
      const chip = chipFromAffordance(a);
      if (isMovingWayOut(chip)) pushChip(chip, true);
    }
  }

  if (pool.length < n && isJourneyUnderway(state)) {
    for (const c of journeyChips) pushChip(c, true);
  }

  if (pool.length < n) {
    for (const a of affordanceSlots) {
      pushChip(chipFromAffordance(a), true);
    }
  }

  if (seekFight && seekFightIsWayOn(state, pool.map((p) => p.label))) pushChip(seekFight, false);

  if (pool.length < n) {
    for (const c of fallbackChips) {
      pushChip(c, true);
    }
  }

  // Rank: fresh / progress first; recently tried or loiter repeats later — never dropped.
  const ranked = pool
    .map((c, i) => ({ c, i, s: chipProgressScore(state, c.label) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map(({ c }) => c);

  // D-90b: legal spine exits are reserved through the n cut; the ranked rest fills what is left.
  // Opening accept/refuse stay reserved the same way so a named rite cannot lose its decision chips.
  const reserved: ScenePadChip[] = [];
  const takeReserved = (pred: (c: ScenePadChip) => boolean) => {
    for (const c of ranked) {
      if (reserved.length >= n) return;
      if (reserved.includes(c)) continue;
      if (pred(c)) reserved.push(c);
    }
  };
  takeReserved((c) => spine.some((s) => s.label.toLowerCase() === c.label.toLowerCase()));
  takeReserved((c) => c.actionId.startsWith('opening:'));
  // A pending push-on confirm is a two-chip decision; Confirm and Cancel stay through the n cut.
  if (state.pendingPushOnConfirm) takeReserved((c) => offeredJourneyIds.has(c.actionId));
  // Brief 12: when the writer offered no more legal chips than the pad holds, those ids stay through the cut.
  if (reserveActionIds.length > 0 && reserveActionIds.length <= n) {
    const want = new Set(reserveActionIds);
    takeReserved((c) => want.has(c.actionId));
  }
  // Live-path guard: a parked fight and one merchant Buy stay through the cap with a way out.
  const fightOrShopBefore = reserved.length;
  if (state.sceneFacts?.pendingEncounter) takeReserved((c) => c.actionId.startsWith('fight:'));
  let tookBuy = false;
  takeReserved((c) => {
    if (tookBuy || !c.actionId.startsWith('shop:') || !c.actionId.endsWith(':buy')) return false;
    tookBuy = true;
    return true;
  });
  if (reserved.length > fightOrShopBefore && !travelBlocked) {
    let tookWay = false;
    takeReserved((c) => {
      if (tookWay || !isMovingWayOut(c)) return false;
      tookWay = true;
      return true;
    });
  }
  const reservedSet = new Set(reserved);
  // Later way-out / turn-back / cast swaps skip pinned labels; reserved chips stay pinned too.
  for (const c of reserved) pinnedLabels.add(c.label.toLowerCase());
  let room = n - reservedSet.size;
  const out: ScenePadChip[] = [];
  const deferredTalk: ScenePadChip[] = [];
  let talkCount = 0;
  for (const c of ranked) {
    if (reservedSet.has(c)) {
      out.push(c);
      continue;
    }
    if (room <= 0) continue;
    if (c.slotCategory === 'talk') {
      if (talkCount >= 1) {
        deferredTalk.push(c);
        continue;
      }
      talkCount += 1;
    }
    out.push(c);
    room -= 1;
  }
  for (const c of deferredTalk) {
    if (room <= 0) break;
    out.push(c);
    room -= 1;
  }

  // T10AG: Walk on leads while a journey is underway, even beside a class offer.
  if (isJourneyUnderway(state) && !state.activeEncounter) {
    const onward = ranked.find((c) => c.actionId === 'journey:onward' || /^walk on\b/i.test(c.label));
    if (onward && !out.some((c) => c.actionId === onward.actionId || /^walk on\b/i.test(c.label))) {
      if (out.length < n) out.unshift(onward);
      else out[out.length - 1] = onward;
    }
    const onwardAt = out.findIndex((c) => c.actionId === 'journey:onward' || /^walk on\b/i.test(c.label));
    if (onwardAt > 0) {
      const [chip] = out.splice(onwardAt, 1);
      if (chip) out.unshift(chip);
    }
  }

  // TRAINLOOP2: a 3-slot road pad keeps Turn back beside Walk on.
  if (isJourneyUnderway(state) && !state.activeEncounter) {
    const turnBack = ranked.find((c) => c.actionId === 'journey:turn-back' || /^turn back\b/i.test(c.label));
    if (turnBack && !out.some((c) => c.actionId === turnBack.actionId || c.label.toLowerCase() === turnBack.label.toLowerCase())) {
      if (out.length < n) out.push(turnBack);
      else {
        for (let i = out.length - 1; i >= 0; i--) {
          const c = out[i]!;
          if (c.actionId === 'journey:onward' || /^walk on\b/i.test(c.label)) continue;
          if (pinnedLabels.has(c.label.toLowerCase())) continue;
          out[i] = turnBack;
          break;
        }
      }
    }
  }

  if (!travelBlocked && !spine.length && out.length === n && !out.some(isMovingWayOut)) {
    const outSet = new Set(out);
    const wayOut = ranked.find((c) => !outSet.has(c) && isMovingWayOut(c));
    if (wayOut) {
      // D-97: a present person's Talk gives way only when no other non-pinned slot can.
      let replaceAt = -1;
      for (let i = out.length - 1; i >= 0; i--) {
        if (pinnedLabels.has(out[i]!.label.toLowerCase())) continue;
        if (replaceAt < 0) replaceAt = i;
        if (!isPresentPersonTalk(out[i]!)) {
          replaceAt = i;
          break;
        }
      }
      if (replaceAt >= 0) out[replaceAt] = wayOut;
    }
  }

  // D-138: the opening cast speaking through a shut door is present, so the pad offers a way to answer them.
  // If another person's Talk holds the talk slot, the cast's Talk takes that slot. Otherwise it takes the
  // lowest-ranked slot that is not an opening accept/refuse chip, Look around, or the only way out.
  if (openingCastStillHere(state) && openingCastStanding(state).beyond && !spine.length) {
    const castNames = openingCastNames(state);
    const addressesCast = (c: ScenePadChip) =>
      c.actionId.startsWith('person:') && castNames.some((name) => mentionsName(c.label, name));
    // Keep Look around when it was offered and Search can give its slot to the cast's Talk instead.
    const look = ranked.find((c) => c.actionId === 'INTENT_LOOK_AROUND');
    if (
      look
      && out.some(addressesCast)
      && !out.some((c) => c.actionId === 'INTENT_LOOK_AROUND')
    ) {
      const searchAt = out.findIndex((c) => c.actionId.endsWith(':search'));
      if (searchAt >= 0) out[searchAt] = look;
    }
    if (castNames.length && !out.some(addressesCast)) {
      const castAffordance = sceneAffordances.find(
        (a) => a.slotKind === 'person' && a.actionId.endsWith(':talk') && castNames.some((name) => mentionsName(a.label, name)),
      );
      const castTalk = castAffordance ? chipFromAffordance(castAffordance) : undefined;
      if (castTalk) {
        const otherTalk = out.findIndex((c) => c.slotCategory === 'talk' && c.actionId.startsWith('person:') && !addressesCast(c));
        let replaceAt = otherTalk;
        if (replaceAt < 0) {
          const movingWaysOut = out.filter(isMovingWayOut).length;
          for (let i = out.length - 1; i >= 0; i--) {
            const c = out[i]!;
            if (c.actionId.startsWith('opening:')) continue;
            if (pinnedLabels.has(c.label.toLowerCase())) continue;
            if (c.actionId === 'INTENT_LOOK_AROUND') continue;
            if (movingWaysOut <= 1 && isMovingWayOut(c)) continue;
            if (c.actionId.endsWith(':search')) {
              replaceAt = i;
              break;
            }
            if (replaceAt < 0) replaceAt = i;
          }
        }
        if (out.length < n) out.push(castTalk);
        else if (replaceAt >= 0) out[replaceAt] = castTalk;
      }
    }
  }

  // D-105: a pending "Offer to help" takes the lowest-ranked slot that is not pinned, a Talk or the only way out.
  const offer = questOfferChips(state)[0];
  if (offer && !seen.has(offer.label.toLowerCase())) {
    if (out.length < n) {
      out.push(offer);
    } else {
      const movingWaysOut = out.filter(isMovingWayOut).length;
      for (let i = out.length - 1; i >= 0; i--) {
        const c = out[i]!;
        if (reservedSet.has(c) || pinnedLabels.has(c.label.toLowerCase())) continue;
        if (c.slotCategory === 'talk' || isPresentPersonTalk(c)) continue;
        if (movingWaysOut <= 1 && isMovingWayOut(c)) continue;
        out[i] = offer;
        break;
      }
    }
  }

  return out;
}

/**
 * Label projection of {@link finalSceneOptionChips} for callers that still read strings.
 * The count owner is the chip function above — not a second fill path.
 */
export function finalSceneOptions(state: GameState, candidates: string[]): string[] {
  return finalSceneOptionChips(state, candidates).map((c) => c.label);
}
