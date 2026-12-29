/**
 * Tabletop fight chips: legal actions this round from the SRD action economy (merge M3),
 * capped by houseRules.choiceCountLimit (T10PUSH — default 3, clamp 2..6). Typed free text
 * always remains available beside them. The round engine (roundFight) reads the same weapon,
 * cantrip, potion and ally helpers, so a chip never offers what the engine cannot do.
 *
 * SRD 5.2.1 — Combat / Your Turn (Wizards of the Coast LLC, CC BY 4.0): one Action, optional Bonus
 * Action when a feature grants one, Movement, one free object interaction; speech is free (not a chip).
 */
import type { GameState } from '../types';
import type { CheckSpec } from '../checkMath';
import type { EngineChip } from '../choicePipeline';
import { presentNpcNames } from '../npcRelationships';
import { ARMOR_TABLE, hasClassFeature, sheetSpellcasting, untrainedArmor, WEAPON_DICE } from './characterBuild';
import { spellRoundChips } from './spellCasting';
import { SPELLS } from '../rules/spells';
import { featureLeft } from '../rules/classFeatures';
import { choiceCountLimitOf, houseRulesOf } from '../rules/houseRules';
import { ammoFor, ammoLeft } from '../rules/encumbrance';
import { isHealingItem } from '../itemResolver';

/** @deprecated Prefer choiceCountLimitOf(state). Kept as the historical default (was 4; T10PUSH default is 3). */
export const FIGHT_CHIP_CAP = 3;

export const USE_SOMETHING_CHIP = 'Use something';
export const RETREAT_CHIP = 'Disengage and move';

export function healingPotion(state: Pick<GameState, 'inventory'>): { id: string; name: string } | null {
  const it = (state.inventory ?? []).find((i) => isHealingItem(i) && (i.quantity ?? 1) > 0);
  return it ? { id: it.id, name: it.name } : null;
}

/** The SRD weapon key for a carried name. "Hand Axe" and "Worn Hand Axe" are the Handaxe. */
export function srdWeaponKey(name: string): string | null {
  const raw = (name ?? '').trim();
  if (!raw) return null;
  if (WEAPON_DICE[raw]) return raw;
  const compact = raw.replace(/[^a-z]/gi, '').toLowerCase();
  const keys = Object.keys(WEAPON_DICE).sort((a, b) => b.length - a.length);
  return keys.find((key) => {
    const want = key.replace(/[^a-z]/gi, '').toLowerCase();
    return want.length >= 3 && (compact === want || compact.endsWith(want));
  }) ?? null;
}

/** The weapon a tabletop PC fights with: the one in hand, else the best SRD weapon carried, else an Unarmed Strike. */
export function pcWeaponName(state: Pick<GameState, 'inventory' | 'houseRules'>): string {
  const inv = state.inventory ?? [];
  // Under Strict Encumbrance a bow or crossbow with no ammunition left cannot be the weapon.
  const usable = (name: string) => {
    if (!houseRulesOf(state).strictEncumbrance) return true;
    const key = srdWeaponKey(name) ?? name;
    const ammo = ammoFor(key);
    return !ammo || ammoLeft(inv, ammo) > 0;
  };
  const held = inv.find((i) => i.equipped && srdWeaponKey(i.name) && /main|hand/i.test(i.slot ?? '') && usable(i.name));
  if (held) return srdWeaponKey(held.name) ?? held.name;
  const carried = inv.find((i) => srdWeaponKey(i.name) && !WEAPON_DICE[srdWeaponKey(i.name)!]?.ranged)
    ?? inv.find((i) => srdWeaponKey(i.name) && usable(i.name));
  return (carried && srdWeaponKey(carried.name)) || 'Unarmed Strike';
}

/**
 * The default attack cantrip: the first fighting cantrip the caster knows (a Wizard's Fire Bolt, a Cleric's
 * Sacred Flame, a Warlock's Eldritch Blast). Non-casters, untrained armor or a raging Barbarian cast nothing.
 */
export function pcCantripName(state: Pick<GameState, 'character'> & Partial<Pick<GameState, 'inventory' | 'roundCombat'>>): string | null {
  if (!state.character?.srd || untrainedArmor(state.character, state.inventory ?? [])) return null;
  if (state.roundCombat?.raging) return null;
  return sheetSpellcasting(state.character)?.cantrips.find((n) => SPELLS[n]?.combat) ?? null;
}

