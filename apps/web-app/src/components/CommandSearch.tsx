import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Cube, MagnifyingGlass, PawPrint, Receipt, ShoppingBag, SquaresFour, Users, X } from '@phosphor-icons/react';
import type { AnimalRecord, CurrencyConfig, ExpenseRecord, SaleRecord, StockItem, TabId } from '@fermeo/core';
import { formatCurrency } from '@fermeo/core';
import { normalizeText, type ClientRecord, type CustomModuleDef } from '../adapters/platform';

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: string, query?: string) => void;
  items: StockItem[];
  clients: ClientRecord[];
  animals: AnimalRecord[];
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  customModules: CustomModuleDef[];
  currency: CurrencyConfig;
}

interface SearchHit {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  tab: TabId | string;
  filterText: string;
  kind: 'item' | 'client' | 'animal' | 'sale' | 'expense' | 'custom';
}

export function CommandSearch({ open, onClose, onNavigate, items, clients, animals, sales, expenses, customModules, currency }: Props) {
  const [q, setQ] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQ('');
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const hits = useMemo<SearchHit[]>(() => {
    const nq = normalizeText(q);
    const out: SearchHit[] = [];

    for (const cm of customModules) {
      if (!nq || normalizeText(`${cm.name} ${cm.description || ''}`).includes(nq)) {
        out.push({
          id: `cm_${cm.id}`,
          group: 'Mon module',
          title: cm.name,
          subtitle: `Unité : ${cm.unit}`,
          tab: `custom:${cm.id}`,
          filterText: '',
          kind: 'custom',
        });
      }
    }
    for (const c of clients) {
      if (!nq || normalizeText(`${c.name} ${c.phone} ${c.location || ''}`).includes(nq)) {
        out.push({
          id: `c_${c.id}`,
          group: 'Client',
          title: c.name,
          subtitle: `${c.phone || 'Sans téléphone'}${c.location ? ` · ${c.location}` : ''}`,
          tab: 'clients_credits',
          filterText: c.name,
          kind: 'client',
        });
      }
    }
    for (const i of items) {
      if (!nq || normalizeText(`${i.name} ${i.category} ${i.batchNumber || ''}`).includes(nq)) {
        out.push({
          id: `i_${i.id}`,
          group: i.category === 'medicament' ? 'Médicament' : i.category === 'produit' ? 'Produit' : 'Stock',
          title: i.name,
          subtitle: `Unité : ${i.unit}${i.batchNumber ? ` · Lot ${i.batchNumber}` : ''}`,
          tab: i.category === 'medicament' ? 'medicaments' : i.category === 'produit' ? 'produits' : 'stock',
          filterText: i.name,
          kind: 'item',
        });
      }
    }
    for (const a of animals) {
      if (!nq || normalizeText(`${a.tagCode} ${a.species} ${a.healthStatus}`).includes(nq)) {
        out.push({
          id: `a_${a.id}`,
          group: 'Animal',
          title: `${a.tagCode} (${a.species})`,
          subtitle: `${a.weightKg} kg · ${a.healthStatus}`,
          tab: 'animaux',
          filterText: a.tagCode,
          kind: 'animal',
        });
      }
    }
    for (const s of sales.slice(0, 35)) {
      if (!nq || normalizeText(`${s.itemName} ${s.clientName || ''}`).includes(nq)) {
        out.push({
          id: `s_${s.id}`,
          group: 'Vente',
          title: `${s.itemName} — ${formatCurrency(s.totalAmount, currency)}`,
          subtitle: `${s.occurredAt.slice(0, 10)}${s.clientName ? ` · ${s.clientName}` : ''}`,
          tab: 'ventes',
          filterText: s.clientName || s.itemName,
          kind: 'sale',
        });
      }
    }
    for (const e of expenses.slice(0, 35)) {
      if (!nq || normalizeText(`${e.description} ${e.category}`).includes(nq)) {
        out.push({
          id: `e_${e.id}`,
          group: 'Dépense',
          title: `${e.description} — ${formatCurrency(e.totalAmount, currency)}`,
          subtitle: `${e.occurredAt.slice(0, 10)} · ${e.category}`,
          tab: 'depenses',
          filterText: e.description,
          kind: 'expense',
        });
      }
    }
    return out.slice(0, 18);
  }, [q, clients, items, animals, sales, expenses, customModules, currency]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-label="Recherche" onClick={onClose}>
      <div className="cmd-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-input-row">
          <MagnifyingGlass size={20} weight="bold" style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            placeholder="Chercher un client, produit, animal, module…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Fermer">
            <X size={16} weight="bold" />
          </button>
        </div>
        <div className="cmd-results">
          {hits.length === 0 ? (
            <div style={{ padding: '26px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13.5 }}>
              Aucun résultat pour « {q} ».
            </div>
          ) : (
            hits.map((h) => (
              <button
                key={h.id}
                type="button"
                className="cmd-item"
                onClick={() => {
                  onNavigate(h.tab, h.filterText);
                  onClose();
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span className="kpi-icon" style={{ width: 32, height: 32 }}>
                    {h.kind === 'client' && <Users size={16} weight="duotone" />}
                    {h.kind === 'item' && <Cube size={16} weight="duotone" />}
                    {h.kind === 'animal' && <PawPrint size={16} weight="duotone" />}
                    {h.kind === 'sale' && <ShoppingBag size={16} weight="duotone" />}
                    {h.kind === 'expense' && <Receipt size={16} weight="duotone" />}
                    {h.kind === 'custom' && <SquaresFour size={16} weight="duotone" />}
                  </span>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{h.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{h.group} · {h.subtitle}</div>
                  </div>
                </div>
                <ArrowRight size={15} style={{ color: 'var(--text-muted)' }} />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
