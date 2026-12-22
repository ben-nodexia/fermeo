import type { RemoteUpdateInfo } from '../adapters/updater';

interface Props {
  update: RemoteUpdateInfo;
  onDismiss: () => void;
}

export function UpdateBanner({ update, onDismiss }: Props) {
  if (!update.hasUpdate) return null;

  return (
    <aside
      role="status"
      className="card"
      style={{
        marginBottom: 16,
        borderColor: 'var(--accent)',
        background: 'var(--accent-soft)',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <div>
        <strong style={{ color: 'var(--accent)' }}>
          Mise à jour disponible : Ferméo v{update.latestVersion}
        </strong>
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
          Version installée : v{update.currentVersion} · {update.notes}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <a
          href={update.downloadUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-primary"
          style={{ textDecoration: 'none' }}
        >
          Télécharger v{update.latestVersion}
        </a>
        {!update.mandatory && (
          <button type="button" className="btn" onClick={onDismiss}>
            Plus tard
          </button>
        )}
      </div>
    </aside>
  );
}