/** Class-feature chips for a fight round (Rage, Reckless Attack, Lay On Hands, Innate Sorcery). */
export function featureRoundChips(state: GameState, weaponChip: string, cantrip: string | null): string[] {
  const c = state.character;
  const rc = state.roundCombat;
  const out: string[] = [];
  const attack = weaponChip.replace(/^Attack/, 'attack');
  if (featureLeft(c, 'rage') > 0 && !rc?.raging && !wearsHeavyArmor(state)) out.push(`Rage and ${attack}`);
  if (hasClassFeature(c, /^Reckless Attack/)) out.push(`Reckless ${attack}`);
  if (featureLeft(c, 'layOnHands') > 0 && c.hp < c.maxHp) out.push('Lay On Hands');
  if (cantrip && featureLeft(c, 'innateSorcery') > 0 && !rc?.innateSorcery) out.push(`Use Innate Sorcery and cast ${cantrip}`);
  return out;
}

/** SRD: a Barbarian gains no Rage benefits in Heavy armor. */
export function wearsHeavyArmor(state: Pick<GameState, 'inventory'>): boolean {
  return (state.inventory ?? []).some((i) => i.equipped && ARMOR_TABLE[i.name]?.category === 'Heavy');
}

export function fightAlly(state: Pick<GameState, 'companions'>): { name: string } | null {
  const c = (state.companions ?? []).find((m) => (m.type === 'party' || m.type === 'beast') && m.hp > 0);
  return c ? { name: c.name } : null;
}

export const DEATH_SAVE_CHIP = 'Fight for breath';

/**
 * T10TABFIGHT — who may appear on a dying stabilise chip: present and able to act (ghost-chip rule).
 * Never the live/pending/last-cleared/lastKill foe. Companions with HP > 0 always qualify.
 * Tabletop-only owner (roundCombatChips); LitRPG / Story RPG do not build these Ask-stabilise chips.
 */
export function stabiliseHelpers(state: GameState): string[] {
  const pc = (state.character?.name ?? '').trim().toLowerCase();
  const blocked = new Set<string>();
  const block = (n: string | undefined | null) => {
    const k = (n ?? '').trim().toLowerCase();
    if (k) blocked.add(k);
  };
  block(state.activeEncounter?.name);
  block(state.sceneFacts?.pendingEncounter?.name);
  block(state.sceneFacts?.lastKill?.name);
  const cleared = state.arcDirector?.encounterClearedReceipts ?? [];
  if (cleared.length) block(cleared[cleared.length - 1]!.name);
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (name: string) => {
    const key = name.trim().toLowerCase();
    if (!key || key === pc || seen.has(key) || blocked.has(key)) return;
    if ([...blocked].some((b) => b.includes(key) || key.includes(b))) return;
    seen.add(key);
    out.push(name.trim());
  };
  for (const c of state.companions ?? []) {
    if ((c.hp ?? 0) > 0) add(c.name);
  }
  for (const name of presentNpcNames(state)) add(name);
  return out;
}

/**
 * Priority for the fight pad: Attack → Cast/feature → Dodge/Disengage-and-move → rest.
 * M6: Flee folds into Disengage plus move (SRD 5.2.1 — Disengage then use your Speed).
 * All candidates are engine-legal for this round (economy still available at round start).
 */
function fightChipPriority(label: string): number {
  const l = label.toLowerCase();
  if (l.startsWith('attack')) return 0;
  if (l === USE_SOMETHING_CHIP.toLowerCase()) return 1;
  if (l.startsWith('cast') || l.startsWith('use innate')) return 2;
  if (l.startsWith('rage') || l.startsWith('reckless') || l === 'lay on hands') return 3;
  if (l === 'dodge' || l.startsWith('disengage')) return 4;
  if (l.startsWith('drink')) return 5;
  if (l.startsWith('help') || l === 'hide') return 6;
  return 7;
}

/** Cap non-idle fight picks at the house-rules choice-count limit (one place). */
export function capFightChips(candidates: string[], cap = FIGHT_CHIP_CAP): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of candidates) {
    const t = (raw ?? '').trim();
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(t);
  }
  return unique.sort((a, b) => fightChipPriority(a) - fightChipPriority(b)).slice(0, Math.max(0, cap));
}

/** Living round-combat foes the player can aim at (single source for chips + engineFight). */
export function livingFightFoes(state: Pick<GameState, 'roundCombat'>): Array<{ id: string; name: string }> {
  return (state.roundCombat?.foes ?? []).filter((f) => f.hp > 0).map((f) => ({ id: f.id, name: f.name }));
}

/** Display label for an Attack chip aimed at one living foe (same builder as action-id stamp). */
function attackChipForFoe(weaponChip: string, foeName: string): string {
  return weaponChip.replace(/^Attack\b/i, `Attack ${foeName}`);
}

/** One Attack chip per living foe when several are up; otherwise the usual weapon chip. */
function attackChipsForTargets(state: GameState, weaponChip: string): string[] {
  const foes = livingFightFoes(state);
  if (foes.length <= 1) return [weaponChip];
  return foes.map((f) => attackChipForFoe(weaponChip, f.name));
}

