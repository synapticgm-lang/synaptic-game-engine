/**
 * Capacity ledger — subscription vs packs.
 *
 * Subscription (Free/Mid/High): use-it-or-lose-it. Daily text / illustrated
 * allotments and weekly memorable caps reset; unused do not roll over.
 *
 * Purchased packs: never expire. Balances only go down when spent.
 * Spend order: burn today's sub (+ ad) allowance first, then pack balance.
 *
 * Daily spend stays local until a live migrate. Pack balances sync from the server.
 */

import {
  getActiveSubscriptionTier,
  getTierDefinition,
  type SubscriptionTierId,
  type TurnPackId,
  TURN_PACKS,
} from './subscriptionTiers';
import {
  hasUnlimitedImageCapacity,
  hasUnlimitedTextCapacity,
  hostedImagesAllowed,
} from './testLab';

const LEDGER_KEY = 'synapticgm-capacity-ledger';

export interface CapacityLedger {
  dayUtc: string;
  weekUtc: string;
  tier: SubscriptionTierId;
  /** Sub daily text turns spent today (resets). */
  textDailySpent: number;
  /** Opt-in ad text turns granted today (resets unused). */
  textAdBonusToday: number;
  /** Purchased text turns remaining — never expire. */
  textPackBalance: number;
  memorableSpent: number;
  /** Purchased memorable plates remaining — never expire. Schnell only. */
  memorablePackBalance: number;
  /** Sub illustrated images spent today (resets). */
  illustratedDailySpent: number;
  /** Purchased illustrated image slots remaining — never expire. */
  illustratedPackBalance: number;
  illustratedTrialRemaining: number;
  adsWatchedToday: number;
  /** Extra memorable splashes granted by ads this week (does not reset the weekly spend). */
  memorableAdBonusThisWeek: number;
  /** Memorable-for-ad grants today (Free +1/day extra cap). */
  memorableAdsGrantedToday: number;
  /** Last staff daily-limit reset applied from pack_balances.capacity_reset_at. */
  lastStaffDailyResetAt: string | null;
  /** Comic-lite Klein-equivalent units spent today (resets with dayUtc). */
  comicKleinDaySpent: number;
  /** Comic-lite Klein-equivalent units spent this week (resets with weekUtc). */
  comicKleinWeekSpent: number;
}

function dayUtc(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function weekUtc(d = new Date()): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function emptyCapacityLedger(tier: SubscriptionTierId = getActiveSubscriptionTier()): CapacityLedger {
  const def = getTierDefinition(tier);
  return {
    dayUtc: dayUtc(),
    weekUtc: weekUtc(),
    tier,
    textDailySpent: 0,
    textAdBonusToday: 0,
    textPackBalance: 0,
    memorableSpent: 0,
    memorablePackBalance: 0,
    illustratedDailySpent: 0,
    illustratedPackBalance: 0,
    illustratedTrialRemaining: def.illustratedTrialImages,
    adsWatchedToday: 0,
    memorableAdBonusThisWeek: 0,
    memorableAdsGrantedToday: 0,
    lastStaffDailyResetAt: null,
    comicKleinDaySpent: 0,
    comicKleinWeekSpent: 0,
  };
}

/** Migrate older ledger shapes that mixed bonus into a single spent counter. */
function migrateLedger(raw: Record<string, unknown>, tier: SubscriptionTierId): CapacityLedger {
  const base = emptyCapacityLedger(tier);
  if (typeof raw.textPackBalance === 'number') {
    return { ...base, ...raw, tier } as CapacityLedger;
  }
  // Legacy: textTurnsBonus was pack+ad mush; treat remaining bonus as non-expiring pack.
  const legacyBonus = Number(raw.textTurnsBonus ?? 0);
  const legacyIllusBonus = Number(raw.illustratedBonus ?? 0);
  return {
    ...base,
    textPackBalance: Math.max(0, legacyBonus),
    illustratedPackBalance: Math.max(0, legacyIllusBonus),
    memorableSpent: Number(raw.memorableSpent ?? 0),
    illustratedTrialRemaining: Number(
      raw.illustratedTrialRemaining ?? getTierDefinition(tier).illustratedTrialImages
    ),
  };
}

export function loadCapacityLedger(): CapacityLedger {
  const tier = getActiveSubscriptionTier();
  try {
    const raw = localStorage.getItem(LEDGER_KEY);
    if (!raw) return emptyCapacityLedger(tier);
    let next = migrateLedger(JSON.parse(raw) as Record<string, unknown>, tier);
    if (next.dayUtc !== dayUtc()) {
      next = {
        ...next,
        dayUtc: dayUtc(),
        textDailySpent: 0,
        textAdBonusToday: 0,
        illustratedDailySpent: 0,
        adsWatchedToday: 0,
        memorableAdsGrantedToday: 0,
        comicKleinDaySpent: 0,
        // pack balances intentionally kept
      };
    }
    if (next.weekUtc !== weekUtc()) {
      next = {
        ...next,
        weekUtc: weekUtc(),
        memorableSpent: 0,
        memorableAdBonusThisWeek: 0,
        comicKleinWeekSpent: 0,
      };
    }
    return {
      ...next,
      comicKleinDaySpent: Number(next.comicKleinDaySpent ?? 0),
      comicKleinWeekSpent: Number(next.comicKleinWeekSpent ?? 0),
    };
  } catch {
    return emptyCapacityLedger(tier);
  }
}

export function saveCapacityLedger(ledger: CapacityLedger): void {
  localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger));
}

