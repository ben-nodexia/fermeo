import { describe, expect, it } from 'vitest';
import {
  OfflineSyncManager,
  formatSyncStatusLabel,
  mergeAdditiveMovements,
  type OutboxStorage,
  type SyncTransport,
} from '../sync-engine';
import { computeStockBalance } from '../calculations';
import type { OutboxOperation, StockMovement } from '../types';

class MemoryOutbox implements OutboxStorage {
  items: OutboxOperation[] = [];
  async getAll(farmId: string) {
    return this.items.filter((i) => i.farmId === farmId);
  }
  async enqueue(op: OutboxOperation) {
    this.items.push(op);
  }
  async removeMany(keys: string[]) {
    const set = new Set(keys);
    this.items = this.items.filter((i) => !set.has(i.idempotencyKey));
  }
  async markFailed(key: string, err: string) {
    const f = this.items.find((i) => i.idempotencyKey === key);
    if (f) { f.retryCount += 1; f.lastError = err; }
  }
}

describe('Synchronisation hors ligne et idempotence', () => {
  it('affiche exactement les libellés d état requis', () => {
    expect(formatSyncStatusLabel({ isOnline: false, isSyncing: false, pendingCount: 3, lastSyncedAt: null, lastError: null }))
      .toBe('Hors ligne, 3 opérations en attente');
    expect(formatSyncStatusLabel({ isOnline: true, isSyncing: false, pendingCount: 0, lastSyncedAt: '2026-12-20T00:00:00Z', lastError: null }))
      .toBe('Synchronisé');
  });

  it('vide la file hors ligne et gère les doublons réseau sans erreur', async () => {
    const outbox = new MemoryOutbox();
    const seenServer = new Set<string>();

    const transport: SyncTransport = {
      async pushBatch(_farmId, ops) {
        const acceptedKeys: string[] = [];
        const duplicateKeys: string[] = [];
        for (const op of ops) {
          if (seenServer.has(op.idempotencyKey)) {
            duplicateKeys.push(op.idempotencyKey);
          } else {
            seenServer.add(op.idempotencyKey);
            acceptedKeys.push(op.idempotencyKey);
          }
        }
        return { acceptedKeys, duplicateKeys, rejected: [] };
      },
      async pullSince() {
        return { nextCursor: 1, movements: [] };
      },
    };

    const manager = new OfflineSyncManager(outbox, transport);
    await manager.recordOfflineOperation('farm_1', 'STOCK_MOVEMENT_CREATE', { qty: -10 }, 'fixed-key-1');
    await manager.recordOfflineOperation('farm_1', 'SALE_CREATE', { total: 50 }, 'fixed-key-2');

    // Simule un renvoi après coupure : fixed-key-1 déjà vu côté serveur
    seenServer.add('fixed-key-1');

    const res = await manager.flushPending('farm_1');
    expect(res.sentCount).toBe(2);
    expect(res.remainingCount).toBe(0);
  });

  it('fusionne les mouvements de deux téléphones hors ligne sans écrasement', () => {
    const base: StockMovement = {
      id: 'm0', idempotencyKey: 'k0', farmId: 'f1', itemId: 'engrais', itemName: 'Engrais NPK',
      entityType: 'marchandise', direction: 'entree', signedQuantity: 500, unit: 'kg',
      unitPrice: 1, motif: 'Stock initial', userId: 'u1', userName: 'Admin', occurredAt: '2026-12-19T08:00:00Z',
    };
    const phoneA: StockMovement = {
      id: 'mA', idempotencyKey: 'kA', farmId: 'f1', itemId: 'engrais', itemName: 'Engrais NPK',
      entityType: 'marchandise', direction: 'sortie', signedQuantity: -80, unit: 'kg',
      unitPrice: 1, motif: 'Parcelle Est', userId: 'u2', userName: 'Opérateur A', occurredAt: '2026-12-20T08:00:00Z',
    };
    const phoneB: StockMovement = {
      id: 'mB', idempotencyKey: 'kB', farmId: 'f1', itemId: 'engrais', itemName: 'Engrais NPK',
      entityType: 'marchandise', direction: 'sortie', signedQuantity: -120, unit: 'kg',
      unitPrice: 1, motif: 'Parcelle Ouest', userId: 'u3', userName: 'Opérateur B', occurredAt: '2026-12-20T08:10:00Z',
    };

    const merged = mergeAdditiveMovements([base, phoneA], [base, phoneB]);
    expect(merged).toHaveLength(3);
    expect(computeStockBalance(merged, 'f1', 'engrais')).toBe(300);
  });
});
