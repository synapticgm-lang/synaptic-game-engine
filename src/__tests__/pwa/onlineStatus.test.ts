import { describe, expect, it } from 'vitest';
import {
  OFFLINE_BANNER_COPY,
  ONLINE_BANNER_COPY,
  gentleHaptic,
  readOnlineStatus,
} from '../../pwa/mobileResilience';
import { canOfferInstall, isStandaloneDisplay, resetInstallPromptForTests } from '../../pwa/installPrompt';
import { shouldRegisterServiceWorker } from '../../pwa/registerSw';

describe('PWA online status and install helpers', () => {
  it('uses UK English offline and online banner copy', () => {
    expect(readOnlineStatus(false)).toEqual({ online: false, message: OFFLINE_BANNER_COPY });
    expect(OFFLINE_BANNER_COPY).toMatch(/offline/i);
    expect(OFFLINE_BANNER_COPY).toMatch(/save stays on this device/i);
    expect(ONLINE_BANNER_COPY).toBe('You are back online.');
    expect(readOnlineStatus(true).online).toBe(true);
  });

  it('guards haptic feedback when vibrate is missing', () => {
    expect(gentleHaptic(10)).toBe(false);
  });

  it('does not offer install before the browser event, and skips standalone', () => {
    resetInstallPromptForTests();
    expect(canOfferInstall()).toBe(false);
    expect(isStandaloneDisplay()).toBe(false);
  });

  it('registers the worker in production, and in dev only with ?pwa=1', () => {
    expect(shouldRegisterServiceWorker({ supported: true, prod: true, search: '' })).toBe(true);
    expect(shouldRegisterServiceWorker({ supported: true, prod: false, search: '' })).toBe(false);
    expect(shouldRegisterServiceWorker({ supported: true, prod: false, search: '?pwa=1' })).toBe(true);
    expect(shouldRegisterServiceWorker({ supported: false, prod: true, search: '' })).toBe(false);
  });
});