/** Server pack balances are the source of truth once a pack_balances row exists. */
export function applyServerPackBalances(
  server: { text: number; illustrated: number; memorable?: number },
  ledger = loadCapacityLedger()
): CapacityLedger {
  const next: CapacityLedger = {
    ...ledger,
    textPackBalance: Math.max(0, server.text),
    illustratedPackBalance: Math.max(0, server.illustrated),
    memorablePackBalance: Math.max(0, server.memorable ?? ledger.memorablePackBalance ?? 0),
  };
  saveCapacityLedger(next);
  return next;
}

/**
 * Apply a staff daily-limit refresh from the cloud flag.
 * Zeros today's sub text/image spend (not pack balances, not weekly memorable).
 */
export function applyStaffDailyReset(
  resetAtIso: string,
  ledger = loadCapacityLedger()
): CapacityLedger {
  const incoming = Date.parse(resetAtIso);
  if (!resetAtIso || Number.isNaN(incoming)) return ledger;
  const prev = ledger.lastStaffDailyResetAt ? Date.parse(ledger.lastStaffDailyResetAt) : 0;
  if (!Number.isNaN(prev) && prev >= incoming) return ledger;
  const next: CapacityLedger = {
    ...ledger,
    textDailySpent: 0,
    textAdBonusToday: 0,
    illustratedDailySpent: 0,
    adsWatchedToday: 0,
    memorableAdsGrantedToday: 0,
    lastStaffDailyResetAt: resetAtIso,
  };
  saveCapacityLedger(next);
  return next;
}

function textSubRemainingToday(ledger: CapacityLedger): number {
  const def = getTierDefinition(ledger.tier);
  return Math.max(0, def.textTurnsPerDay + ledger.textAdBonusToday - ledger.textDailySpent);
}

function illustratedSubRemainingToday(ledger: CapacityLedger): number {
  const def = getTierDefinition(ledger.tier);
  if (def.illustratedImagesPerDay <= 0) {
    return Math.max(0, ledger.illustratedTrialRemaining);
  }
  return Math.max(0, def.illustratedImagesPerDay - ledger.illustratedDailySpent);
}

export function textTurnsRemaining(ledger = loadCapacityLedger()): number {
  return textSubRemainingToday(ledger) + ledger.textPackBalance;
}

function memorableSubRemaining(ledger: CapacityLedger): number {
  const def = getTierDefinition(ledger.tier);
  return Math.max(
    0,
    def.memorableImagesPerWeek + (ledger.memorableAdBonusThisWeek ?? 0) - ledger.memorableSpent
  );
}

export function memorableRemaining(ledger = loadCapacityLedger()): number {
  return memorableSubRemaining(ledger) + Math.max(0, ledger.memorablePackBalance ?? 0);
}

