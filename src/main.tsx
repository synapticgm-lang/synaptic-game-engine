import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleOAuthProvider } from '@react-oauth/google';
import App from './App.tsx';
import './index.css';
// D-148: theme fonts are served by the app from the free @fontsource packages (OFL).
// Browsers download only the faces a page actually uses.
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/cinzel/latin-400.css';
import '@fontsource/cinzel/latin-600.css';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/cinzel-decorative/latin-700.css';
import '@fontsource/cormorant-garamond/latin-400.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/crimson-pro/latin-400.css';
import '@fontsource/crimson-pro/latin-600.css';
import '@fontsource/grenze-gotisch/latin-400.css';
import '@fontsource/grenze-gotisch/latin-600.css';
import '@fontsource/libre-baskerville/latin-400.css';
import '@fontsource/libre-baskerville/latin-400-italic.css';
import '@fontsource/libre-baskerville/latin-700.css';
import '@fontsource/medievalsharp/latin-400.css';
import '@fontsource/orbitron/latin-500.css';
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/special-elite/latin-400.css';
import '@fontsource/spectral/latin-400.css';
import '@fontsource/spectral/latin-600.css';
import '@fontsource/bangers/latin-400.css';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LegalPage } from './components/LegalPage';
import { CreditsPage } from './components/CreditsPage';
import { MapPreviewPage } from './components/MapPreviewPage';
import { isCreditsPath, legalPathToId } from './legal/legalDocs';
import { logger } from './game/logger';
import { bindForceLatestOnReturn, runForceLatestGate } from './game/forceLatest';
import { BUILD_STAMP } from './game/runManifest';
import { HUD_BUILD_STAMP } from './components/Hud';

const GOOGLE_CLIENT_ID_FALLBACK = '947440674973-8k1p2f3q4r5s6t7u8v9w0x1y2z3a4b5c.apps.googleusercontent.com';
const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID_FALLBACK;

logger.startConsoleCapture();
logger.info('app', 'Synaptic AI Game starting up');
logger.info('app', `Environment: ${import.meta.env.MODE}, Client ID present: ${!!clientId}`);

const runningStamps = { hud: HUD_BUILD_STAMP, build: BUILD_STAMP };

function mountApp() {
  const legalDocId = legalPathToId(window.location.pathname);
  const showCredits = isCreditsPath(window.location.pathname);
  const showMapPreview = new URLSearchParams(window.location.search).has('mapPreview');

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        {showMapPreview ? (
          <MapPreviewPage />
        ) : showCredits ? (
          <CreditsPage />
        ) : legalDocId ? (
          <LegalPage docId={legalDocId} />
        ) : (
          <GoogleOAuthProvider clientId={clientId}>
            <App />
          </GoogleOAuthProvider>
        )}
      </ErrorBoundary>
    </StrictMode>
  );
  bindForceLatestOnReturn(runningStamps);
}

void runForceLatestGate(runningStamps).then((reloading) => {
  if (reloading) return;
  mountApp();
});
