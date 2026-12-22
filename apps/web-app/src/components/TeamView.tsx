import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { PaperPlaneTilt, UsersThree } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { apiRequest } from '../adapters/api-client';
import type { AuthUser } from './AuthScreen';
import { CopyButton } from './CopyButton';
import { ThinkingOrb } from './ThinkingOrb';

interface MemberRow {
  id: string;
  email: string;
  display_name: string;
  role: 'admin' | 'employe' | 'lecteur';
  created_at: string;
}

interface InviteRow {
  id: string;
  email: string;
  role: 'admin' | 'employe' | 'lecteur';
  invite_code: string;
  status: string;
  created_at: string;
}

export function TeamView({ user }: { user: AuthUser }) {
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [invitations, setInvitations] = useState<InviteRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'employe' | 'lecteur'>('employe');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (user.isDemoMode) return;
    setLoading(true);
    try {
      const data = await apiRequest<{ members: MemberRow[]; invitations: InviteRow[] }>('/api/protected/farm/members', { method: 'GET' }, user.token);
      setMembers(data.members);
      setInvitations(data.invitations);
    } catch {
      // Hors ligne : affichage silencieux
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  async function handleInvite(e: FormEvent) {
    e.preventDefault();
    if (user.isDemoMode) { toast.info('Créez un vrai compte pour inviter votre équipe.'); return; }
    if (!email.trim()) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ inviteCode: string; emailSent: boolean }>(
        '/api/protected/farm/invite',
        { method: 'POST', body: JSON.stringify({ email: email.trim(), role }) },
        user.token
      );
      toast.success(
        res.emailSent
          ? `Invitation envoyée par e-mail (code ${res.inviteCode}).`
          : `Code d’invitation créé : ${res.inviteCode}. Partagez-le à votre collaborateur.`
      );
      setEmail('');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur lors de l’invitation.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRoleChange(userId: string, nextRole: 'admin' | 'employe' | 'lecteur') {
    try {
      await apiRequest(`/api/protected/farm/members/${userId}/role`, { method: 'PUT', body: JSON.stringify({ role: nextRole }) }, user.token);
      toast.success('Rôle mis à jour.');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Modification impossible.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <UsersThree size={21} weight="duotone" style={{ color: 'var(--accent)' }} />
          <div>
            <h2 style={{ margin: 0, fontSize: 17 }}>Inviter un collaborateur sur « {user.farmName} »</h2>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Plusieurs comptes peuvent gérer la même ferme ensemble avec des droits adaptés.
            </div>
          </div>
        </div>

        <form onSubmit={handleInvite} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <input className="field-input" type="email" placeholder="E-mail du collaborateur" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <select className="field-input" value={role} onChange={(e) => setRole(e.target.value as 'admin' | 'employe' | 'lecteur')}>
            <option value="employe">Employé (saisie quotidienne)</option>
            <option value="admin">Administrateur (accès complet)</option>
            <option value="lecteur">Lecteur (consultation seule)</option>
          </select>
          <button type="submit" className="btn btn-primary" disabled={busy || user.role !== 'admin'}>
            <PaperPlaneTilt size={16} weight="bold" />
            <span>Inviter</span>
          </button>
        </form>
        {loading && <ThinkingOrb label="Chargement de l’équipe…" mode="search" />}
      </section>

      <section className="card">
        <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Membres actifs ({members.length || 1})</h3>
        <div className="tbl-wrap">
          <table className="data-tbl">
            <thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th></tr></thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.display_name}</strong></td>
                  <td>{m.email}</td>
                  <td>
                    {user.role === 'admin' && m.id !== user.id ? (
                      <select
                        className="field-input"
                        style={{ minHeight: 34, width: 'auto' }}
                        value={m.role}
                        onChange={(e) => void handleRoleChange(m.id, e.target.value as 'admin' | 'employe' | 'lecteur')}
                      >
                        <option value="admin">Administrateur</option>
                        <option value="employe">Employé</option>
                        <option value="lecteur">Lecteur</option>
                      </select>
                    ) : (
                      <span className="pill-badge" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>{m.role}</span>
                    )}
                  </td>
                </tr>
              ))}
              {members.length === 0 && (
                <tr><td><strong>{user.displayName}</strong></td><td>{user.email}</td><td>{user.role}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {invitations.length > 0 && (
        <section className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Invitations envoyées</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {invitations.map((inv) => (
              <div key={inv.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface-alt)' }}>
                <div>
                  <strong>{inv.email}</strong> · <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{inv.role} · {inv.status}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="mono-num" style={{ fontWeight: 700 }}>{inv.invite_code}</span>
                  <CopyButton text={inv.invite_code} label="Code" copiedLabel="Copié" onCopied={() => toast.success('Code copié.')} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
