import { useCallback, useEffect, useState } from 'react';
import {
  canOfferInstall,
  isStandaloneDisplay,
  promptInstall,
  subscribeInstallAvailability,
} from './installPrompt';

export type InstallPromptState = {
  canInstall: boolean;
  isStandalone: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
};

export function useInstallPrompt(): InstallPromptState {
  const [canInstall, setCanInstall] = useState(() => canOfferInstall());
  const [standalone, setStandalone] = useState(() => isStandaloneDisplay());

  useEffect(() => {
    setCanInstall(canOfferInstall());
    setStandalone(isStandaloneDisplay());
    return subscribeInstallAvailability(() => {
      setCanInstall(canOfferInstall());
      setStandalone(isStandaloneDisplay());
    });
  }, []);

  const prompt = useCallback(() => promptInstall(), []);

  return { canInstall, isStandalone: standalone, promptInstall: prompt };
}
