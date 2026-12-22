import type {
  CurrencyConfig,
  ExpenseRecord,
  SaleRecord,
  StockItem,
  StockMovement,
} from './types';

/**
 * Arrondi financier déterministe à 2 décimales pour éviter les erreurs IEEE 754 (ex: 0.1 + 0.2).
 */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundQty(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

/**
 * Calcule le solde exact d'un article à partir du journal additif des mouvements.
 * ISOLATION : seuls les mouvements correspondant exactement au farmId sont pris en compte.
 * ZÉRO ÉCRASEMENT : deux sorties effectuées hors ligne sur deux téléphones s'additionnent proprement.
 */
export function computeStockBalance(
  movements: StockMovement[],
  farmId: string,
  itemId: string
): number {
  const seenKeys = new Set<string>();
  let total = 0;

  for (const m of movements) {
    if (m.farmId !== farmId || m.itemId !== itemId) continue;
    // Protection anti-doublon par clé d'idempotence
    if (seenKeys.has(m.idempotencyKey)) continue;
    seenKeys.add(m.idempotencyKey);
    total += m.signedQuantity;
  }

  return roundQty(total);
}

/**
 * Calcule tous les soldes de stock d'une ferme donnée.
 */
export function computeAllStockBalances(
  items: StockItem[],
  movements: StockMovement[],
  farmId: string
): Map<string, number> {
  const balances = new Map<string, number>();
  for (const item of items) {
    if (item.farmId !== farmId) continue;
    balances.set(item.id, computeStockBalance(movements, farmId, item.id));
  }
  return balances;
}

/**
 * Vérifie si une sortie demandée est couverte par le solde disponible.
 */
export function canWithdrawStock(
  movements: StockMovement[],
  farmId: string,
  itemId: string,
  requestedQty: number
): { allowed: boolean; available: number; shortage: number } {
  if (requestedQty <= 0) {
    return { allowed: false, available: 0, shortage: 0 };
  }
  const available = computeStockBalance(movements, farmId, itemId);
  const shortage = roundQty(Math.max(0, requestedQty - available));
  return {
    allowed: available >= requestedQty,
    available,
    shortage,
  };
}

/**
 * Calcule l'écart d'inventaire physique (compté - théorique).
 */
export function computeInventoryVariance(expectedQty: number, countedQty: number): number {
  return roundQty(countedQty - expectedQty);
}

/**
 * Calcule le total d'une ligne de vente ou de dépense.
 */
export function computeLineTotal(quantity: number, unitPrice: number): number {
  if (quantity < 0 || unitPrice < 0) {
    throw new Error('La quantité et le prix unitaire doivent être positifs.');
  }
  return roundMoney(quantity * unitPrice);
}

/**
 * Agrégats financiers mensuels strictement isolés par ferme (format YYYY-MM).
 */
export function computeMonthlySummary(
  sales: SaleRecord[],
  expenses: ExpenseRecord[],
  farmId: string,
  yearMonth: string
): {
  monthlySales: number;
  monthlyExpenses: number;
  netMargin: number;
  salesCount: number;
  expensesCount: number;
} {
  const seenSales = new Set<string>();
  let monthlySales = 0;
  let salesCount = 0;

  for (const s of sales) {
    if (s.farmId !== farmId || !s.occurredAt.startsWith(yearMonth)) continue;
    if (seenSales.has(s.idempotencyKey)) continue;
    seenSales.add(s.idempotencyKey);
    monthlySales += s.totalAmount;
    salesCount += 1;
  }

  const seenExp = new Set<string>();
  let monthlyExpenses = 0;
  let expensesCount = 0;

  for (const e of expenses) {
    if (e.farmId !== farmId || !e.occurredAt.startsWith(yearMonth)) continue;
    if (seenExp.has(e.idempotencyKey)) continue;
    seenExp.add(e.idempotencyKey);
    monthlyExpenses += e.totalAmount;
    expensesCount += 1;
  }

  const roundedSales = roundMoney(monthlySales);
  const roundedExp = roundMoney(monthlyExpenses);

  return {
    monthlySales: roundedSales,
    monthlyExpenses: roundedExp,
    netMargin: roundMoney(roundedSales - roundedExp),
    salesCount,
    expensesCount,
  };
}

export interface FarmAlert {
  id: string;
  kind: 'low_stock' | 'medication_renew';
  severity: 'warn' | 'critical';
  title: string;
  detail: string;
  itemId: string;
}

/**
 * Détecte les stocks faibles et les médicaments à renouveler (seuil bas OU péremption <= 30 jours).
 */
export function computeDashboardAlerts(
  items: StockItem[],
  movements: StockMovement[],
  farmId: string,
  referenceDateIso: string,
  expiryWarningDays = 30
): { lowStockAlerts: FarmAlert[]; medicationAlerts: FarmAlert[] } {
  const lowStockAlerts: FarmAlert[] = [];
  const medicationAlerts: FarmAlert[] = [];
  const refTime = new Date(referenceDateIso).getTime();

  for (const item of items) {
    if (item.farmId !== farmId) continue;
    const balance = computeStockBalance(movements, farmId, item.id);
    const isLow = balance <= item.lowStockThreshold;

    if (item.category === 'medicament') {
      let daysToExpiry: number | null = null;
      if (item.expiryDate) {
        const expTime = new Date(item.expiryDate + 'T00:00:00Z').getTime();
        daysToExpiry = Math.ceil((expTime - refTime) / 86400000);
      }

      if (daysToExpiry !== null && daysToExpiry <= expiryWarningDays) {
        medicationAlerts.push({
          id: `med-exp-${item.id}`,
          kind: 'medication_renew',
          severity: daysToExpiry <= 7 ? 'critical' : 'warn',
          title: `${item.name} (${daysToExpiry <= 0 ? 'Expiré' : 'Péremption proche'})`,
          detail: `Lot ${item.batchNumber || '—'} · Expire le ${item.expiryDate} · ${balance} ${item.unit}`,
          itemId: item.id,
        });
      } else if (isLow) {
        medicationAlerts.push({
          id: `med-low-${item.id}`,
          kind: 'medication_renew',
          severity: balance <= 0 ? 'critical' : 'warn',
          title: `${item.name} — À renouveler`,
          detail: `${balance} ${item.unit} restants (seuil : ${item.lowStockThreshold})`,
          itemId: item.id,
        });
      }
    } else if (isLow) {
      lowStockAlerts.push({
        id: `stk-low-${item.id}`,
        kind: 'low_stock',
        severity: balance <= 0 ? 'critical' : 'warn',
        title: `${item.name} — Stock faible`,
        detail: `${balance} ${item.unit} restants (seuil : ${item.lowStockThreshold})`,
        itemId: item.id,
      });
    }
  }

  return { lowStockAlerts, medicationAlerts };
}

/**
 * Formate un montant dans la devise configurée pour la ferme (français).
 */
export function formatCurrency(amount: number, currency: CurrencyConfig): string {
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: currency.decimals,
    maximumFractionDigits: currency.decimals,
  }).format(amount);
  return `${formatted} ${currency.symbol}`;
}