/**
 * Engine-legal fight actions available at the start of this round (economy fresh).
 * Does not include idle Wait — typed free text stays beside these buttons.
 */
export function legalFightActionsThisRound(state: GameState): string[] {
  const weapon = pcWeaponName(state);
  const cantrip = pcCantripName(state);
  const ally = fightAlly(state);
  const potion = healingPotion(state);
  const weaponChip = weapon === 'Unarmed Strike' ? 'Attack with an Unarmed Strike' : `Attack with the ${weapon}`;
  const eco = state.roundCombat?.pcEconomy;
  // At round start (or when economy unset) every Action is legal; when Action already spent, drop Action chips.
  const actionOk = eco?.actionAvailable !== false;
  const bonusOk = eco?.bonusAvailable !== false;
  const out: string[] = [];
  if (actionOk) {
    out.push(...attackChipsForTargets(state, weaponChip));
    if (cantrip) out.push(`Cast ${cantrip}`);
    out.push(...spellRoundChips(state));
    // M6 — Flee folds into Disengage plus move (SRD: Disengage Action, then move your Speed).
    out.push('Dodge', RETREAT_CHIP);
    if (ally) out.push(`Help ${ally.name}`);
    out.push('Hide');
  }
  if (bonusOk || actionOk) {
    for (const f of featureRoundChips(state, weaponChip, cantrip)) {
      // Rage / Innate are bonus-flavoured; Reckless rides with Attack.
      if (!bonusOk && /^(Rage |Use Innate)/i.test(f) && !/^Reckless /i.test(f)) continue;
      out.push(f);
    }
  }
  if (potion && (bonusOk || actionOk)) out.push(`Drink the ${potion.name}`);
  return out;
}

function isAttackChip(label: string): boolean {
  return /^attack\b/i.test(label) || /^reckless attack\b/i.test(label);
}

function isRetreatChip(label: string): boolean {
  return /^disengage\b/i.test(label) || /^dodge$/i.test(label);
}

/**
 * Collapse a large legal set to the choice-count limit: Attack / Use something / Retreat
 * by default (limit 3). Remaining abilities stay reachable under Use something or free text.
 * With several living foes, prefer distinct Attack chips (each carries a target id) and
 * keep Disengage when there is room — never grow past `limit`.
 */
export function collapseFightChips(legal: string[], limit: number): string[] {
  if (legal.length <= limit) return capFightChips(legal, limit);
  const attacks = legal.filter(isAttackChip);
  const retreat = legal.find((l) => /^disengage\b/i.test(l)) ?? legal.find(isRetreatChip);
  if (attacks.length > 1) {
    const out: string[] = [];
    const reserve = retreat && limit >= 2 ? 1 : 0;
    for (let i = 0; i < attacks.length; i++) {
      if (out.length >= limit - reserve) break;
      out.push(attacks[i]!);
    }
    if (retreat && out.length < limit) out.push(retreat);
    if (out.length < limit) out.push(USE_SOMETHING_CHIP);
    return out.slice(0, limit);
  }
  if (limit <= 2) {
    const attack = attacks[0];
    const out: string[] = [];
    if (attack) out.push(attack);
    if (retreat && out.length < limit) out.push(retreat);
    if (out.length < limit) out.push(USE_SOMETHING_CHIP);
    return out.slice(0, limit);
  }
  const attack = attacks[0] ?? legal[0]!;
  const extras = legal.filter((l) => l !== attack && !isRetreatChip(l));
  if (extras.length === 0) return capFightChips(legal, limit);
  // Default triad (+ any room under a raised limit filled from priority).
  const core = [attack, USE_SOMETHING_CHIP, retreat ?? RETREAT_CHIP];
  if (limit <= 3) return core.slice(0, limit);
  const more = capFightChips(extras, limit - 3);
  return [...core, ...more].slice(0, limit);
}

/** Remaining fight actions under "Use something" (same limit). */
export function fightUseMenuChips(state: GameState): string[] {
  const limit = choiceCountLimitOf(state);
  const legal = legalFightActionsThisRound(state);
  const attack = legal.find(isAttackChip);
  const retreat = legal.find((l) => /^disengage\b/i.test(l));
  const extras = legal.filter((l) => l !== attack && l !== retreat && !isRetreatChip(l));
  return capFightChips(extras.length ? extras : legal, limit);
}

/**
 * Pads are for the NEXT player turn (= next combat round). Spent Action/Bonus from the round
 * that just ended must not empty Attack chips (TRAINLOOP3 run-12: Face the threat → empty pad →
 * Look around forever). "Use something" keeps the mid-round economy.
 */
