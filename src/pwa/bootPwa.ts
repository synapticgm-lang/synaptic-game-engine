import { bindInstallPromptCapture } from './installPrompt';
import { bootMobileResilience } from './mobileResilience';
import { registerServiceWorker } from './registerSw';

let booted = false;

/** Start PWA registration, install-prompt capture, and mobile recovery. */
export async function bootPwa(): Promise<void> {
  if (booted || typeof window === 'undefined') return;
  booted = true;
  bindInstallPromptCapture();
  await bootMobileResilience();
  void registerServiceWorker();
}

export function resetPwaBootForTests(): void {
  booted = false;
}
