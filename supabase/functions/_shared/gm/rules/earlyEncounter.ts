/**
 * Early hub / dungeon trash numbers for LitRPG and Story RPG.
 * Level-1 foes must spend real HP without turning the first fights into a coin-flip.
 * Tabletop keeps SRD 5.2 stat blocks; this table is the story-mode curve only.
 */
export function earlyTrashHp(level: number, role?: string): number {
  const lvl = Math.max(1, Math.floor(level || 1));
  if (role === 'boss') return 32 + lvl * 2;
  if (role === 'miniBoss') return 26 + lvl * 2;
  return 18 + lvl * 5;
}

export function earlyTrashAc(level: number): number {
  const lvl = Math.max(1, Math.floor(level || 1));
  return 12 + Math.min(3, lvl);
}

export function earlyTrashStrength(level: number): number {
  const lvl = Math.max(1, Math.floor(level || 1));
  return 13 + lvl;
}
