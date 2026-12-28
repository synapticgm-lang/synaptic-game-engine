// @ts-nocheck
/**
 * Emblem stub. Azgaar charge art includes non-commercial and share-alike licences,
 * so this bundle keeps only the generation hooks states, burgs, cultures, and provinces call.
 */
import type { Emblem, HeraldicEmblem } from '@azgaar/types/emblems';

const shields = {
  types: { heater: 1 },
  heater: ['heater'],
};

class EmblemGenerator {
  shape = 'heater';
  emblemShape = 'heater';
  shields = shields;

  generate(
    _parentEmblem: Emblem | null | undefined,
    _kinship: number | null,
    _dominion: number | null,
    _type?: string
  ): HeraldicEmblem {
    return { t1: 'azure', shield: 'heater' };
  }

  getShield(_culture: number, _state?: number, _emblemShape = this.emblemShape): string {
    return 'heater';
  }
}

export const Emblems = new EmblemGenerator();
