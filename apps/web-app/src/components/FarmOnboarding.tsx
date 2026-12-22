import { useState, type FormEvent } from 'react';
import { ArrowRight, Buildings, UsersThree } from '@phosphor-icons/react';
import { toast } from 'sonner';
import type { CurrencyConfig } from '@fermeo/core';
import { apiRequest } from '../adapters/api-client';
import type { AuthUser } from './AuthScreen';
import { ThinkingOrb } from './ThinkingOrb';

interface Props {
  user: AuthUser;
  currencies: CurrencyConfig[];
  onComplete: (nextUser: AuthUser, selectedCurrency: CurrencyConfig) => void;
}

export function FarmOnboarding({ user, currencies, onComplete }: Props) {
  const [choice, setChoice] = useState<'create' | 'join'>('create');
  const [farmName, setFarmName] = useState('');
  const [currency, setCurrency] = useState<CurrencyConfig>(currencies[0]);
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (choice === 'create') {
        if (farmName.trim().length < 2) {
          toast.error('Indiquez le nom de votre ferme.');
          setBusy(false);
          return;
        }
        const res = await apiRequest<{ token: string; session: AuthUser }>(
          '/api/protected/farm/onboarding',
          {
            method: 'POST',
            body: JSON.stringify({
              farmName: farmName.trim(),
              currencyCode: currency.code,
              currencySymbol: currency.symbol,
            }),
          },
          user.token
        );
        toast.success(`Ferme « ${farmName.trim()} » configurée.`);
        onComplete({ ...res.session, token: res.token, needsOnboarding: false }, currency);
      } else {
        if (inviteCode.trim().length < 4) {
          toast.error('Saisissez le code d’invitation reçu.');
          setBusy(false);
          return;
        }
        const res = await apiRequest<{ token: string; session: AuthUser }>(
          '/api/protected/farm/join',
          {
            method: 'POST',
            body: JSON.stringify({ inviteCode: inviteCode.trim().toUpperCase() }),
          },
          user.token
        );
        toast.success(`Vous avez rejoint ${res.session.farmName}.`);
        onComplete({ ...res.session, token: res.token, needsOnboarding: false }, currency);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Impossible de finaliser la configuration.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-panel" style={{ minHeight: '100vh' }}>
      <section className="auth-card" style={{ maxWidth: 480 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
          <img src="/favicon.svg" alt="Ferméo" width={40} height={40} style={{ borderRadius: 11 }} />
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Bienvenue, {user.displayName}</h1>
            <small style={{ color: 'var(--text-muted)' }}>Dernière étape avant d’ouvrir votre tableau de bord</small>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 18 }}>
          <button
            type="button"
            className={`btn btn-sm ${choice === 'create' ? 'btn-primary' : ''}`}
            style={{ minHeight: 48 }}
            onClick={() => setChoice('create')}
          >
            <Buildings size={18} weight="duotone" />
            <span>Créer ma ferme</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${choice === 'join' ? 'btn-primary' : ''}`}
            style={{ minHeight: 48 }}
            onClick={() => setChoice('join')}
          >
            <UsersThree size={18} weight="duotone" />
            <span>Rejoindre une ferme</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {choice === 'create' ? (
            <>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Quel est le nom de votre ferme ?
                </label>
                <input
                  className="field-input"
                  placeholder="Ex : Ferme du Kivu, Élevage Espoir…"
                  value={farmName}
                  onChange={(e) => setFarmName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                  Devise principale
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {currencies.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      className={`btn btn-sm ${currency.code === c.code ? 'btn-primary' : ''}`}
                      onClick={() => setCurrency(c)}
                    >
                      {c.code} ({c.symbol})
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                Code d’invitation fourni par le gérant
              </label>
              <input
                className="field-input mono-num"
                placeholder="Ex : FRM-A4K92"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                required
              />
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 6 }}>
                Vous accéderez directement aux données de cette ferme avec le rôle attribué par son administrateur.
              </div>
            </div>
          )}

          {busy && <ThinkingOrb label="Préparation de votre espace…" mode="save" />}

          <button type="submit" className="btn btn-primary" disabled={busy}>
            <span>{choice === 'create' ? 'Ouvrir ma ferme' : 'Rejoindre cette ferme'}</span>
            <ArrowRight size={17} weight="bold" />
          </button>
        </form>
      </section>
    </main>
  );
}
