import { useMemo } from 'react';
import { FilePdf, FileXls, ChartPieSlice, TrendUp } from '@phosphor-icons/react';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { toast } from 'sonner';
import {
  computeStockBalance,
  formatCurrency,
  type AnimalRecord,
  type CurrencyConfig,
  type ExpenseRecord,
  type SaleRecord,
  type StockItem,
  type StockMovement,
} from '@fermeo/core';
import type { ClientRecord } from '../adapters/platform';

interface Props {
  farmName: string;
  farmId: string;
  currency: CurrencyConfig;
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  items: StockItem[];
  movements: StockMovement[];
  animals: AnimalRecord[];
  clients: ClientRecord[];
}

const PIE_COLORS = ['#1A6B3C', '#56E048', '#D97706', '#0EA5E9', '#7C3AED', '#DC2626'];

export function ReportsView({ farmName, farmId, currency, sales, expenses, items, movements, animals, clients }: Props) {
  const totalSales = useMemo(() => sales.reduce((a, s) => a + s.totalAmount, 0), [sales]);
  const totalExpenses = useMemo(() => expenses.reduce((a, e) => a + e.totalAmount, 0), [expenses]);
  const netProfit = totalSales - totalExpenses;

  // 1) Courbe des 6 derniers mois (Ventes vs Dépenses)
  const monthlySeries = useMemo(() => {
    const now = new Date();
    const months: Array<{ ym: string; label: string; sales: number; expenses: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('fr-FR', { month: 'short' });
      const sSum = sales.filter((s) => s.occurredAt.startsWith(ym)).reduce((a, x) => a + x.totalAmount, 0);
      const eSum = expenses.filter((e) => e.occurredAt.startsWith(ym)).reduce((a, x) => a + x.totalAmount, 0);
      months.push({ ym, label, sales: sSum, expenses: eSum });
    }
    return months;
  }, [sales, expenses]);

  // 2) Camembert (Donut) des dépenses par catégorie
  const expenseSlices = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) map.set(e.category, (map.get(e.category) || 0) + e.totalAmount);
    const list = Array.from(map.entries()).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    const sum = list.reduce((a, x) => a + x.value, 0) || 1;
    let acc = 0;
    return list.map((item, idx) => {
      const pct = (item.value / sum) * 100;
      const start = acc;
      acc += pct;
      return { ...item, pct: Math.round(pct), start, color: PIE_COLORS[idx % PIE_COLORS.length] };
    });
  }, [expenses]);

  // 3) Top produits vendus
  const topProducts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sales) map.set(s.itemName, (map.get(s.itemName) || 0) + s.totalAmount);
    return Array.from(map.entries()).map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total).slice(0, 6);
  }, [sales]);

  function exportExcel() {
    try {
      const wb = XLSX.utils.book_new();
      const summaryRows = [
        { Indicateur: 'Ferme', Valeur: farmName },
        { Indicateur: 'Date du rapport', Valeur: new Date().toISOString().slice(0, 10) },
        { Indicateur: 'Devise', Valeur: currency.code },
        { Indicateur: 'Total Ventes', Valeur: totalSales },
        { Indicateur: 'Total Dépenses', Valeur: totalExpenses },
        { Indicateur: 'Résultat Net', Valeur: netProfit },
        { Indicateur: 'Nombre d’animaux', Valeur: animals.length },
        { Indicateur: 'Nombre de clients', Valeur: clients.length },
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Resume');

      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          sales.map((s) => ({
            Date: s.occurredAt.slice(0, 10),
            Produit: s.itemName,
            Client: s.clientName || '',
            Quantite: s.quantity,
            Unite: s.unit,
            PrixUnitaire: s.unitPrice,
            Total: s.totalAmount,
            Auteur: s.userName,
          }))
        ),
        'Ventes'
      );

      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          expenses.map((e) => ({
            Date: e.occurredAt.slice(0, 10),
            Categorie: e.category,
            Description: e.description,
            Montant: e.totalAmount,
            Auteur: e.userName,
          }))
        ),
        'Depenses'
      );

      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          items.map((i) => ({
            Article: i.name,
            Categorie: i.category,
            Solde: computeStockBalance(movements, farmId, i.id),
            Unite: i.unit,
            SeuilAlerte: i.lowStockThreshold,
            Lot: i.batchNumber || '',
            Peremption: i.expiryDate || '',
          }))
        ),
        'Stocks'
      );

      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          animals.map((a) => ({
            Boucle: a.tagCode,
            Espece: a.species,
            PoidsKg: a.weightKg,
            Sante: a.healthStatus,
            Statut: a.status,
          }))
        ),
        'Animaux'
      );

      const safeName = farmName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      XLSX.writeFile(wb, `fermeo-rapport-${safeName}-${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success('Rapport Excel (.xlsx) téléchargé.');
    } catch {
      toast.error('Impossible de générer le fichier Excel.');
    }
  }

  function exportPdf() {
    try {
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const W = doc.internal.pageSize.getWidth();
      // En-tête forêt Ferméo
      doc.setFillColor(18, 34, 19);
      doc.rect(0, 0, W, 86, 'F');
      doc.setTextColor(86, 224, 72);
      doc.setFontSize(10);
      doc.text('RAPPORT DE GESTION AGRICOLE · FERMÉO', 36, 30);
      doc.setTextColor(243, 237, 228);
      doc.setFontSize(22);
      doc.text(farmName, 36, 58);
      doc.setFontSize(10);
      doc.text(`Généré le ${new Date().toLocaleDateString('fr-FR')} · Devise : ${currency.code}`, 36, 74);

      // Synthèse chiffrée
      doc.setTextColor(18, 34, 19);
      let y = 114;
      const cards = [
        ['Total Ventes', formatCurrency(totalSales, currency)],
        ['Total Dépenses', formatCurrency(totalExpenses, currency)],
        ['Résultat Net', formatCurrency(netProfit, currency)],
        ['Cheptel / Clients', `${animals.length} animaux · ${clients.length} clients`],
      ];
      cards.forEach(([k, v], idx) => {
        const x = 36 + (idx % 2) * 265;
        const rowY = y + Math.floor(idx / 2) * 58;
        doc.setFillColor(243, 237, 228);
        doc.roundedRect(x, rowY, 250, 48, 8, 8, 'F');
        doc.setFontSize(9.5);
        doc.setTextColor(80, 96, 82);
        doc.text(k, x + 14, rowY + 18);
        doc.setFontSize(14);
        doc.setTextColor(18, 34, 19);
        doc.text(v, x + 14, rowY + 38);
      });

      // Graphique barres mensuelles dessiné directement dans le PDF
      y = 248;
      doc.setFontSize(13);
      doc.setTextColor(18, 34, 19);
      doc.text('Évolution sur 6 mois (Ventes en vert · Dépenses en orange)', 36, y);
      const chartTop = y + 14;
      const chartH = 105;
      const maxVal = Math.max(...monthlySeries.flatMap((m) => [m.sales, m.expenses]), 1);
      doc.setDrawColor(220, 215, 205);
      doc.line(36, chartTop + chartH, W - 36, chartTop + chartH);

      monthlySeries.forEach((m, i) => {
        const gx = 54 + i * 84;
        const sH = Math.max(2, Math.round((m.sales / maxVal) * (chartH - 12)));
        const eH = Math.max(2, Math.round((m.expenses / maxVal) * (chartH - 12)));
        doc.setFillColor(26, 107, 60);
        doc.rect(gx, chartTop + chartH - sH, 20, sH, 'F');
        doc.setFillColor(217, 119, 6);
        doc.rect(gx + 24, chartTop + chartH - eH, 20, eH, 'F');
        doc.setFontSize(9);
        doc.setTextColor(80, 96, 82);
        doc.text(m.label, gx + 10, chartTop + chartH + 14);
      });

      // Répartition dépenses
      y = chartTop + chartH + 40;
      doc.setFontSize(13);
      doc.setTextColor(18, 34, 19);
      doc.text('Répartition des dépenses par catégorie', 36, y);
      y += 18;
      if (expenseSlices.length === 0) {
        doc.setFontSize(10);
        doc.setTextColor(90, 105, 92);
        doc.text('Aucune dépense enregistrée sur la période.', 36, y);
        y += 18;
      } else {
        expenseSlices.slice(0, 6).forEach((s) => {
          doc.setFontSize(10);
          doc.setTextColor(18, 34, 19);
          doc.text(`• ${s.label} : ${formatCurrency(s.value, currency)} (${s.pct}%)`, 42, y);
          y += 16;
        });
      }

      // Dernières ventes
      y += 14;
      doc.setFontSize(13);
      doc.setTextColor(18, 34, 19);
      doc.text('Dernières ventes enregistrées', 36, y);
      y += 18;
      if (sales.length === 0) {
        doc.setFontSize(10);
        doc.setTextColor(90, 105, 92);
        doc.text('Aucune vente enregistrée.', 36, y);
      } else {
        sales.slice(0, 12).forEach((s) => {
          if (y > 780) return;
          doc.setFontSize(9.5);
          doc.setTextColor(35, 50, 38);
          doc.text(`${s.occurredAt.slice(0, 10)}  |  ${s.itemName} (${s.quantity} ${s.unit})  |  ${s.clientName || 'Comptoir'}  |  ${formatCurrency(s.totalAmount, currency)}`, 36, y);
          y += 15;
        });
      }

      const safeName = farmName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      doc.save(`fermeo-rapport-${safeName}-${new Date().toISOString().slice(0, 10)}.pdf`);
      toast.success('Rapport PDF téléchargé.');
    } catch {
      toast.error('Impossible de générer le PDF.');
    }
  }

  // Coordonnées SVG courbe 6 mois
  const maxCurve = Math.max(...monthlySeries.flatMap((m) => [m.sales, m.expenses]), 1);
  const ptsSales = monthlySeries
    .map((m, i) => `${30 + i * 74},${135 - Math.round((m.sales / maxCurve) * 105)}`)
    .join(' ');
  const ptsExp = monthlySeries
    .map((m, i) => `${30 + i * 74},${135 - Math.round((m.expenses / maxCurve) * 105)}`)
    .join(' ');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <section className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>Rapports & exports de votre exploitation</h2>
          <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
            Téléchargez un bilan complet lisible en PDF ou un classeur Excel multi-feuilles (Ventes, Dépenses, Stocks, Animaux).
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" className="btn btn-primary" onClick={exportPdf}>
            <FilePdf size={18} weight="duotone" />
            <span>Télécharger PDF</span>
          </button>
          <button type="button" className="btn" onClick={exportExcel}>
            <FileXls size={18} weight="duotone" />
            <span>Exporter Excel (.xlsx)</span>
          </button>
        </div>
      </section>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        {/* Courbe Ventes vs Dépenses */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <TrendUp size={19} weight="duotone" style={{ color: 'var(--accent)' }} />
            <h3 style={{ margin: 0, fontSize: 16 }}>Courbe sur 6 mois (Ventes vs Dépenses)</h3>
          </div>
          <svg viewBox="0 0 440 165" style={{ width: '100%', height: 'auto', overflow: 'visible' }} role="img" aria-label="Courbe ventes et dépenses">
            <line x1="20" y1="135" x2="420" y2="135" stroke="var(--border)" strokeWidth="1" />
            <line x1="20" y1="82" x2="420" y2="82" stroke="var(--border)" strokeDasharray="3 4" strokeWidth="1" />
            <line x1="20" y1="30" x2="420" y2="30" stroke="var(--border)" strokeDasharray="3 4" strokeWidth="1" />
            <polyline fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={ptsSales} />
            <polyline fill="none" stroke="#D97706" strokeWidth="2.5" strokeDasharray="5 4" strokeLinecap="round" strokeLinejoin="round" points={ptsExp} />
            {monthlySeries.map((m, i) => {
              const cx = 30 + i * 74;
              const cyS = 135 - Math.round((m.sales / maxCurve) * 105);
              const cyE = 135 - Math.round((m.expenses / maxCurve) * 105);
              return (
                <g key={m.ym}>
                  <circle cx={cx} cy={cyS} r="4.5" fill="var(--accent)" />
                  <circle cx={cx} cy={cyE} r="3.5" fill="#D97706" />
                  <text x={cx} y="155" textAnchor="middle" fontSize="11" fill="var(--text-muted)">{m.label}</text>
                </g>
              );
            })}
          </svg>
          <div style={{ display: 'flex', gap: 16, fontSize: 12.5, color: 'var(--text-muted)', marginTop: 8 }}>
            <span><strong style={{ color: 'var(--accent)' }}>●</strong> Ventes ({formatCurrency(totalSales, currency)})</span>
            <span><strong style={{ color: '#D97706' }}>●</strong> Dépenses ({formatCurrency(totalExpenses, currency)})</span>
          </div>
        </div>

        {/* Diagramme circulaire (Donut) des dépenses */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <ChartPieSlice size={19} weight="duotone" style={{ color: 'var(--accent)' }} />
            <h3 style={{ margin: 0, fontSize: 16 }}>Diagramme des dépenses par catégorie</h3>
          </div>
          {expenseSlices.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 13.5, padding: '24px 0' }}>
              Enregistrez au moins une dépense pour afficher le diagramme circulaire.
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 22 }}>
              <svg viewBox="0 0 42 42" width="144" height="144" style={{ flexShrink: 0 }} role="img" aria-label="Camembert des dépenses">
                <circle cx="21" cy="21" r="15.915" fill="transparent" stroke="var(--surface-alt)" strokeWidth="6" />
                {expenseSlices.map((s) => (
                  <circle
                    key={s.label}
                    cx="21"
                    cy="21"
                    r="15.915"
                    fill="transparent"
                    stroke={s.color}
                    strokeWidth="6"
                    strokeDasharray={`${Math.max(1, s.pct)} ${100 - Math.max(1, s.pct)}`}
                    strokeDashoffset={25 - s.start}
                  />
                ))}
                <text x="21" y="22.5" textAnchor="middle" fontSize="4.6" fontWeight="700" fill="var(--text)">
                  {expenseSlices.length} postes
                </text>
              </svg>
              <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {expenseSlices.map((s) => (
                  <div key={s.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                      <i style={{ width: 10, height: 10, borderRadius: 3, background: s.color, display: 'inline-block' }} />
                      {s.label}
                    </span>
                    <strong className="mono-num">{s.pct}% · {formatCurrency(s.value, currency)}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {topProducts.length > 0 && (
        <section className="card">
          <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>Produits les plus vendus</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            {topProducts.map((p) => {
              const pct = Math.round((p.total / (topProducts[0]?.total || 1)) * 100);
              return (
                <div key={p.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 4 }}>
                    <strong>{p.name}</strong>
                    <span className="mono-num">{formatCurrency(p.total, currency)}</span>
                  </div>
                  <div style={{ height: 9, borderRadius: 99, background: 'var(--surface-alt)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: 'var(--accent)', borderRadius: 99 }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
