import type { Item } from '@/game/types';
import type { DerivedSheet } from '@/game/tabletop/characterBuild';
import { ABILITY_KEYS, abilityMod, fmtMod } from '@/game/tabletop/characterBuild';
import { WORN_DISPLAY_SLOTS, wornGearInSlot, wornSlotLabel } from '@/game/wornGearDisplay';

const ABILITY_NAME: Record<string, string> = {
  STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma',
};

const SHIELD_LABELS = new Set(['Armor Class', 'Hit Points', 'Initiative']);

/**
 * One character sheet laid out like an open 5e-style sheet (SRD 5.2.1 fields, CC-BY-4.0): abilities with saves down
 * the side, the combat strip, skills, then features. Every number comes from the engine's `DerivedSheet`; the
 * equipped theme styles every box. Used by the builder page, saved sheets and the in-game Tabletop Sheet tab.
 */
export function TabletopSheetLayout({
  name,
  sheet,
  hp,
  hpMethod,
  kit,
  inventory,
  concentration,
  footer,
}: {
  name: string;
  sheet: DerivedSheet;
  /** Current HP in play; omitted before play (shows max). */
  hp?: number;
  hpMethod?: 'fixed' | 'roll';
  kit?: string[];
  /** When set, worn gear lines use the one display mapper (Body → Chest). */
  inventory?: Item[];
  concentration?: string | null;
  footer?: React.ReactNode;
}) {
  const wornLines =
    inventory != null
      ? WORN_DISPLAY_SLOTS.map((slot) => {
          const item = wornGearInSlot(inventory, slot);
          return item ? `${wornSlotLabel(slot)}: ${item.name}` : null;
        }).filter((line): line is string => !!line)
      : [];
  const liveHp = hp ?? sheet.maxHp;
  const hpPct = sheet.maxHp > 0 ? Math.min(100, Math.max(0, (liveHp / sheet.maxHp) * 100)) : 0;
  return (
    <div className="space-y-3 text-sm" data-testid="tabletop-sheet-layout">
      <div className="sgm-sheet-box-strong flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2">
        <div className="sgm-info-heading text-base font-bold">{name}</div>
        <div className="sgm-sheet-label text-xs">{sheet.title}</div>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {ABILITY_KEYS.map((k) => {
          const save = sheet.saves.find((s) => s.key === k)!;
          return (
            <div key={k} className="sgm-sheet-box sgm-sheet-ability flex flex-col items-center px-1 py-2 text-center" data-testid={`sheet-ability-${k}`}>
              <span className="sgm-sheet-label text-[9px] uppercase tracking-wider">{ABILITY_NAME[k]}</span>
              <span className="sgm-sheet-mod font-mono text-lg font-black leading-tight">{fmtMod(abilityMod(sheet.scores[k]))}</span>
              <span className="sgm-sheet-value font-mono text-xs">{sheet.scores[k]}</span>
              <span className={`mt-1 font-mono text-[10px] ${save.proficient ? 'sgm-sheet-prof' : 'sgm-sheet-label'}`} title="Saving throw">
                <span className={save.proficient ? 'sgm-sheet-pip sgm-sheet-pip-on' : 'sgm-sheet-pip'} aria-hidden>
                  {save.proficient ? '●' : '○'}
                </span>
                {' '}save {fmtMod(save.total)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <Stat label="Armor Class" value={String(sheet.ac)} title={sheet.acFrom} />
        <Stat label="Hit Points" value={hp != null ? `${hp}/${sheet.maxHp}` : String(sheet.maxHp)} title={sheet.hpLine} />
        <Stat label="Initiative" value={fmtMod(sheet.initiative)} />
        <Stat label="Speed" value={`${sheet.speed} ft`} />
        <Stat label="Proficiency" value={fmtMod(sheet.pb)} />
        <Stat label="Passive Perc." value={String(sheet.passivePerception)} />
      </div>
      {hp != null && (
        <div
          className="sgm-sheet-bar"
          data-testid="sheet-hp-bar"
          role="meter"
          aria-label="Hit points"
          aria-valuemin={0}
          aria-valuemax={sheet.maxHp}
          aria-valuenow={liveHp}
        >
          <div className="sgm-sheet-bar-fill" style={{ width: `${hpPct}%` }} />
        </div>
      )}
      <p className="sgm-sheet-label text-[11px]">
        HP {sheet.hpLine}{hpMethod ? ` · ${hpMethod === 'roll' ? 'rolled' : 'fixed'} HP at each new level` : ''} · Hit Die d{sheet.hitDie} · {sheet.size}
        {sheet.darkvision ? ` · Darkvision ${sheet.darkvision} ft` : ''}
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sgm-sheet-box px-3 py-2">
          <h4 className="sgm-info-heading mb-1 text-xs uppercase tracking-wider">Skills</h4>
          <ul className="space-y-0.5 text-xs">
            {sheet.skills.map((s) => (
              <li key={s.skill} className="flex justify-between">
                <span className={s.proficient ? 'sgm-sheet-value' : 'sgm-sheet-label'}>
                  <span className={s.expertise || s.proficient ? 'sgm-sheet-pip sgm-sheet-pip-on' : 'sgm-sheet-pip'} aria-hidden>
                    {s.expertise ? '◆' : s.proficient ? '●' : '○'}
                  </span>
                  {' '}{s.skill}
                </span>
                <span className={`font-mono ${s.proficient ? 'sgm-sheet-prof' : 'sgm-sheet-label'}`}>{fmtMod(s.total)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-2 text-xs">
          <Block title="Class features" lines={sheet.features} />
          {sheet.masteries && <Block title="Weapon Mastery" lines={sheet.masteries.map((m) => `${m.weapon} (${m.mastery})`)} />}
          <Block title="Origin feat" lines={sheet.originFeats} />
          <Block title="Species traits" lines={sheet.traits} />
          <Block title="Languages" lines={[sheet.languages.join(', ')]} />
          {kit && kit.length > 0 && <Block title="Equipment" lines={[kit.join(', ')]} />}
          {wornLines.length > 0 && <Block title="Worn" lines={wornLines} />}
        </div>
      </div>

      {sheet.spellcasting && (
        <div className="sgm-sheet-box space-y-1 px-3 py-2 text-xs" data-testid="sheet-spellcasting">
          <h4 className="sgm-info-heading text-xs uppercase tracking-wider">Spellcasting ({sheet.spellcasting.ability})</h4>
          <p>Spell save DC <b className="sgm-sheet-prof">{sheet.spellcasting.dc}</b> · Spell attack <b className="sgm-sheet-prof">{fmtMod(sheet.spellcasting.attack)}</b></p>
          <div className="space-y-1" data-testid="sheet-spell-slots">
            {sheet.spellcasting.slots.map((s) => {
              const pct = s.total > 0 ? Math.min(100, Math.max(0, (s.left / s.total) * 100)) : 0;
              return (
                <div key={s.level} className="sgm-sheet-slot">
                  <span className="sgm-sheet-label">Level {s.level}</span>
                  <div className="sgm-sheet-bar" role="meter" aria-label={`Level ${s.level} spell slots`} aria-valuemin={0} aria-valuemax={s.total} aria-valuenow={s.left}>
                    <div className="sgm-sheet-bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="sgm-sheet-value font-mono">{s.left}/{s.total}</span>
                </div>
              );
            })}
          </div>
          <p><span className="sgm-sheet-label">Slots: </span>{sheet.spellcasting.slots.map((s) => `level ${s.level} ${s.left}/${s.total}`).join(' · ')}</p>
          <p><span className="sgm-sheet-label">Cantrips: </span>{sheet.spellcasting.cantrips.join(', ')}</p>
          <p><span className="sgm-sheet-label">Prepared: </span>{sheet.spellcasting.prepared.join(', ')}</p>
          {sheet.spellcasting.spellbook.length > 0 && <p><span className="sgm-sheet-label">Spellbook: </span>{sheet.spellcasting.spellbook.join(', ')}</p>}
          {concentration && <p><span className="sgm-sheet-label">Concentrating on: </span>{concentration}</p>}
        </div>
      )}

      {footer}
      <p className="sgm-sheet-label text-[10px]">Rules from the System Reference Document 5.2.1, CC-BY-4.0.</p>
    </div>
  );
}

function Stat({ label, value, title }: { label: string; value: string; title?: string }) {
  const shield = SHIELD_LABELS.has(label);
  return (
    <div
      className={`sgm-sheet-box flex flex-col items-center px-1 py-1.5 text-center ${shield ? 'sgm-sheet-shield' : ''}`}
      title={title}
      data-testid={shield ? `sheet-shield-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined}
    >
      <span className="sgm-sheet-value font-mono text-base font-bold">{value}</span>
      <span className="sgm-sheet-label text-[9px] uppercase tracking-wider">{label}</span>
    </div>
  );
}

function Block({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length || lines.every((l) => !l)) return null;
  return (
    <div className="sgm-sheet-box px-3 py-1.5">
      <span className="sgm-sheet-label text-[10px] uppercase tracking-wider">{title}: </span>
      <span className="sgm-sheet-value">{lines.join('; ')}</span>
    </div>
  );
}
