import { useCallback, useEffect, useState } from 'react';
import {
  applyPwaUpdate,
  isPwaUpdateAvailable,
  subscribePwaUpdate,
} from './registerSw';

export type PwaUpdateState = {
  updateAvailable: boolean;
  applyUpdate: () => boolean;
};

/**
 * Players are not reloaded mid-turn. The UI may call `applyUpdate` when idle.
 * This hook does not paint chrome — wire it from a later UI change if needed.
 */
export function usePwaUpdate(): PwaUpdateState {
  const [updateAvailable, setUpdateAvailable] = useState(() => isPwaUpdateAvailable());

  useEffect(() => {
    setUpdateAvailable(isPwaUpdateAvailable());
    return subscribePwaUpdate(() => {
      setUpdateAvailable(true);
    });
  }, []);

  const applyUpdate = useCallback(() => applyPwaUpdate(), []);

  return { updateAvailable, applyUpdate };
}
