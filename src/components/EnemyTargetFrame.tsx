import { Skull } from 'lucide-react';
import type { ActiveEncounter, RoundFoeState } from '@/game/types';

interface Props {
  encounter: ActiveEncounter;
  /** When a tabletop round fight has several foes, show each living foe's HP. */
  foes?: RoundFoeState[] | null;
}

type Row = { key: string; name: string; hp: number; maxHp: number; level: number; armorClass: number };

function rowsFor(encounter: ActiveEncounter, foes?: RoundFoeState[] | null): Row[] {
  const live = (foes ?? []).filter((f) => f.hp > 0);
  if (live.length > 1) {
    return live.map((f) => ({
      key: f.id,
      name: f.name,
      hp: f.hp,
      maxHp: f.maxHp,
      level: encounter.level,
      armorClass: encounter.armorClass,
    }));
  }
  if (live.length === 1) {
    const f = live[0]!;
    return [{
      key: f.id,
      name: f.name,
      hp: f.hp,
      maxHp: f.maxHp,
      level: encounter.level,
      armorClass: encounter.armorClass,
    }];
  }
  return [{
    key: 'encounter',
    name: encounter.name,
    hp: encounter.hp,
    maxHp: encounter.maxHp,
    level: encounter.level,
    armorClass: encounter.armorClass,
  }];
}

function FoeBar({ row }: { row: Row }) {
  const hpPct = Math.max(0, Math.min(100, (row.hp / Math.max(1, row.maxHp)) * 100));
  const isLow = hpPct <= 25;

  return (
    <div className="flex w-full items-center gap-3 rounded-lg border border-red-900/40 bg-slate-950/80 px-3 py-2 backdrop-blur-sm">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-red-800/50 bg-red-950/40">
        <Skull size={16} className={isLow ? 'text-red-400' : 'text-red-500/80'} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-medium text-red-200">{row.name}</span>
          <span className="shrink-0 text-xs text-slate-500">Lv {row.level}</span>
        </div>
        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-500 ${isLow ? 'bg-red-500' : 'bg-red-600/80'}`}
            style={{ width: `${hpPct}%` }}
          />
        </div>
        <div className="mt-0.5 flex justify-between text-[10px] text-slate-500">
          <span>HP {row.hp}/{row.maxHp}</span>
          <span>AC {row.armorClass}</span>
        </div>
      </div>
    </div>
  );
}

export function EnemyTargetFrame({ encounter, foes }: Props) {
  const rows = rowsFor(encounter, foes);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-2" data-testid="enemy-target-frame">
      {rows.map((row) => (
        <FoeBar key={row.key} row={row} />
      ))}
    </div>
  );
}
