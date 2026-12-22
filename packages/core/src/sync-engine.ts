import type { OutboxOperation, StockMovement, SyncOperationType } from './types';

/**
 * Génère un identifiant unique triable dans le temps (format compatible UUIDv7).
 * Fonctionne 100% hors ligne sur Windows, macOS, Android et Web.
 */
export function generateIdempotencyKey(nowMs = Date.now()): string {
  const tsHex = nowMs.toString(16).padStart(12, '0');
  const bytes = new Uint8Array(10);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const randHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${tsHex.slice(0, 8)}-${tsHex.slice(8, 12)}-7${randHex.slice(0, 3)}-a${randHex.slice(3, 6)}-${randHex.slice(6, 18)}`;
}

export interface SyncStatus {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

/**
 * Formate le libellé d'état exact demandé :
 * - « Hors ligne, 3 opérations en attente »
 * - « Synchronisation (3 opérations)… »
 * - « Synchronisé »
 */
export function formatSyncStatusLabel(status: SyncStatus): string {
  if (status.isSyncing) {
    const plural = status.pendingCount > 1 ? 'opérations' : 'opération';
    return status.pendingCount > 0
      ? `Synchronisation (${status.pendingCount} ${plural})…`
      : 'Synchronisation en cours…';
  }
  if (!status.isOnline) {
    if (status.pendingCount === 0) return 'Hors ligne, aucune opération en attente';
    const plural = status.pendingCount > 1 ? 'opérations' : 'opération';
    return `Hors ligne, ${status.pendingCount} ${plural} en attente`;
  }
  if (status.pendingCount > 0) {
    const plural = status.pendingCount > 1 ? 'opérations' : 'opération';
    return `En ligne, ${status.pendingCount} ${plural} à envoyer`;
  }
  return 'Synchronisé';
}

export interface OutboxStorage {
  getAll(farmId: string): Promise<OutboxOperation[]>;
  enqueue(op: OutboxOperation): Promise<void>;
  removeMany(keys: string[]): Promise<void>;
  markFailed(key: string, errorMessage: string): Promise<void>;
}

export interface SyncTransport {
  pushBatch(farmId: string, operations: OutboxOperation[]): Promise<{
    acceptedKeys: string[];
    duplicateKeys: string[];
    rejected: Array<{ key: string; reason: string }>;
  }>;
  pullSince(farmId: string, cursor: number): Promise<{
    nextCursor: number;
    movements: StockMovement[];
  }>;
}

/**
 * Moteur de synchronisation Offline-First :
 * - Enregistre immédiatement en file locale avec UUID unique.
 * - Envoie par lot au retour du réseau.
 * - Traite les doublons serveur comme des succès (idempotence stricte).
 * - Fusionne les mouvements par union sur idempotencyKey sans jamais écraser un autre appareil.
 */
export class OfflineSyncManager {
  constructor(
    private readonly storage: OutboxStorage,
    private readonly transport: SyncTransport
  ) {}

  async recordOfflineOperation(
    farmId: string,
    type: SyncOperationType,
    payload: unknown,
    customKey?: string
  ): Promise<OutboxOperation> {
    const op: OutboxOperation = {
      idempotencyKey: customKey ?? generateIdempotencyKey(),
      farmId,
      type,
      payload,
      createdAt: new Date().toISOString(),
      retryCount: 0,
    };
    await this.storage.enqueue(op);
    return op;
  }

  async flushPending(farmId: string): Promise<{
    sentCount: number;
    remainingCount: number;
  }> {
    const pending = await this.storage.getAll(farmId);
    if (pending.length === 0) {
      return { sentCount: 0, remainingCount: 0 };
    }

    const result = await this.transport.pushBatch(farmId, pending);
    // Les clés déjà traitées (duplicateKeys) sont retirées proprement de la file locale
    const settled = [...result.acceptedKeys, ...result.duplicateKeys];
    if (settled.length > 0) {
      await this.storage.removeMany(settled);
    }

    for (const rej of result.rejected) {
      await this.storage.markFailed(rej.key, rej.reason);
    }

    const after = await this.storage.getAll(farmId);
    return {
      sentCount: settled.length,
      remainingCount: after.length,
    };
  }
}

/**
 * Fusionne un journal local et des mouvements distants sans jamais perdre ni dupliquer une entrée.
 */
export function mergeAdditiveMovements(
  localMovements: StockMovement[],
  remoteMovements: StockMovement[]
): StockMovement[] {
  const byKey = new Map<string, StockMovement>();
  for (const m of localMovements) {
    byKey.set(m.idempotencyKey, m);
  }
  for (const m of remoteMovements) {
    if (!byKey.has(m.idempotencyKey)) {
      byKey.set(m.idempotencyKey, m);
    }
  }
  return Array.from(byKey.values()).sort((a, b) =>
    b.occurredAt.localeCompare(a.occurredAt)
  );
}
