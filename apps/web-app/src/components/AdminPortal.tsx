import { useEffect, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { ArrowSquareOut, ShieldCheck, SignOut } from '@phosphor-icons/react';
import { apiRequest } from '../adapters/api-client';
import { isFirebaseConfigured, signInWithGoogleToken, signOutFirebase } from '../adapters/firebase-auth';
import type { AuthUser } from './AuthScreen';
import { SuperAdminView } from './SupportAndAdminView';
import { ThinkingOrb } from './ThinkingOrb';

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

/**
 * Portail d'administration dédié : https://admin.ferm-eo.cv
 * Connexion Google uniquement, accès strictement réservé aux comptes SUPER_ADMIN_EMAILS.
 */
export function AdminPortal() {
  const [adminUser, setAdminUser] = useState<AuthUser | null>(() => {
    try {
      const raw = localStorage.getItem('fermeo_admin_session');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AuthUser;
      return parsed.isSuperAdmin ? parsed : null;
    } catch {
      return null;
    }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Admin Ferméo — Console Nodexia';
    document.documentElement.setAttribute('data-theme', 'dark');
  }, []);

  async function handleAdminGoogleSignIn() {
    setError(null);
    setBusy(true);
    try {
      const { idToken } = await signInWithGoogleToken();
      const data = await apiRequest<{ token: string; session: AuthUser }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });

      if (!data.session.isSuperAdmin) {
        await signOutFirebase();
        setError(`Accès refusé pour ${data.session.email}. Ce portail est strictement réservé aux administrateurs Ferméo / Nodexia.`);
        return;
      }

      const nextAdmin: AuthUser = { ...data.session, token: data.token };
      localStorage.setItem('fermeo_admin_session', JSON.stringify(nextAdmin));
      setAdminUser(nextAdmin);
      toast.success(`Bienvenue dans l’administration Ferméo, ${nextAdmin.displayName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de la connexion Google.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminLogout() {
    await signOutFirebase();
    localStorage.removeItem('fermeo_admin_session');
    setAdminUser(null);
    toast.info('Session administrateur fermée.');
  }

  if (!adminUser) {
    return (
      <>
        <Toaster position="bottom-right" richColors closeButton theme="dark" />
        <main
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            background: 'radial-gradient(circle at 20% 20%, #1B361D 0%, #122213 55%, #0A140B 100%)',
          }}
        >
          <section className="auth-card" style={{ maxWidth: 440, borderColor: 'rgba(86, 224, 72, 0.25)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
              <img src="/favicon.svg" alt="Ferméo" width={44} height={44} style={{ borderRadius: 12 }} />
              <div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 700, color: '#56E048', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                  <ShieldCheck size={14} weight="fill" />
                  <span>admin.ferm-eo.cv</span>
                </div>
                <h1 style={{ margin: '2px 0 0', fontSize: 23 }}>Console Nodexia</h1>
              </div>
            </div>

            <p style={{ margin: '0 0 22px', fontSize: 14, color: 'var(--text-muted)' }}>
              Espace privé de gestion des fermes clientes, des comptes utilisateurs et de la messagerie e-mail Ferméo.
            </p>

            <button
              type="button"
              className="btn-google"
              disabled={busy || !isFirebaseConfigured}
              onClick={() => void handleAdminGoogleSignIn()}
            >
              <GoogleLogoSvg />
              <span>Connexion administrateur avec Google</span>
            </button>

            {busy && <div style={{ marginTop: 14 }}><ThinkingOrb label="Vérification des droits administrateur…" mode="connect" /></div>}
            {error && <div role="alert" className="auth-error" style={{ marginTop: 14 }}>{error}</div>}

            <div style={{ marginTop: 22, paddingTop: 16, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--text-muted)' }}>
              <a href="https://ferm-eo.cv" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>← Retour sur ferm-eo.cv</a>
              <a href="https://nodexia.cv" target="_blank" rel="noopener noreferrer" style={{ color: '#56E048', textDecoration: 'none', fontWeight: 600 }}>nodexia.cv</a>
            </div>
          </section>
        </main>
      </>
    );
  }

  return (
    <>
      <Toaster position="bottom-right" richColors closeButton theme="dark" />
      <div style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)' }}>
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 50,
            background: 'rgba(13, 26, 14, 0.92)',
            backdropFilter: 'blur(16px)',
            borderBottom: '1px solid var(--border)',
            padding: '14px 24px',
          }}
        >
          <div style={{ maxWidth: 1240, margin: '0 auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <img src="/favicon.svg" alt="Ferméo" width={36} height={36} style={{ borderRadius: 10 }} />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontFamily: 'var(--font-display)', fontSize: 19 }}>Ferméo Admin</strong>
                  <span className="pill-badge" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>admin.ferm-eo.cv</span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Connecté : {adminUser.email}</div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <a href="https://ferm-eo.cv" target="_blank" rel="noopener noreferrer" className="btn btn-sm" style={{ textDecoration: 'none' }}>
                <span>Site public</span>
                <ArrowSquareOut size={15} />
              </a>
              <a href="https://app.ferm-eo.cv" target="_blank" rel="noopener noreferrer" className="btn btn-sm" style={{ textDecoration: 'none' }}>
                <span>App Ferme</span>
                <ArrowSquareOut size={15} />
              </a>
              <button type="button" className="btn btn-sm" onClick={() => void handleAdminLogout()} style={{ color: 'var(--danger-text)' }}>
                <SignOut size={15} />
                <span>Déconnexion</span>
              </button>
            </div>
          </div>
        </header>

        <main style={{ maxWidth: 1240, margin: '0 auto', padding: '26px 20px 60px' }}>
          <SuperAdminView user={adminUser} />
        </main>
      </div>
    </>
  );
}
