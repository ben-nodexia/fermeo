import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/fraunces/index.css';
import '@fontsource-variable/manrope/index.css';
import './styles/tokens.css';
import { isAdminPortalHost } from './adapters/platform';
import { registerWebServiceWorker } from './adapters/notifications';
import { AdminPortal } from './components/AdminPortal';
import type { AuthUser } from './components/AuthScreen';
import { DesktopAuthBridge } from './components/DesktopAuthBridge';
import { TenantAuthBridge } from './components/TenantAuthBridge';
import App from './App';

function consumeIncomingAuthHash() {
  if (typeof window === 'undefined') return;
  const hash = window.location.hash || '';
  if (!hash.startsWith('#fermeo_auth=')) return;
  try {
    const raw = hash.slice('#fermeo_auth='.length);
    const pad = '='.repeat((4 - (raw.length % 4)) % 4);
    const bin = atob((raw + pad).replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as AuthUser;
    if (parsed && parsed.token && parsed.farmId) {
      localStorage.setItem('fermeo_session', JSON.stringify(parsed));
    }
  } catch {
    // Ignore un hash invalide
  } finally {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

function getDesktopCallbackPort(): number | null {
  if (typeof window === 'undefined' || '__TAURI_INTERNALS__' in window) return null;
  const raw = new URLSearchParams(window.location.search).get('desktop_port');
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1024 && n <= 65535 ? n : null;
}

function getTenantReturnSlug(): string | null {
  if (typeof window === 'undefined' || '__TAURI_INTERNALS__' in window) return null;
  const raw = (new URLSearchParams(window.location.search).get('tenant_return') || '').trim().toLowerCase();
  if (!raw || !/^[a-z0-9-]+$/.test(raw)) return null;
  if (['www', 'app', 'api', 'admin', 'mail', 'cdn'].includes(raw)) return null;
  return raw;
}

consumeIncomingAuthHash();
void registerWebServiceWorker();
const desktopPort = getDesktopCallbackPort();
const tenantReturn = getTenantReturnSlug();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {desktopPort ? (
      <DesktopAuthBridge port={desktopPort} />
    ) : tenantReturn ? (
      <TenantAuthBridge targetSlug={tenantReturn} />
    ) : isAdminPortalHost() ? (
      <AdminPortal />
    ) : (
      <App />
    )}
  </StrictMode>
);
