export type UserRole = 'admin' | 'employe' | 'lecteur';

export type CoreTabId =
  | 'dashboard'
  | 'ventes'
  | 'depenses'
  | 'animaux'
  | 'stock'
  | 'inventaire'
  | 'produits'
  | 'medicaments'
  | 'commandes'
  | 'entrees'
  | 'sorties'
  | 'parametres';

export type OptionalModuleId =
  | 'abattages'
  | 'lait'
  | 'main_oeuvre'
  | 'clients_credits'
  | 'rapports_pdf';

export type TabId = CoreTabId | OptionalModuleId;

export interface CurrencyConfig {
  code: string;     // ex: USD, CDF, EUR, XAF
  symbol: string;   // ex: $, FC, €
  decimals: number; // 0 pour CDF, 2 pour USD/EUR
}

export interface FarmConfig {
  id: string;
  slug: string;
  name: string;
  currency: CurrencyConfig;
  enabledOptionalModules: OptionalModuleId[];
}

export interface StockItem {
  id: string;
  farmId: string;
  name: string;
  category: 'stock' | 'produit' | 'medicament' | 'aliment' | 'autre';
  unit: string;
  unitCost: number;
  lowStockThreshold: number;
  batchNumber?: string;
  expiryDate?: string; // YYYY-MM-DD
  storageLocation?: string;
  photoUrl?: string;
}

export interface StockMovement {
  id: string;
  idempotencyKey: string;
  farmId: string;
  itemId: string;
  itemName: string;
  entityType: 'marchandise' | 'medicament' | 'animal' | 'produit';
  direction: 'entree' | 'sortie' | 'ajustement';
  signedQuantity: number;
  unit: string;
  unitPrice: number;
  motif: string;
  userId: string;
  userName: string;
  occurredAt: string; // ISO 8601
}

export interface SaleRecord {
  id: string;
  idempotencyKey: string;
  farmId: string;
  itemId?: string;
  itemName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalAmount: number;
  clientName?: string;
  occurredAt: string;
  userId: string;
  userName: string;
}

export interface ExpenseRecord {
  id: string;
  idempotencyKey: string;
  farmId: string;
  category: string;
  description: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  fromStockItemId?: string;
  photoUrl?: string;
  occurredAt: string;
  userId: string;
  userName: string;
}

export interface AnimalRecord {
  id: string;
  farmId: string;
  tagCode: string;
  species: string;
  breed: string;
  sex: 'M' | 'F';
  birthDate?: string;
  weightKg: number;
  healthStatus: string;
  status: 'Actif' | 'Vendu' | 'Abattu' | 'Decede' | 'Transfere';
  photoUrl?: string;
}

export interface PurchaseOrder {
  id: string;
  idempotencyKey: string;
  farmId: string;
  orderNumber: string;
  supplierName: string;
  itemId?: string;
  itemName: string;
  quantity: number;
  unit: string;
  estimatedTotal: number;
  status: 'demande' | 'commandee' | 'recue' | 'annulee';
  requestedBy: string;
  createdAt: string;
  receivedAt?: string;
}

export type SyncOperationType =
  | 'STOCK_MOVEMENT_CREATE'
  | 'SALE_CREATE'
  | 'EXPENSE_CREATE'
  | 'ORDER_CREATE'
  | 'ORDER_RECEIVE'
  | 'ORDER_DELETE'
  | 'INVENTORY_ADJUST'
  | 'ANIMAL_UPSERT'
  | 'ITEM_UPSERT'
  | 'CLIENT_UPSERT'
  | 'CLIENT_DELETE'
  | 'CUSTOM_MODULE_UPSERT'
  | 'CUSTOM_MODULE_DELETE'
  | 'CUSTOM_ENTRY_CREATE'
  | 'CUSTOM_ENTRY_DELETE';

export interface OutboxOperation {
  idempotencyKey: string;
  farmId: string;
  type: SyncOperationType;
  payload: unknown;
  createdAt: string;
  retryCount: number;
  lastError?: string;
}
