import { BellRinging, Check, Clock, Pulse, Trash, Warning, X } from '@phosphor-icons/react';
import type { FarmAlert } from '@fermeo/core';
import type { NotifPermissionState } from '../adapters/notifications';

export interface ActivityNotification {
  id: string;
  title: string;
  detail: string;
  createdAt: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  alerts: FarmAlert[];
  activityFeed: ActivityNotification[];
  permissionState: NotifPermissionState;
  onAct: (alert: FarmAlert) => void;
  onSnooze: (alertId: string) => void;
  onDismiss: (alertId: string) => void;
  onClearActivity: () => void;
  onEnableSystemNotifications: () => void;
  onTestSystemNotification: () => void;
}

export function NotificationCenter({
  open,
  onClose,
  alerts,
  activityFeed,
  permissionState,
  onAct,
  onSnooze,
  onDismiss,
  onClearActivity,
  onEnableSystemNotifications,
  onTestSystemNotification,
}: Props) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-label="Centre de notifications" onClick={onClose}>
      <div className="cmd-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540 }}>
        <div className="cmd-input-row" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BellRinging size={20} weight="duotone" style={{ color: 'var(--accent)' }} />
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: 18 }}>
              Notifications ({alerts.length + activityFeed.length})
            </strong>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Fermer"><X size={16} weight="bold" /></button>
        </div>

        <div className="cmd-results" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {permissionState === 'prompt' && (
            <div style={{ padding: '11px 13px', borderRadius: 12, background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 13 }}>
              <span>Activez les vraies notifications sur cet appareil (ventes, stocks, alertes) ?</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={onEnableSystemNotifications}>Activer</button>
            </div>
          )}

          {permissionState === 'granted' && (
            <div style={{ padding: '9px 12px', borderRadius: 12, background: 'var(--surface-alt)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 12.5 }}>
              <span style={{ color: 'var(--text-muted)' }}>Notifications système activées sur cet appareil.</span>
              <button type="button" className="btn btn-sm" onClick={onTestSystemNotification}>Tester</button>
            </div>
          )}

          {permissionState === 'denied' && (
            <div style={{ padding: '9px 12px', borderRadius: 12, background: 'var(--warn-bg)', color: 'var(--warn-text)', fontSize: 12.5 }}>
              Les notifications sont bloquées dans les réglages de votre navigateur ou téléphone. Autorisez Ferméo dans les paramètres système pour les recevoir.
            </div>
          )}

          {alerts.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>
                Alertes urgentes ({alerts.length})
              </strong>
              {alerts.map((al) => (
                <div key={al.id} style={{ padding: 13, borderRadius: 13, border: '1px solid var(--warn-border)', background: 'var(--warn-bg)', color: 'var(--warn-text)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
                    <Warning size={19} weight="fill" style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong style={{ display: 'block', fontSize: 14 }}>{al.title}</strong>
                      <span className="mono-num" style={{ fontSize: 12.5 }}>{al.detail}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => { onAct(al); onClose(); }}>
                      Traiter
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => onSnooze(al.id)}>
                      <Clock size={14} />
                      <span>Rappeler dans 2h</span>
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => onDismiss(al.id)}>
                      <Check size={14} />
                      <span>Ne plus rappeler</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activityFeed.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>
                  Activité synchronisée ({activityFeed.length})
                </strong>
                <button type="button" className="btn btn-sm" onClick={onClearActivity} style={{ fontSize: 12 }}>
                  <Trash size={13} />
                  <span>Effacer</span>
                </button>
              </div>
              {activityFeed.map((ev) => (
                <div key={ev.id} style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface-alt)', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <Pulse size={17} weight="duotone" style={{ color: 'var(--accent)', marginTop: 2, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <strong style={{ display: 'block', fontSize: 13.5 }}>{ev.title}</strong>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{ev.detail}</div>
                  </div>
                  <span className="mono-num" style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {ev.createdAt.slice(11, 16)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {alerts.length === 0 && activityFeed.length === 0 && (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>
              Aucune alerte ni nouvelle activité. Tout est synchronisé et sous contrôle.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