/** True when the player can spend a memorable plate right now. Testers: never. */
export function memorablePlatesAvailable(ledger = loadCapacityLedger()): boolean {
  if (!hostedImagesAllowed()) return false;
  if (hasUnlimitedImageCapacity()) return true;
  return memorableRemaining(ledger) > 0;
}

/**
 * Memorable toggle / consent control.
 * Visible always; grayed when no plates left (NovelAI-style meter, not a hidden Mid-only menu).
 */
export function memorableToggleEnabled(ledger = loadCapacityLedger()): boolean {
  return memorablePlatesAvailable(ledger);
}

export function memorableWeeklyCapLabel(ledger = loadCapacityLedger()): string {
  const cap = getTierDefinition(ledger.tier).memorableImagesPerWeek;
  const pack = Math.max(0, ledger.memorablePackBalance ?? 0);
  const weekLeft = memorableSubRemaining(ledger);
  if (cap <= 0 && pack <= 0 && weekLeft <= 0) {
    return 'Mid / High · or buy a picture pack';
  }
  if (pack > 0) return `${memorableRemaining(ledger)} left · ${weekLeft} of ${cap} this week + pack`;
  return `${weekLeft} of ${cap} left this week`;
}

export function illustratedRemaining(ledger = loadCapacityLedger()): number {
  return illustratedSubRemainingToday(ledger) + ledger.illustratedPackBalance;
}

export type CapacitySpendKind = 'text' | 'memorable' | 'illustrated';

export function canSpend(kind: CapacitySpendKind, amount = 1, ledger = loadCapacityLedger()): boolean {
  if (kind === 'text') {
    if (hasUnlimitedTextCapacity()) return true;
    return textTurnsRemaining(ledger) >= amount;
  }
  if (!hostedImagesAllowed()) return false;
  if (hasUnlimitedImageCapacity()) return true;
  if (kind === 'memorable') return memorableRemaining(ledger) >= amount;
  return illustratedRemaining(ledger) >= amount;
}

/**
 * Spend capacity. Sub/ad pool first (use-it-or-lose-it), then non-expiring packs.
 * Test Lab: no-op spend (unlimited QA capacity).
 */
export function spendCapacity(
  kind: CapacitySpendKind,
  amount = 1,
  ledger = loadCapacityLedger()
): { ok: boolean; ledger: CapacityLedger; reason?: string; fromPack?: boolean } {
  if (kind === 'text' && hasUnlimitedTextCapacity()) {
    return { ok: true, ledger };
  }
  if (kind !== 'text' && !hostedImagesAllowed()) {
    return {
      ok: false,
      ledger,
      reason: kind === 'memorable' ? 'out_of_memorable' : 'out_of_illustrated',
    };
  }
  if (kind !== 'text' && hasUnlimitedImageCapacity()) {
    return { ok: true, ledger };
  }
  if (!canSpend(kind, amount, ledger)) {
    return {
      ok: false,
      ledger,
      reason:
        kind === 'text'
          ? 'out_of_text_turns'
          : kind === 'memorable'
            ? 'out_of_memorable'
            : 'out_of_illustrated',
    };
  }

  const next = { ...ledger };
  let fromPack = false;

  if (kind === 'memorable') {
    let left = amount;
    const subLeft = memorableSubRemaining(next);
    const fromSub = Math.min(left, subLeft);
    next.memorableSpent += fromSub;
    left -= fromSub;
    if (left > 0) {
      next.memorablePackBalance = Math.max(0, (next.memorablePackBalance ?? 0) - left);
      fromPack = true;
    }
  } else if (kind === 'text') {
    let left = amount;
    const subLeft = textSubRemainingToday(next);
    const fromSub = Math.min(left, subLeft);
    next.textDailySpent += fromSub;
    left -= fromSub;
    if (left > 0) {
      next.textPackBalance -= left;
      fromPack = true;
    }
  } else {
    let left = amount;
    const def = getTierDefinition(next.tier);
    if (def.illustratedImagesPerDay <= 0) {
      const fromTrial = Math.min(left, next.illustratedTrialRemaining);
      next.illustratedTrialRemaining -= fromTrial;
      left -= fromTrial;
    } else {
      const subLeft = illustratedSubRemainingToday(next);
      const fromSub = Math.min(left, subLeft);
      next.illustratedDailySpent += fromSub;
      left -= fromSub;
    }
    if (left > 0) {
      next.illustratedPackBalance -= left;
      fromPack = true;
    }
  }

  saveCapacityLedger(next);
  return { ok: true, ledger: next, fromPack };
}

