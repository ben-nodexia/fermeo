import { useState, type FormEvent } from 'react';
import { CheckCircle } from '@phosphor-icons/react';
import {
  isFacebookAuthEnabled,
  isFirebaseConfigured,
  isNativeMobile,
  signInWithFacebookToken,
  signInWithGoogleToken,
} from '../adapters/firebase-auth';
import { apiRequest } from '../adapters/api-client';
import { ThinkingOrb } from './ThinkingOrb';

export interface AuthUser {
  id: string;
  farmId: string;
  farmSlug: string;
  farmName: string;
  email: string;
  displayName: string;
  role: 'admin' | 'employe' | 'lecteur';
  token: string;
  isSuperAdmin?: boolean;
  needsOnboarding?: boolean;
  isDemoMode?: boolean;
}

interface Props {
  detectedSlug: string | null;
  onAuthenticated: (user: AuthUser) => void;
}

const isDesktopTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function decodeDesktopPayload(b64url: string): AuthUser {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const bin = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as AuthUser;
}

function GoogleLogoSvg() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function AuthScreen({ detectedSlug, onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [farmName, setFarmName] = useState('');
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setError(null);

    if (isDesktopTauri) {
      setBusyLabel('Poursuivez la connexion Google dans votre navigateur…');
      try {
        const tauri = (window as unknown as {
          __TAURI_INTERNALS__?: { invoke: <T>(cmd: string) => Promise<T> };
        }).__TAURI_INTERNALS__;
        if (!tauri) throw new Error('Passerelle bureau indisponible.');
        const b64 = await tauri.invoke<string>('desktop_google_login');
        onAuthenticated(decodeDesktopPayload(b64));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'La connexion avec Google a échoué.');
      } finally {
        setBusyLabel(null);
      }
      return;
    }

    if (!isNativeMobile && detectedSlug) {
      setBusyLabel('Redirection vers la connexion Google…');
      window.location.href = `https://app.ferm-eo.cv/?tenant_return=${encodeURIComponent(detectedSlug)}`;
      return;
    }

    setBusyLabel('Connexion avec Google…');
    try {
      const { idToken } = await signInWithGoogleToken();
      const data = await apiRequest<{ token: string; session: AuthUser }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      onAuthenticated({ ...data.session, farmName: data.session.farmName || data.session.farmSlug, token: data.token });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La connexion avec Google a échoué.');
    } finally {
      setBusyLabel(null);
    }
  }

  async function handleFacebookLogin() {
    setError(null);
    setBusyLabel('Connexion avec Facebook…');
    try {
      const { idToken } = await signInWithFacebookToken();
      const data = await apiRequest<{ token: string; session: AuthUser }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      onAuthenticated({ ...data.session, farmName: data.session.farmName || data.session.farmSlug, token: data.token });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Connexion Facebook indisponible.');
    } finally {
      setBusyLabel(null);
    }
  }

  async function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || password.length < 6) {
      setError('Indiquez une adresse e-mail valide et un mot de passe d’au moins 6 caractères.');
      return;
    }
    setBusyLabel(mode === 'login' ? 'Ouverture de votre espace…' : 'Création de votre exploitation…');
    try {
      if (mode === 'login') {
        const data = await apiRequest<{ token: string; session: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password }),
        });
        onAuthenticated({ ...data.session, farmName: data.session.farmName || data.session.farmSlug, token: data.token });
      } else {
        const cleanSlug = (detectedSlug || farmName)
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `ferme-${Date.now().toString(36)}`;
        const data = await apiRequest<{ token: string; session: AuthUser }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ farmName: farmName.trim(), farmSlug: cleanSlug, email: email.trim(), password, displayName: displayName.trim() }),
        });
        onAuthenticated({ ...data.session, farmName: farmName.trim(), token: data.token });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Identifiants incorrects ou connexion impossible.');
    } finally {
      setBusyLabel(null);
    }
  }

  function enterWebDemo() {
    onAuthenticated({
      id: 'web-demo-user',
      farmId: 'farm-demo-local',
      farmSlug: detectedSlug || 'ferme-demo',
      farmName: 'Ferme de démonstration',
      email: email.trim() || 'demo@ferm-eo.cv',
      displayName: displayName.trim() || 'Visiteur',
      role: 'admin',
      token: 'local-offline-demo',
      isDemoMode: true,
    });
  }

  return (
    <main className="auth-layout">
      <aside className="auth-visual" style={{ backgroundImage: 'url(/hero-farm.jpg)' }}>
        <div className="auth-visual-scrim" />
        <div className="auth-visual-content stagger-item" style={{ ['--i' as string]: 0 }}>
          <div className="auth-brand-pill">
            <img src="/favicon.svg" alt="Ferméo" width={26} height={26} style={{ borderRadius: 7 }} />
            <span>Ferméo</span>
          </div>
          <h2>Votre ferme organisée, du terrain jusqu’au bureau.</h2>
          <p>
            Suivez vos ventes, vos dépenses, vos animaux, vos stocks et vos propres modules sur téléphone et ordinateur, même sans Internet.
          </p>
          <ul className="auth-highlights">
            <li><CheckCircle size={17} weight="fill" color="#56E048" /> Fonctionne hors ligne avec synchronisation automatique</li>
            <li><CheckCircle size={17} weight="fill" color="#56E048" /> Espace privé et sauvegardes automatiques chaque nuit</li>
            <li><CheckCircle size={17} weight="fill" color="#56E048" /> Devise au choix : USD, CDF, EUR, FCFA</li>
          </ul>
        </div>
      </aside>

      <section className="auth-panel">
        <div className="auth-card stagger-item" style={{ ['--i' as string]: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 22 }}>
            <img src="/favicon.svg" alt="Ferméo" width={42} height={42} style={{ borderRadius: 11 }} />
            <div>
              <h1 style={{ margin: 0, fontSize: 23 }}>
                {mode === 'login' ? 'Connexion' : 'Créer un compte'}
              </h1>
              <small style={{ color: 'var(--text-muted)' }}>
                {detectedSlug ? `Espace ${detectedSlug}` : 'Accédez à votre gestion de ferme'}
              </small>
            </div>
          </div>

          <button
            type="button"
            className="btn-google"
            disabled={Boolean(busyLabel) || !isFirebaseConfigured}
            onClick={handleGoogleLogin}
          >
            <GoogleLogoSvg />
            <span>Continuer avec Google</span>
          </button>

          {isFacebookAuthEnabled && (
            <button
              type="button"
              className="btn"
              style={{ width: '100%', marginTop: 10 }}
              disabled={Boolean(busyLabel)}
              onClick={handleFacebookLogin}
            >
              Continuer avec Facebook
            </button>
          )}

          <div className="auth-divider"><span>ou par e-mail</span></div>

          <form onSubmit={handleEmailSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            {mode === 'register' && (
              <>
                <input className="field-input" placeholder="Votre nom complet" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
                <input className="field-input" placeholder="Nom de votre ferme" value={farmName} onChange={(e) => setFarmName(e.target.value)} required />
              </>
            )}
            <input
              type="email"
              className={`field-input ${error ? 'shake-error' : ''}`}
              placeholder="Adresse e-mail"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              type="password"
              className={`field-input ${error ? 'shake-error' : ''}`}
              placeholder="Mot de passe"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            {error && <div role="alert" className="auth-error">{error}</div>}
            {busyLabel && <ThinkingOrb label={busyLabel} mode="connect" />}

            <button type="submit" className="btn btn-primary" style={{ marginTop: 4 }} disabled={Boolean(busyLabel)}>
              {mode === 'login' ? 'Se connecter' : 'Créer mon compte'}
            </button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ width: '100%' }}
              onClick={() => { setError(null); setMode(mode === 'login' ? 'register' : 'login'); }}
            >
              {mode === 'login' ? 'Nouveau sur Ferméo ? Créer un compte' : 'Déjà inscrit ? Se connecter'}
            </button>

            {!isNativeMobile && !isDesktopTauri && !detectedSlug && (
              <button
                type="button"
                className="btn-link-subtle"
                onClick={enterWebDemo}
              >
                Explorer la démonstration en ligne
              </button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
