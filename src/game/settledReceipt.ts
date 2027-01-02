/** The plain record of what a turn already settled. Shown when the writer left nothing to publish. */
import type { GameState } from './types';

function gainedItems(before: GameState, after: GameState): string[] {
  const held = new Map<string, number>();
  for (const item of before.inventory ?? []) held.set(item.name, (held.get(item.name) ?? 0) + (item.quantity ?? 1));
  const now = new Map<string, number>();
  for (const item of after.inventory ?? []) now.set(item.name, (now.get(item.name) ?? 0) + (item.quantity ?? 1));
  return [...now].filter(([name, count]) => count > (held.get(name) ?? 0)).map(([name]) => name);
}

/**
 * One sentence per lasting change between the start of the turn and now, leaving out what `page` already says.
 * Empty when the turn settled nothing, which is the only time a failed writer page may roll the turn back.
 */
export function settledChangeReceipt(before: GameState, after: GameState, page = ''): string {
  const actor = (after.character?.name ?? 'Jax').trim() || 'Jax';
  const facts: string[] = [];
  const fight = after.sceneFacts?.lastKill;
  if (fight && fight.turn === (after.turn ?? 0) && fight !== before.sceneFacts?.lastKill) {
    const verb = { victory: 'won the fight against', defeat: 'lost the fight against', escape: 'got away from' }[fight.outcome];
    facts.push(`${actor} ${verb} ${fight.name}.`);
  }
  const hp = (after.character?.hp ?? 0) - (before.character?.hp ?? 0);
  if (hp < 0) facts.push(`${actor} was hurt.`);
  if (hp > 0) facts.push(`${actor} recovered some health.`);
  if ((after.character?.mp ?? 0) < (before.character?.mp ?? 0)) facts.push(`${actor} spent some mana.`);
  const items = gainedItems(before, after).filter((name) => !page.toLowerCase().includes(name.toLowerCase()));
  if (items.length) facts.push(`${actor} took ${items.join(', ')}.`);
  const gold = (after.gold ?? 0) - (before.gold ?? 0);
  if (gold) facts.push(`${actor} ${gold > 0 ? 'gained' : 'paid'} ${Math.abs(gold)} gold.`);
  const level = after.character?.level ?? 1;
  if (level > (before.character?.level ?? 1)) facts.push(`${actor} reached level ${level}.`);
  else if ((after.character?.xp ?? 0) > (before.character?.xp ?? 0)) facts.push(`${actor} gained experience.`);
  if (after.currentLocation && after.currentLocation !== before.currentLocation) facts.push(`${actor} came to ${after.currentLocation}.`);
  else if (after.journey && (after.journey.legsDone ?? 0) > (before.journey?.legsDone ?? 0)) facts.push(`${actor} travelled further along the road to ${after.journey.to}.`);
  return facts.filter((fact) => !page.includes(fact)).join(' ');
}