/**
 * Refund a spent text/memorable/illustrated slot when the turn aborted or never committed.
 * Reverses daily spend first, then pack balance (best-effort mirror of spend order).
 */
export function refundCapacity(
  kind: CapacitySpendKind,
  amount = 1,
  ledger = loadCapacityLedger()
): CapacityLedger {
  if (amount <= 0) return ledger;
  const next = { ...ledger };
  let left = amount;

  if (kind === 'text') {
    const fromDaily = Math.min(left, next.textDailySpent);
    next.textDailySpent = Math.max(0, next.textDailySpent - fromDaily);
    left -= fromDaily;
    if (left > 0) next.textPackBalance += left;
  } else if (kind === 'memorable') {
    const fromWeekly = Math.min(left, next.memorableSpent);
    next.memorableSpent = Math.max(0, next.memorableSpent - fromWeekly);
    left -= fromWeekly;
    if (left > 0) {
      next.memorablePackBalance = (next.memorablePackBalance ?? 0) + left;
    }
  } else {
    const def = getTierDefinition(next.tier);
    if (def.illustratedImagesPerDay <= 0) {
      next.illustratedTrialRemaining += left;
    } else {
      const fromDaily = Math.min(left, next.illustratedDailySpent);
      next.illustratedDailySpent = Math.max(0, next.illustratedDailySpent - fromDaily);
      left -= fromDaily;
      if (left > 0) next.illustratedPackBalance += left;
    }
  }

  saveCapacityLedger(next);
  return next;
}

/** Opt-in rewarded ad — extra text turns for today only (use-it-or-lose-it with the day). */
export function grantAdReward(ledger = loadCapacityLedger()): CapacityLedger {
  const def = getTierDefinition(ledger.tier);
  if (def.noAds || def.adTextTurns <= 0) return ledger;
  return grantAdBonusTurns(def.adTextTurns, ledger);
}

/**
 * Grant a specific number of ad bonus turns (Kid Mode / soft shop path).
 * Does not check noAds — caller must gate eligibility.
 */
export function grantAdBonusTurns(
  turns: number,
  ledger = loadCapacityLedger()
): CapacityLedger {
  if (turns <= 0) return ledger;
  const next = {
    ...ledger,
    textAdBonusToday: ledger.textAdBonusToday + turns,
    adsWatchedToday: ledger.adsWatchedToday + 1,
  };
  saveCapacityLedger(next);
  return next;
}

export const MAX_MEMORABLE_ADS_PER_DAY = 1;
export const MAX_MEMORABLE_ADS_PER_WEEK = 3;

export function memorableWeeklySubRemaining(ledger = loadCapacityLedger()): number {
  const def = getTierDefinition(ledger.tier);
  return Math.max(0, def.memorableImagesPerWeek - ledger.memorableSpent);
}

export function memorableAdExtrasRemaining(ledger = loadCapacityLedger()): {
  today: number;
  week: number;
} {
  const today = Math.max(0, MAX_MEMORABLE_ADS_PER_DAY - (ledger.memorableAdsGrantedToday ?? 0));
  const week = Math.max(0, MAX_MEMORABLE_ADS_PER_WEEK - (ledger.memorableAdBonusThisWeek ?? 0));
  return { today, week };
}

/**
 * Opt-in rewarded ad — +1 memorable splash on top of this week's cap (does not dump spend).
 * Cheap model only; caller must gate Free tier + extra caps.
 */
export function grantAdMemorableBonus(ledger = loadCapacityLedger()): CapacityLedger {
  const next = {
    ...ledger,
    memorableAdBonusThisWeek: (ledger.memorableAdBonusThisWeek ?? 0) + 1,
    memorableAdsGrantedToday: (ledger.memorableAdsGrantedToday ?? 0) + 1,
    adsWatchedToday: (ledger.adsWatchedToday ?? 0) + 1,
  };
  saveCapacityLedger(next);
  return next;
}

