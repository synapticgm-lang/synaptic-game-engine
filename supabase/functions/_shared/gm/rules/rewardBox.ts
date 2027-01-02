/** Reward boxes are told apart by id, never by name. Shared by the box rules and the settled turn record. */
import type { Item } from '../types.ts';

export const REWARD_BOX_ID = 'reward-box:';

export function isRewardBox(item: Pick<Item, 'id'> | null | undefined): boolean {
  return !!item?.id?.startsWith(REWARD_BOX_ID);
}
