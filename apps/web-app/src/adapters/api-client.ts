import type { OptionalModuleId, OutboxOperation, SyncOperationType } from '@fermeo/core';

const PRIMARY_API = (import.meta.env.VITE_API_BASE_URL || 'https://api.ferm-eo.cv').replace(/\/$/, '');
const FALLBACK_API = 'https://fermeo-api.bcos59946.workers.dev';

let activeApiBase = PRIMARY_API;

export function getActiveApiBase(): string {
  return activeApiBase;
}

export interface PulledSyncOperation {
  seq: number;
  idempotencyKey: string;
  type: SyncOperationType;
  payload: Record<string, unknown>;
  userId?: string;
  deviceId?: string;
  createdAt: string;
}

export async function fetchWithApiFallback(path: string, init: RequestInit): Promise<Response> {
  const candidates = activeApiBase === FALLBACK_API
    ? [FALLBACK_API]
    : [PRIMARY_API, FALLBACK_API];

  let lastErr: unknown = null;
  for (const base of candidates) {
    try {
      const res = await fetch(`${base}${path}`, init);
      activeApiBase = base;
      return res;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error
    ? new Error('Impossible de joindre le serveur Ferméo. Vérifiez votre connexion Internet.')
    : new Error('Connexion au serveur impossible pour le moment.');
}

export async function apiRequest<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetchWithApiFallback(path, { ...options, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'Une erreur est survenue.' }));
    throw new Error(body.error || `Erreur serveur (${res.status}).`);
  }
  return res.json() as Promise<T>;
}

export async function pushSyncBatch(
  token: string,
  deviceId: string,
  operations: OutboxOperation[]
): Promise<{ acceptedKeys: string[]; duplicateKeys: string[]; rejected: Array<{ key: string; reason: string }> }> {
  return apiRequest('/api/protected/sync/push', {
    method: 'POST',
    body: JSON.stringify({ deviceId, operations }),
  }, token);
}

export async function pullSyncSince(
  token: string,
  cursor: number
): Promise<{ nextCursor: number; hasMore?: boolean; operations: PulledSyncOperation[] }> {
  return apiRequest(`/api/protected/sync/pull?cursor=${cursor}`, { method: 'GET' }, token);
}

export async function fetchFarmSettings(token: string): Promise<{
  name: string;
  slug: string;
  currencyCode: string;
  currencySymbol: string;
  enabledModules: OptionalModuleId[];
}> {
  return apiRequest('/api/protected/farm/settings', { method: 'GET' }, token);
}

export async function saveFarmSettings(
  token: string,
  settings: {
    name: string;
    currencyCode: string;
    currencySymbol: string;
    enabledModules: OptionalModuleId[];
  }
): Promise<{ ok: boolean }> {
  return apiRequest('/api/protected/farm/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  }, token);
}