export function stateForNextRoundFightPad(state: GameState): GameState {
  const rc = state.roundCombat;
  if (!rc || rc.useMenu) return state;
  const eco = rc.pcEconomy;
  if (!eco) return state;
  if (eco.actionAvailable && eco.bonusAvailable && eco.reactionAvailable) return state;
  return {
    ...state,
    roundCombat: {
      ...rc,
      pcEconomy: {
        actionAvailable: true,
        bonusAvailable: true,
        movementFt: eco.movementFt ?? 30,
        reactionAvailable: true,
      },
    },
  };
}

/**
 * Engine actionId for a tabletop round-fight chip so applyOptionCooldown's liveFight filter
 * keeps it (must start with `fight:` / slotKind fight — T10P / TRAINLOOP3).
 * Attack chips stamp the living foe id at build time: `fight:foe:<targetId>:attack`
 * (exact match to `attackChipForFoe`, not a label substring scan).
 */
export function roundFightEngineAction(state: GameState, label: string): string {
  const encounter = (state.activeEncounter?.name ?? 'foe').trim() || 'foe';
  const low = label.trim().toLowerCase();
  if (/^attack\b|^reckless\b/i.test(label)) {
    const foes = livingFightFoes(state);
    const weapon = pcWeaponName(state);
    const weaponChip = weapon === 'Unarmed Strike' ? 'Attack with an Unarmed Strike' : `Attack with the ${weapon}`;
    for (let i = 0; i < foes.length; i++) {
      const f = foes[i]!;
      if (label.trim().toLowerCase() === attackChipForFoe(weaponChip, f.name).toLowerCase()) {
        return `fight:foe:${f.id}:attack`;
      }
    }
    if (foes.length === 1) return `fight:foe:${foes[0]!.id}:attack`;
    return `fight:foe:${foes[0]?.id ?? encounter}:attack`;
  }
  if (/^disengage\b/i.test(label) || /^dodge$/i.test(label)) return `fight:foe:${encounter}:flee`;
  if (low === USE_SOMETHING_CHIP.toLowerCase()) return 'fight:round:use-menu';
  const slug = low.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'act';
  return `fight:round:${slug}`;
}

/** The round's chips while a tabletop fight is live; null when no round choice is due. */
export function roundCombatChips(state: GameState): string[] | null {
  if (state.engineMode !== 'dnd' || !state.character?.srd) return null;
  const limit = choiceCountLimitOf(state);
  const ds = state.deathSaves;
  // SRD 5.2.1 (WotC, CC BY 4.0): at 0 HP the only turns are a death save, a present ally's
  // DC 10 Wisdom (Medicine) stabilise, or drinking a healing potion you carry.
  if (ds && !ds.dead && !ds.stable) {
    const out = [DEATH_SAVE_CHIP];
    const potion = healingPotion(state);
    if (potion) out.push(`Drink the ${potion.name}`);
    // T10TABFIGHT — chip pool owner: only someone present and able to act (same ghost-chip rule).
    // A foe who just left / lastKill / cleared encounter is never a Medicine ally.
    // This dying pad is tabletop-only; LitRPG / Story RPG do not offer Ask-<foe>-stabilise here.
    for (const name of stabiliseHelpers(state)) {
      out.push(`Ask ${name} to stabilise you`);
    }
    return capFightChips(out, limit);
  }
  const enc = state.activeEncounter;
  if (!enc || enc.hp <= 0 || enc.phase === 'pending') return null;
  if (state.roundCombat?.useMenu) return fightUseMenuChips(state);
  // Next-turn pad: refresh spent economy so Attack / Disengage are never an empty list.
  return collapseFightChips(legalFightActionsThisRound(stateForNextRoundFightPad(state)), limit);
}

/**
 * q73-DYING: the dying pad as typed chips (death save, potion, present-ally stabilise).
 * Callers check `isDying` first; one builder for engineChips and the scene pad owner.
 */
export function dyingPadChips(state: GameState): EngineChip[] {
  const out: EngineChip[] = [];
  const seen = new Set<string>();
  for (const raw of roundCombatChips(state) ?? []) {
    const label = raw.replace(/\s+/g, ' ').trim();
    if (!label) continue;
    const low = label.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    const stabilise = low.startsWith('ask ');
    const potion = low.startsWith('drink');
    const action = potion ? 'dying:potion' : stabilise ? `dying:stabilise:${low}` : 'dying:death-save';
    const check: CheckSpec | null = stabilise
      ? { kind: 'skill', ability: 'WIS', dc: 10, dcShown: true, adv: 'normal' }
      : null;
    out.push({
      label,
      action,
      kind: 'dying',
      check,
      // The label is the chip's sentence ("Ask <name> to stabilise you"), not an entity id.
      // The packet reads a chip's entityId as a target id, so the sentence failed missing-target.
      slotCategory: 'act',
    });
  }
  return out;
}
