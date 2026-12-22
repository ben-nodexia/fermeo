import { z } from 'zod';
import type { Env, SessionClaims } from './types';

const OperationSchema = z.object({
  idempotencyKey: z.string().min(8).max(120),
  type: z.enum([
    'STOCK_MOVEMENT_CREATE',
    'SALE_CREATE',
    'EXPENSE_CREATE',
    'ORDER_CREATE',
    'ORDER_RECEIVE',
    'ORDER_DELETE',
    'INVENTORY_ADJUST',
    'ANIMAL_UPSERT',
    'ITEM_UPSERT',
    'CLIENT_UPSERT',
    'CLIENT_DELETE',
    'CUSTOM_MODULE_UPSERT',
    'CUSTOM_MODULE_DELETE',
    'CUSTOM_ENTRY_CREATE',
    'CUSTOM_ENTRY_DELETE',
  ]),
  payload: z.record(z.unknown()),
  createdAt: z.string(),
});

export const PushBatchSchema = z.object({
  deviceId: z.string().min(2).max(120),
  operations: z.array(OperationSchema).max(200),
});

export async function handleSyncPush(
  env: Env,
  session: SessionClaims,
  rawBody: unknown
) {
  const parsed = PushBatchSchema.parse(rawBody);
  const acceptedKeys: string[] = [];
  const duplicateKeys: string[] = [];
  const rejected: Array<{ key: string; reason: string }> = [];

  for (const op of parsed.operations) {
    const exists = await env.DB.prepare(
      'SELECT seq FROM sync_log WHERE idempotency_key = ? AND farm_id = ?'
    )
      .bind(op.idempotencyKey, session.farmId)
      .first();

    if (exists) {
      duplicateKeys.push(op.idempotencyKey);
      continue;
    }

    const p = op.payload;
    const nowIso = new Date().toISOString();

    try {
      if (op.type === 'STOCK_MOVEMENT_CREATE' || op.type === 'INVENTORY_ADJUST') {
        await env.DB.prepare(
          `INSERT OR IGNORE INTO stock_movements (
            id, idempotency_key, farm_id, item_id, entity_type, direction,
            quantity, unit_price, motif, reference_id, user_id, user_name, occurred_at, synced_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            String(p.id ?? crypto.randomUUID()),
            op.idempotencyKey,
            session.farmId,
            String(p.itemId ?? ''),
            String(p.entityType ?? 'marchandise'),
            String(p.direction ?? 'entree'),
            Number(p.signedQuantity ?? 0),
            Number(p.unitPrice ?? 0),
            String(p.motif ?? 'Mouvement'),
            p.referenceId ? String(p.referenceId) : null,
            session.sub,
            String(p.userName ?? session.displayName),
            String(p.occurredAt ?? op.createdAt),
            nowIso
          )
          .run();
      } else if (op.type === 'SALE_CREATE') {
        await env.DB.prepare(
          `INSERT OR IGNORE INTO sales (
            id, idempotency_key, farm_id, item_id, item_name, quantity, unit,
            unit_price, total_amount, client_name, occurred_at, user_id, user_name
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            String(p.id ?? crypto.randomUUID()),
            op.idempotencyKey,
            session.farmId,
            p.itemId ? String(p.itemId) : null,
            String(p.itemName ?? ''),
            Number(p.quantity ?? 0),
            String(p.unit ?? 'kg'),
            Number(p.unitPrice ?? 0),
            Number(p.totalAmount ?? 0),
            p.clientName ? String(p.clientName) : null,
            String(p.occurredAt ?? op.createdAt),
            session.sub,
            String(p.userName ?? session.displayName)
          )
          .run();
      } else if (op.type === 'EXPENSE_CREATE') {
        await env.DB.prepare(
          `INSERT OR IGNORE INTO expenses (
            id, idempotency_key, farm_id, category, description, quantity,
            unit_price, total_amount, from_stock_item_id, photo_url, occurred_at, user_id, user_name
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            String(p.id ?? crypto.randomUUID()),
            op.idempotencyKey,
            session.farmId,
            String(p.category ?? 'Autres'),
            String(p.description ?? ''),
            Number(p.quantity ?? 1),
            Number(p.unitPrice ?? 0),
            Number(p.totalAmount ?? 0),
            p.fromStockItemId ? String(p.fromStockItemId) : null,
            p.photoUrl ? String(p.photoUrl) : null,
            String(p.occurredAt ?? op.createdAt),
            session.sub,
            String(p.userName ?? session.displayName)
          )
          .run();
      } else if (op.type === 'ORDER_CREATE' || op.type === 'ORDER_RECEIVE') {
        await env.DB.prepare(
          `INSERT OR REPLACE INTO purchase_orders (
            id, idempotency_key, farm_id, order_number, supplier_name, item_id,
            item_name, quantity, unit, estimated_total, status, requested_by, created_at, received_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            String(p.id ?? crypto.randomUUID()),
            op.idempotencyKey,
            session.farmId,
            String(p.orderNumber ?? 'CMD'),
            String(p.supplierName ?? ''),
            p.itemId ? String(p.itemId) : null,
            String(p.itemName ?? ''),
            Number(p.quantity ?? 0),
            String(p.unit ?? 'kg'),
            Number(p.estimatedTotal ?? 0),
            String(p.status ?? 'demande'),
            String(p.requestedBy ?? session.displayName),
            String(p.createdAt ?? op.createdAt),
            p.receivedAt ? String(p.receivedAt) : null
          )
          .run();
      } else if (op.type === 'ORDER_DELETE') {
        const ordKey = String(p.idempotencyKey ?? p.id ?? '');
        if (ordKey) {
          await env.DB.prepare(
            'DELETE FROM purchase_orders WHERE farm_id = ? AND (idempotency_key = ? OR id = ?)'
          )
            .bind(session.farmId, ordKey, String(p.id ?? ordKey))
            .run();
        }
      } else if (op.type === 'ITEM_UPSERT') {
        await env.DB.prepare(
          `INSERT OR REPLACE INTO stock_items (
            id, farm_id, name, category, unit, unit_cost, low_stock_threshold,
            batch_number, expiry_date, storage_location, photo_url, updated_at, deleted
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
        )
          .bind(
            String(p.id),
            session.farmId,
            String(p.name),
            String(p.category ?? 'stock'),
            String(p.unit ?? 'kg'),
            Number(p.unitCost ?? 0),
            Number(p.lowStockThreshold ?? 5),
            p.batchNumber ? String(p.batchNumber) : null,
            p.expiryDate ? String(p.expiryDate) : null,
            p.storageLocation ? String(p.storageLocation) : null,
            p.photoUrl ? String(p.photoUrl) : null,
            nowIso
          )
          .run();
      } else if (op.type === 'ANIMAL_UPSERT') {
        await env.DB.prepare(
          `INSERT OR REPLACE INTO animals (
            id, farm_id, tag_code, species, breed, sex, birth_date, weight_kg, health_status, status, photo_url, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            String(p.id),
            session.farmId,
            String(p.tagCode),
            String(p.species),
            p.breed ? String(p.breed) : '',
            p.sex ? String(p.sex) : 'F',
            p.birthDate ? String(p.birthDate) : null,
            Number(p.weightKg ?? 0),
            String(p.healthStatus ?? 'Sain'),
            String(p.status ?? 'Actif'),
            p.photoUrl ? String(p.photoUrl) : null,
            nowIso
          )
          .run();
      }

      const enrichedPayload = {
        ...p,
        farmId: session.farmId,
        actorName: String(p.userName ?? p.requestedBy ?? session.displayName),
      };

      await env.DB.prepare(
        `INSERT INTO sync_log (idempotency_key, farm_id, operation_type, payload_json, user_id, device_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          op.idempotencyKey,
          session.farmId,
          op.type,
          JSON.stringify(enrichedPayload),
          session.sub,
          parsed.deviceId,
          nowIso
        )
        .run();

      acceptedKeys.push(op.idempotencyKey);
    } catch (err) {
      rejected.push({
        key: op.idempotencyKey,
        reason: err instanceof Error ? err.message : 'Erreur d’écriture D1',
      });
    }
  }

  return { acceptedKeys, duplicateKeys, rejected };
}

export async function handleSyncPull(env: Env, session: SessionClaims, cursor: number) {
  const rows = await env.DB.prepare(
    `SELECT seq, idempotency_key, operation_type, payload_json, user_id, device_id, created_at
     FROM sync_log
     WHERE farm_id = ? AND seq > ?
     ORDER BY seq ASC
     LIMIT 500`
  )
    .bind(session.farmId, cursor)
    .all<{
      seq: number;
      idempotency_key: string;
      operation_type: string;
      payload_json: string;
      user_id: string;
      device_id: string;
      created_at: string;
    }>();

  const list = rows.results ?? [];
  const nextCursor = list.length > 0 ? list[list.length - 1].seq : cursor;

  return {
    nextCursor,
    hasMore: list.length === 500,
    operations: list.map((r) => ({
      seq: r.seq,
      idempotencyKey: r.idempotency_key,
      type: r.operation_type,
      payload: JSON.parse(r.payload_json) as Record<string, unknown>,
      userId: r.user_id,
      deviceId: r.device_id,
      createdAt: r.created_at,
    })),
  };
}
