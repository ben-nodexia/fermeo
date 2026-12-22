import { useState } from 'react';
import { apiRequest } from '../adapters/api-client';
import { signInWithGoogleToken } from '../adapters/firebase-auth';
import type { AuthUser } from './AuthScreen';
import { ThinkingOrb } from './ThinkingOrb';

function encodePayload(user: AuthUser): string {
  const bytes = new TextEncoder().encode(JSON.stringify(user));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function TenantAuthBridge({ targetSlug }: { targetSlug: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const existing: AuthUser | null = (() => {
    try {
      const raw = localStorage.getItem('fermeo_session');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AuthUser;
      return parsed && !parsed.isDemoMode && parsed.token ? parsed : null;
    } catch {
      return null;
    }
  })();

  function returnToFarm(sessionUser: AuthUser) {
    const payload = encodePayload(sessionUser);
    window.location.replace(`https://${targetSlug}.ferm-eo.cv/#fermeo_auth=${payload}`);
  }

  async function loginWithGoogle() {
    setError(null);
    setBusy(true);
    try {
      const { idToken } = await signInWithGoogleToken();
      const data = await apiRequest<{ token: string; session: AuthUser }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      const fullUser: AuthUser = {
        ...data.session,
        farmName: data.session.farmName || data.session.farmSlug,
        token: data.token,
      };
      localStorage.setItem('fermeo_session', JSON.stringify(fullUser));
      returnToFarm(fullUser);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La connexion avec Google a échoué.');
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, background: '#122213' }}>
      <section className="auth-card" style={{ maxWidth: 440 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
          <img src="/favicon.svg" alt="Ferméo" width={42} height={42} style={{ borderRadius: 11 }} />
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Connexion sécurisée</h1>
            <small style={{ color: 'var(--text-muted)' }}>Espace {targetSlug}.ferm-eo.cv</small>
          </div>
        </div>

        {existing && (
          <div style={{ marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => returnToFarm(existing)}>
              Continuer en tant que {existing.displayName}
            </button>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>{existing.email}</div>
          </div>
        )}

        <button type="button" className="btn-google" disabled={busy} onClick={() => void loginWithGoogle()}>
          <span>{existing ? 'Utiliser un autre compte Google' : 'Continuer avec Google'}</span>
        </button>

        {busy && <div style={{ marginTop: 14 }}><ThinkingOrb label="Connexion Google en cours…" mode="connect" /></div>}
        {error && <div role="alert" className="auth-error" style={{ marginTop: 14 }}>{error}</div>}

        <div style={{ marginTop: 18, textAlign: 'center' }}>
          <a href={`https://${targetSlug}.ferm-eo.cv`} style={{ fontSize: 13, color: 'var(--text-muted)', textDecoration: 'none' }}>
            ← Retour sur {targetSlug}.ferm-eo.cv
          </a>
        </div>
      </section>
    </main>
  );
}