/** Purchased packs — balances never expire. */
export function grantTurnPack(packId: TurnPackId, ledger = loadCapacityLedger()): CapacityLedger {
  const pack = TURN_PACKS[packId];
  const def = getTierDefinition(ledger.tier);
  const next = {
    ...ledger,
    textPackBalance: ledger.textPackBalance + pack.textTurns,
    illustratedPackBalance:
      ledger.illustratedPackBalance + pack.illustratedTurns * Math.max(1, def.maxPanelsPerTurn),
    memorablePackBalance: (ledger.memorablePackBalance ?? 0) + (pack.memorablePlates ?? 0),
  };
  saveCapacityLedger(next);
  return next;
}

export function capacityStatusMessage(kind: CapacitySpendKind): string {
  if (kind === 'text') {
    return 'You’re out of turns for today. Upgrade for a higher daily allowance, buy a turn pack (packs never expire), or watch an ad for a few more turns today.';
  }
  if (kind === 'memorable') {
    return 'You’ve hit this week’s memorable splash limit. Buy a picture pack (never expires) or upgrade for a higher weekly cap — the story continues either way.';
  }
  return 'You’re out of illustrations for this graphic novel. Upgrade for more daily art, or buy an illustrated pack (packs never expire) — your place is saved.';
}

/**
 * Comic-lite Klein-equivalent unit caps (pack E.5).
 * Free: 6 session / 8 day / 32 week. Mid/High: higher guardrails.
 * Session = this browser tab lifetime (resets on reload).
 */
export const COMIC_KLEIN_CAPS: Record<
  SubscriptionTierId,
  { session: number; day: number; week: number }
> = {
  free: { session: 6, day: 8, week: 32 },
  mid: { session: 18, day: 24, week: 120 },
  high: { session: 40, day: 60, week: 300 },
  admin: { session: 40, day: 60, week: 300 },
};

let comicKleinSessionSpent = 0;

export function getComicKleinSessionSpent(): number {
  return comicKleinSessionSpent;
}

/** Test-only. */
export function __resetComicKleinSessionForTests(): void {
  comicKleinSessionSpent = 0;
}

export function canSpendComicKleinUnit(
  amount = 1,
  ledger = loadCapacityLedger()
): boolean {
  if (!hostedImagesAllowed()) return false;
  if (hasUnlimitedImageCapacity()) return true;
  const caps = COMIC_KLEIN_CAPS[ledger.tier] ?? COMIC_KLEIN_CAPS.free;
  if (comicKleinSessionSpent + amount > caps.session) return false;
  if ((ledger.comicKleinDaySpent ?? 0) + amount > caps.day) return false;
  if ((ledger.comicKleinWeekSpent ?? 0) + amount > caps.week) return false;
  return true;
}

export function spendComicKleinUnit(
  amount = 1,
  ledger = loadCapacityLedger()
): { ok: boolean; ledger: CapacityLedger } {
  if (!hostedImagesAllowed()) {
    return { ok: false, ledger };
  }
  if (hasUnlimitedImageCapacity()) {
    return { ok: true, ledger };
  }
  if (!canSpendComicKleinUnit(amount, ledger)) {
    return { ok: false, ledger };
  }
  comicKleinSessionSpent += amount;
  const next: CapacityLedger = {
    ...ledger,
    comicKleinDaySpent: (ledger.comicKleinDaySpent ?? 0) + amount,
    comicKleinWeekSpent: (ledger.comicKleinWeekSpent ?? 0) + amount,
  };
  saveCapacityLedger(next);
  return { ok: true, ledger: next };
}

/** Once-per-save hook grant so the first chapter can land before the daily cliff. */
export function storyStartTextTurnsForTier(tier: SubscriptionTierId = getActiveSubscriptionTier()): number {
  if (tier === 'free') return 8;
  if (tier === 'mid') return 5;
  return 3;
}

/** Text turns the player can still spend: daily + ad + packs + this save’s story-start bonus. */
export function textTurnsRemainingWithStoryStart(
  storyStartRemaining: number,
  ledger = loadCapacityLedger()
): number {
  return textTurnsRemaining(ledger) + Math.max(0, storyStartRemaining);
}
