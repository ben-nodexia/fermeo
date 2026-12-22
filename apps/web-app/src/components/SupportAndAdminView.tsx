import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Buildings, ChatCircleDots, EnvelopeSimple, PaperPlaneTilt, ShieldCheck, Trash, Users } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { apiRequest } from '../adapters/api-client';
import type { AuthUser } from './AuthScreen';
import { ThinkingOrb } from './ThinkingOrb';

interface SupportMsg {
  id: string;
  farm_name?: string;
  sender_name?: string;
  sender_email?: string;
  subject: string;
  message: string;
  status: string;
  admin_reply?: string;
  created_at: string;
}

export function SupportView({ user }: { user: AuthUser }) {
  const [messages, setMessages] = useState<SupportMsg[]>([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (user.isDemoMode) return;
    try {
      const res = await apiRequest<{ messages: SupportMsg[] }>('/api/protected/support', { method: 'GET' }, user.token);
      setMessages(res.messages);
    } catch { /* offline */ }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (user.isDemoMode) { toast.info('Connectez-vous avec votre compte pour envoyer un message au support.'); return; }
    setBusy(true);
    try {
      await apiRequest('/api/protected/support', { method: 'POST', body: JSON.stringify({ subject, message: body }) }, user.token);
      toast.success('Votre message a été envoyé à l’équipe Ferméo.');
      setSubject(''); setBody('');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <ChatCircleDots size={21} weight="duotone" style={{ color: 'var(--accent)' }} />
          <div>
            <h2 style={{ margin: 0, fontSize: 17 }}>Contacter l’assistance Ferméo</h2>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Un souci ou une question ? Écrivez-nous directement ici.</div>
          </div>
        </div>
        <form onSubmit={handleSend} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input className="field-input" placeholder="Sujet de votre demande" value={subject} onChange={(e) => setSubject(e.target.value)} required />
          <textarea className="field-input" style={{ minHeight: 110, padding: 12, resize: 'vertical' }} placeholder="Expliquez votre question ou votre besoin…" value={body} onChange={(e) => setBody(e.target.value)} required />
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <PaperPlaneTilt size={16} weight="bold" />
              <span>Envoyer le message</span>
            </button>
          </div>
        </form>
      </section>

      {messages.length > 0 && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Vos échanges</h3>
          {messages.map((m) => (
            <div key={m.id} style={{ padding: 14, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface-alt)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                <strong>{m.subject}</strong>
                <span className="pill-badge" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>{m.status}</span>
              </div>
              <div style={{ fontSize: 13.5, whiteSpace: 'pre-line' }}>{m.message}</div>
              {m.admin_reply && (
                <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--surface)', borderLeft: '3px solid var(--accent)', fontSize: 13.5 }}>
                  <strong>Réponse Ferméo :</strong> {m.admin_reply}
                </div>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

interface AdminOverview {
  resendConfigured: boolean;
  stats: { farmsCount: number; usersCount: number; openMessagesCount: number };
  farms: Array<{ id: string; slug: string; name: string; currency_code: string; members_count: number; owner_email: string; created_at: string }>;
  users: Array<{ id: string; email: string; display_name: string; role: string; farm_name: string; created_at: string }>;
  messages: SupportMsg[];
}

export function SuperAdminView({ user }: { user: AuthUser }) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [mailTo, setMailTo] = useState('');
  const [mailSubj, setMailSubj] = useState('');
  const [mailBody, setMailBody] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminOverview>('/api/admin/overview', { method: 'GET' }, user.token);
      setData(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Impossible de charger la console Nodexia.');
    } finally {
      setLoading(false);
    }
  }, [user.token]);

  useEffect(() => { void load(); }, [load]);

  async function sendReply(msgId: string) {
    const reply = (replyDrafts[msgId] || '').trim();
    if (!reply) return;
    try {
      const res = await apiRequest<{ emailSent: boolean }>(
        `/api/admin/messages/${msgId}/reply`,
        { method: 'POST', body: JSON.stringify({ reply, status: 'repondu' }) },
        user.token
      );
      toast.success(res.emailSent ? 'Réponse enregistrée et envoyée par e-mail.' : 'Réponse enregistrée (clé e-mail non configurée).');
      setReplyDrafts((p) => ({ ...p, [msgId]: '' }));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur lors de la réponse.');
    }
  }

  async function handleDeleteFarm(farmId: string, farmName: string, farmSlug: string) {
    if (!window.confirm(`Supprimer d?finitivement la ferme "${farmName}" et d?sactiver ${farmSlug}.ferm-eo.cv ?`)) return;
    try {
      await apiRequest(`/api/admin/farms/${farmId}`, { method: 'DELETE' }, user.token);
      toast.success(`Ferme "${farmName}" et sous-domaine ${farmSlug}.ferm-eo.cv supprim?s.`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur lors de la suppression.');
    }
  }

  async function handleDirectEmail(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/send-email', { method: 'POST', body: JSON.stringify({ to: mailTo, subject: mailSubj, body: mailBody }) }, user.token);
      toast.success(`E-mail envoyé à ${mailTo}.`);
      setMailTo(''); setMailSubj(''); setMailBody('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Échec de l’envoi.');
    }
  }

  if (loading && !data) return <div className="card"><ThinkingOrb label="Chargement de la console Nodexia…" mode="search" /></div>;
  if (!data) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <section className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        <div className="kpi-card">
          <div className="kpi-head"><span>Fermes clientes</span><span className="kpi-icon"><Buildings size={18} weight="duotone" /></span></div>
          <div className="kpi-val mono-num">{data.stats.farmsCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head"><span>Comptes utilisateurs</span><span className="kpi-icon"><Users size={18} weight="duotone" /></span></div>
          <div className="kpi-val mono-num">{data.stats.usersCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head"><span>Messages en attente</span><span className="kpi-icon"><EnvelopeSimple size={18} weight="duotone" /></span></div>
          <div className="kpi-val mono-num">{data.stats.openMessagesCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head"><span>Service E-mail</span><span className="kpi-icon"><ShieldCheck size={18} weight="duotone" /></span></div>
          <div className="kpi-val" style={{ fontSize: 16, color: data.resendConfigured ? 'var(--accent)' : 'var(--warn-text)' }}>
            {data.resendConfigured ? 'Actif' : 'Clé manquante'}
          </div>
        </div>
      </section>

      {/* Messagerie entrante */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>Messagerie & support clients ({data.messages.length})</h2>
        {data.messages.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>Aucun message reçu pour le moment.</div>
        ) : (
          data.messages.map((m) => (
            <div key={m.id} style={{ padding: 14, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface-alt)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
                <strong>{m.subject}</strong>
                <span className="pill-badge" style={{ background: m.status === 'nouveau' ? 'var(--warn-bg)' : 'var(--accent-soft)', color: m.status === 'nouveau' ? 'var(--warn-text)' : 'var(--accent)' }}>
                  {m.status}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                {m.sender_name} ({m.sender_email}){m.farm_name ? ` · ${m.farm_name}` : ''} · {m.created_at.slice(0, 10)}
              </div>
              <div style={{ fontSize: 13.5, whiteSpace: 'pre-line' }}>{m.message}</div>
              {m.admin_reply && (
                <div style={{ padding: '8px 12px', borderRadius: 8, background: 'var(--surface)', fontSize: 13 }}>
                  <strong>Déjà répondu :</strong> {m.admin_reply}
                </div>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="field-input"
                  style={{ minHeight: 38 }}
                  placeholder="Écrire une réponse (envoyée par e-mail au client)…"
                  value={replyDrafts[m.id] || ''}
                  onChange={(e) => setReplyDrafts((p) => ({ ...p, [m.id]: e.target.value }))}
                />
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void sendReply(m.id)}>Répondre</button>
              </div>
            </div>
          ))
        )}
      </section>

      {/* Envoi direct d'un e-mail client */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>Envoyer un e-mail Ferméo</h2>
        <form onSubmit={handleDirectEmail} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            <input className="field-input" type="email" placeholder="Destinataire" value={mailTo} onChange={(e) => setMailTo(e.target.value)} required />
            <input className="field-input" placeholder="Objet" value={mailSubj} onChange={(e) => setMailSubj(e.target.value)} required />
          </div>
          <textarea className="field-input" style={{ minHeight: 90, padding: 12 }} placeholder="Contenu du message…" value={mailBody} onChange={(e) => setMailBody(e.target.value)} required />
          <div><button type="submit" className="btn btn-primary btn-sm"><PaperPlaneTilt size={15} weight="bold" /><span>Envoyer</span></button></div>
        </form>
      </section>

      {/* Liste des fermes inscrites */}
      <section className="card">
        <h2 style={{ margin: '0 0 12px', fontSize: 17 }}>Fermes inscrites ({data.farms.length})</h2>
        <div className="tbl-wrap">
          <table className="data-tbl">
            <thead><tr><th>Ferme</th><th>Propriétaire</th><th>Membres</th><th>Devise</th><th>Créée le</th><th>Action</th></tr></thead>
            <tbody>
              {data.farms.map((f) => (
                <tr key={f.id}>
                  <td><strong>{f.name}</strong><div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{f.slug}.ferm-eo.cv</div></td>
                  <td>{f.owner_email || '—'}</td>
                  <td className="mono-num">{f.members_count}</td>
                  <td className="mono-num">{f.currency_code}</td>
                  <td className="mono-num">{f.created_at.slice(0, 10)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ color: 'var(--danger-text, #ef4444)' }}
                      onClick={() => void handleDeleteFarm(f.id, f.name, f.slug)}
                    >
                      <Trash size={14} />
                      <span>Supprimer</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
