import { ArrowsClockwise, ArrowsOut, Plus, Warning } from '@phosphor-icons/react';

interface Props {
  farmName: string;
  salesText: string;
  expensesText: string;
  netText: string;
  alertsCount: number;
  syncLabel: string;
  isSyncing: boolean;
  onSyncNow: () => void;
  onExpandToTab: (tabId: string) => void;
}

export function DesktopMiniWidget({
  farmName,
  salesText,
  expensesText,
  netText,
  alertsCount,
  syncLabel,
  isSyncing,
  onSyncNow,
  onExpandToTab,
}: Props) {
  return (
    <main style={{ minHeight: '100vh', background: '#122213', color: '#F3EDE4', padding: 14, display: 'flex', flexDirection: 'column', gap: 11, boxSizing: 'border-box' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <img src="/favicon.svg" alt="Ferméo" width={22} height={22} style={{ borderRadius: 6 }} />
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {farmName}
          </strong>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: '#1B331D', color: '#F3EDE4', borderColor: '#2C4D2E', padding: '0 8px', minHeight: 30 }}
            onClick={onSyncNow}
            disabled={isSyncing}
            title="Synchroniser maintenant"
          >
            <ArrowsClockwise size={14} weight="bold" />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: '#56E048', color: '#122213', borderColor: 'transparent', padding: '0 10px', minHeight: 30, fontWeight: 700 }}
            onClick={() => onExpandToTab('dashboard')}
            title="Quitter le mode mini-widget"
          >
            <ArrowsOut size={14} weight="bold" />
            <span>Agrandir</span>
          </button>
        </div>
      </header>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        <div style={{ background: '#1B331D', border: '1px solid #274729', borderRadius: 12, padding: '10px 9px' }}>
          <div style={{ fontSize: 10.5, color: '#9BB29D' }}>Ventes</div>
          <div className="mono-num" style={{ fontSize: 13.5, fontWeight: 700, color: '#56E048', marginTop: 2 }}>{salesText}</div>
        </div>
        <div style={{ background: '#1B331D', border: '1px solid #274729', borderRadius: 12, padding: '10px 9px' }}>
          <div style={{ fontSize: 10.5, color: '#9BB29D' }}>Dépenses</div>
          <div className="mono-num" style={{ fontSize: 13.5, fontWeight: 700, color: '#F3EDE4', marginTop: 2 }}>{expensesText}</div>
        </div>
        <div style={{ background: '#1B331D', border: '1px solid #274729', borderRadius: 12, padding: '10px 9px' }}>
          <div style={{ fontSize: 10.5, color: '#9BB29D' }}>Solde net</div>
          <div className="mono-num" style={{ fontSize: 13.5, fontWeight: 700, color: '#F3EDE4', marginTop: 2 }}>{netText}</div>
        </div>
      </section>

      {alertsCount > 0 && (
        <div style={{ background: 'rgba(245, 158, 11, 0.16)', border: '1px solid rgba(245, 158, 11, 0.45)', borderRadius: 10, padding: '7px 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: '#FDE68A' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Warning size={15} weight="fill" />
            {alertsCount} alerte(s) urgente(s)
          </span>
          <button type="button" style={{ background: 'transparent', border: 'none', color: '#56E048', fontWeight: 700, cursor: 'pointer', fontSize: 12 }} onClick={() => onExpandToTab('stock')}>
            Voir
          </button>
        </div>
      )}

      <footer style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 11, color: '#9BB29D', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{syncLabel}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: '#1B331D', color: '#F3EDE4', borderColor: '#2C4D2E', minHeight: 30, padding: '0 10px', fontSize: 12 }}
            onClick={() => onExpandToTab('entrees')}
          >
            <Plus size={13} weight="bold" />
            <span>Stock</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: '#56E048', color: '#122213', borderColor: 'transparent', minHeight: 30, padding: '0 10px', fontSize: 12, fontWeight: 700 }}
            onClick={() => onExpandToTab('ventes')}
          >
            <Plus size={13} weight="bold" />
            <span>Vente</span>
          </button>
        </div>
      </footer>
    </main>
  );
}
