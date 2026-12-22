import { describe, expect, it } from 'vitest';
import {
  canWithdrawStock,
  computeDashboardAlerts,
  computeInventoryVariance,
  computeLineTotal,
  computeMonthlySummary,
  computeStockBalance,
  formatCurrency,
} from '../calculations';
import type { ExpenseRecord, SaleRecord, StockItem, StockMovement } from '../types';

const FARM_A = 'farm_kivu';
const FARM_B = 'farm_nord';

describe('Calculs de stock et isolation multi-fermes', () => {
  const movements: StockMovement[] = [
    {
      id: 'm1', idempotencyKey: 'k1', farmId: FARM_A, itemId: 'mais', itemName: 'Maïs grain',
      entityType: 'marchandise', direction: 'entree', signedQuantity: 200, unit: 'kg',
      unitPrice: 0.5, motif: 'Réception fournisseur', userId: 'u1', userName: 'Admin', occurredAt: '2026-12-01T08:00:00Z',
    },
    {
      id: 'm2', idempotencyKey: 'k2', farmId: FARM_A, itemId: 'mais', itemName: 'Maïs grain',
      entityType: 'marchandise', direction: 'sortie', signedQuantity: -40, unit: 'kg',
      unitPrice: 0.5, motif: 'Ration téléphone A (hors ligne)', userId: 'u2', userName: 'Employé A', occurredAt: '2026-12-02T09:00:00Z',
    },
    {
      id: 'm3', idempotencyKey: 'k3', farmId: FARM_A, itemId: 'mais', itemName: 'Maïs grain',
      entityType: 'marchandise', direction: 'sortie', signedQuantity: -30, unit: 'kg',
      unitPrice: 0.5, motif: 'Vente téléphone B (hors ligne)', userId: 'u3', userName: 'Employé B', occurredAt: '2026-12-02T09:05:00Z',
    },
    // Doublon simulé avec même idempotencyKey : doit être ignoré
    {
      id: 'm3_dup', idempotencyKey: 'k3', farmId: FARM_A, itemId: 'mais', itemName: 'Maïs grain',
      entityType: 'marchandise', direction: 'sortie', signedQuantity: -30, unit: 'kg',
      unitPrice: 0.5, motif: 'Doublon réseau', userId: 'u3', userName: 'Employé B', occurredAt: '2026-12-02T09:05:00Z',
    },
    // Autre ferme : ne doit JAMAIS affecter FARM_A
    {
      id: 'm4', idempotencyKey: 'k4', farmId: FARM_B, itemId: 'mais', itemName: 'Maïs grain',
      entityType: 'marchandise', direction: 'entree', signedQuantity: 999, unit: 'kg',
      unitPrice: 0.5, motif: 'Autre ferme', userId: 'u9', userName: 'Autre', occurredAt: '2026-12-02T10:00:00Z',
    },
  ];

  it('additionne les mouvements sans écrasement, ignore les doublons et isole par ferme', () => {
    expect(computeStockBalance(movements, FARM_A, 'mais')).toBe(130);
    expect(computeStockBalance(movements, FARM_B, 'mais')).toBe(999);
  });

  it('refuse une sortie supérieure au stock réel disponible', () => {
    const ok = canWithdrawStock(movements, FARM_A, 'mais', 130);
    expect(ok.allowed).toBe(true);
    expect(ok.shortage).toBe(0);

    const ko = canWithdrawStock(movements, FARM_A, 'mais', 150);
    expect(ko.allowed).toBe(false);
    expect(ko.available).toBe(130);
    expect(ko.shortage).toBe(20);
  });

  it('calcule correctement un écart d inventaire physique', () => {
    expect(computeInventoryVariance(130, 124.5)).toBe(-5.5);
    expect(computeInventoryVariance(130, 132)).toBe(2);
  });
});

describe('Calculs de ventes, dépenses et alertes', () => {
  it('évite les erreurs de virgule flottante sur les montants', () => {
    expect(computeLineTotal(3, 0.1)).toBe(0.3);
    expect(computeLineTotal(15.5, 4.2)).toBe(65.1);
  });

  it('calcule le résumé mensuel sans mélanger deux fermes ni deux mois', () => {
    const sales: SaleRecord[] = [
      { id: 's1', idempotencyKey: 'sk1', farmId: FARM_A, itemName: 'Lait', quantity: 50, unit: 'L', unitPrice: 1.2, totalAmount: 60, occurredAt: '2026-12-10T10:00:00Z', userId: 'u1', userName: 'Admin' },
      { id: 's2', idempotencyKey: 'sk2', farmId: FARM_A, itemName: 'Maïs', quantity: 100, unit: 'kg', unitPrice: 0.45, totalAmount: 45, occurredAt: '2026-11-29T10:00:00Z', userId: 'u1', userName: 'Admin' },
      { id: 's3', idempotencyKey: 'sk3', farmId: FARM_B, itemName: 'Lait', quantity: 500, unit: 'L', unitPrice: 1.2, totalAmount: 600, occurredAt: '2026-12-10T10:00:00Z', userId: 'u9', userName: 'Autre' },
    ];
    const expenses: ExpenseRecord[] = [
      { id: 'e1', idempotencyKey: 'ek1', farmId: FARM_A, category: 'Alimentation', description: 'Son', quantity: 2, unitPrice: 18.5, totalAmount: 37, occurredAt: '2026-12-12T10:00:00Z', userId: 'u1', userName: 'Admin' },
    ];

    const summary = computeMonthlySummary(sales, expenses, FARM_A, '2026-12');
    expect(summary.monthlySales).toBe(60);
    expect(summary.monthlyExpenses).toBe(37);
    expect(summary.netMargin).toBe(23);
  });

  it('remonte les alertes de stocks faibles et de médicaments à renouveler', () => {
    const items: StockItem[] = [
      { id: 'son', farmId: FARM_A, name: 'Son de maïs', category: 'aliment', unit: 'sacs', unitCost: 20, lowStockThreshold: 10 },
      { id: 'vac', farmId: FARM_A, name: 'Vaccin Newcastle', category: 'medicament', unit: 'doses', unitCost: 1.5, lowStockThreshold: 10, batchNumber: 'NC-04', expiryDate: '2026-12-28' },
    ];
    const movs: StockMovement[] = [
      { id: '1', idempotencyKey: 'mk1', farmId: FARM_A, itemId: 'son', itemName: 'Son de maïs', entityType: 'marchandise', direction: 'entree', signedQuantity: 4, unit: 'sacs', unitPrice: 20, motif: 'Init', userId: 'u1', userName: 'Admin', occurredAt: '2026-12-01T08:00:00Z' },
      { id: '2', idempotencyKey: 'mk2', farmId: FARM_A, itemId: 'vac', itemName: 'Vaccin Newcastle', entityType: 'medicament', direction: 'entree', signedQuantity: 50, unit: 'doses', unitPrice: 1.5, motif: 'Init', userId: 'u1', userName: 'Admin', occurredAt: '2026-12-01T08:00:00Z' },
    ];
    const alerts = computeDashboardAlerts(items, movs, FARM_A, '2026-12-20T00:00:00Z');
    expect(alerts.lowStockAlerts).toHaveLength(1);
    expect(alerts.medicationAlerts).toHaveLength(1);
    expect(formatCurrency(1250, { code: 'USD', symbol: '$', decimals: 2 })).toContain('$');
  });
});
