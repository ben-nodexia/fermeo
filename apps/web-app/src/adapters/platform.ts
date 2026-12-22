import Dexie, { type Table } from 'dexie';
import type {
  AnimalRecord,
  ExpenseRecord,
  OutboxOperation,
  PurchaseOrder,
  SaleRecord,
  StockItem,
  StockMovement,
} from '@fermeo/core';

export interface ClientRecord {
  id: string;
  farmId: string;
  name: string;
  phone: string;
  location?: string;
  notes?: string;
  createdAt: string;
}

export interface CustomModuleDef {
  id: string;
  farmId: string;
  name: string;
  unit: string;
  description?: string;
  createdAt: string;
}

export interface CustomModuleEntry {
  id: string;
  farmId: string;
  moduleId: string;
  title: string;
  quantity: number;
  unit: string;
  amount: number;
  note?: string;
  photoUrl?: string;
  occurredAt: string;
  userName: string;
}

class FermeoLocalDb extends Dexie {
  items!: Table<StockItem, string>;
  movements!: Table<StockMovement, string>;
  sales!: Table<SaleRecord, string>;
  expenses!: Table<ExpenseRecord, string>;
  animals!: Table<AnimalRecord, string>;
  orders!: Table<PurchaseOrder, string>;
  clients!: Table<ClientRecord, string>;
  customModules!: Table<CustomModuleDef, string>;
  customEntries!: Table<CustomModuleEntry, string>;
  outbox!: Table<OutboxOperation, string>;

  constructor() {
    super('fermeo_local_v1');
    this.version(1).stores({
      items: 'id, farmId, category',
      movements: 'idempotencyKey, id, farmId, itemId, occurredAt',
      sales: 'idempotencyKey, id, farmId, occurredAt',
      expenses: 'idempotencyKey, id, farmId, occurredAt',
      animals: 'id, farmId, species, status',
      orders: 'idempotencyKey, id, farmId, status',
      outbox: 'idempotencyKey, farmId, createdAt',
    });
    this.version(2).stores({
      items: 'id, farmId, category',
      movements: 'idempotencyKey, id, farmId, itemId, occurredAt',
      sales: 'idempotencyKey, id, farmId, occurredAt',
      expenses: 'idempotencyKey, id, farmId, occurredAt',
      animals: 'id, farmId, species, status',
      orders: 'idempotencyKey, id, farmId, status',
      clients: 'id, farmId, name, phone',
      outbox: 'idempotencyKey, farmId, createdAt',
    });
    this.version(3).stores({
      items: 'id, farmId, category',
      movements: 'idempotencyKey, id, farmId, itemId, occurredAt',
      sales: 'idempotencyKey, id, farmId, occurredAt',
      expenses: 'idempotencyKey, id, farmId, occurredAt',
      animals: 'id, farmId, species, status',
      orders: 'idempotencyKey, id, farmId, status',
      clients: 'id, farmId, name, phone',
      customModules: 'id, farmId, name',
      customEntries: 'id, farmId, moduleId, occurredAt',
      outbox: 'idempotencyKey, farmId, createdAt',
    });
  }
}

export const localDb = new FermeoLocalDb();

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePhone(value: string): string {
  return value.replace(/[^0-9+]/g, '');
}

export function getOrCreateDeviceId(): string {
  const existing = localStorage.getItem('fermeo_device_id');
  if (existing) return existing;
  const created = `dev_${crypto.randomUUID()}`;
  localStorage.setItem('fermeo_device_id', created);
  return created;
}

export function detectTenantSlugFromHost(): string | null {
  const meta = document.querySelector('meta[name="fermeo-tenant"]')?.getAttribute('content');
  if (meta) return meta;
  const host = window.location.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.web.app') || host.endsWith('.firebaseapp.com')) {
    return null;
  }
  const parts = host.split('.');
  if (parts.length >= 3 && !['www', 'app', 'api', 'admin'].includes(parts[0])) {
    return parts[0];
  }
  return null;
}

/**
 * Détecte si l'utilisateur accède au portail d'administration dédié :
 * https://admin.ferm-eo.cv (ou /admin en test local).
 */
export function isAdminPortalHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return host === 'admin.ferm-eo.cv' || host.startsWith('admin.') || path === '/admin' || path.startsWith('/admin/') || params.get('portal') === 'admin';
}
