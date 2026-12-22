#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
}

function write(rel, content) {
  fs.writeFileSync(path.join(ROOT, rel), content, 'utf8');
}

function patchOnce(rel, marker, search, replacement, label) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    console.log(`[SKIP] ${label} (${rel} absent)`);
    return;
  }
  let txt = read(rel);
  if (txt.includes(marker)) {
    console.log(`[SKIP] ${label} (deja applique)`);
    return;
  }
  const needles = Array.isArray(search) ? search : [search];
  let matched = false;
  for (const n of needles) {
    const cleanNeedle = n.replace(/\r\n/g, '\n');
    if (txt.includes(cleanNeedle)) {
      txt = txt.replace(cleanNeedle, replacement.replace(/\r\n/g, '\n'));
      matched = true;
      break;
    }
  }
  if (!matched) {
    throw new Error(`Ancre introuvable dans ${rel} pour: ${label}`);
  }
  write(rel, txt);
  console.log(`[OK] ${label}`);
}

// 1) Version 1.3.2 dans .env.example & updater.ts
if (fs.existsSync(path.join(ROOT, '.env.example'))) {
  let envTxt = read('.env.example');
  envTxt = /^VITE_APP_VERSION=/m.test(envTxt)
    ? envTxt.replace(/^VITE_APP_VERSION=.*/m, 'VITE_APP_VERSION=1.3.2')
    : envTxt + '\nVITE_APP_VERSION=1.3.2\n';
  write('.env.example', envTxt);
  console.log('[OK] .env.example -> VITE_APP_VERSION=1.3.2');
}

if (fs.existsSync(path.join(ROOT, 'apps/web-app/src/adapters/updater.ts'))) {
  const upTxt = read('apps/web-app/src/adapters/updater.ts').replace(/['"]1\.3\.[01]['"]/g, "'1.3.2'");
  write('apps/web-app/src/adapters/updater.ts', upTxt);
  console.log('[OK] updater.ts -> 1.3.2');
}

// 2) CORS Windows Tauri + route wildcard *.ferm-eo.cv
patchOnce(
  'apps/api-worker/wrangler.toml',
  'http://tauri.localhost',
  'tauri://localhost',
  'tauri://localhost,http://tauri.localhost,https://tauri.localhost',
  'api-worker CORS http://tauri.localhost'
);

if (fs.existsSync(path.join(ROOT, 'apps/subdomain-router/wrangler.toml'))) {
  let sr = read('apps/subdomain-router/wrangler.toml');
  if (!sr.includes('[[routes]]')) {
    sr += '\n[[routes]]\npattern = "*.ferm-eo.cv/*"\nzone_name = "ferm-eo.cv"\n';
    write('apps/subdomain-router/wrangler.toml', sr);
    console.log('[OK] subdomain-router route *.ferm-eo.cv/*');
  } else {
    console.log('[SKIP] subdomain-router route (deja applique)');
  }
}

// 3) API Worker : GET /api/protected/farm/settings + DELETE /api/protected/account + DELETE /api/admin/farms/:farmId
patchOnce(
  'apps/api-worker/src/index.ts',
  "app.get('/api/protected/farm/settings'",
  "app.put('/api/protected/farm/settings', async (c) => {",
  `app.get('/api/protected/farm/settings', async (c) => {
  const session = c.get('session');
  const farm = await c.env.DB.prepare(
    'SELECT id, slug, name, currency_code, currency_symbol, enabled_modules_json FROM farms WHERE id = ?'
  )
    .bind(session.farmId)
    .first<{
      id: string;
      slug: string;
      name: string;
      currency_code: string;
      currency_symbol: string;
      enabled_modules_json: string;
    }>();
  if (!farm) return c.json({ error: 'Exploitation introuvable.' }, 404);
  let enabledModules: string[] = [];
  try {
    enabledModules = JSON.parse(farm.enabled_modules_json || '[]') as string[];
  } catch {
    enabledModules = [];
  }
  return c.json({
    name: farm.name,
    slug: farm.slug,
    currencyCode: farm.currency_code,
    currencySymbol: farm.currency_symbol,
    enabledModules,
  });
});

app.put('/api/protected/farm/settings', async (c) => {`,
  'API GET /api/protected/farm/settings'
);

patchOnce(
  'apps/api-worker/src/index.ts',
  "app.delete('/api/protected/account'",
  `  return c.json({ ok: true });
});

// ============================================================================
// PORTAIL SUPER ADMIN NODEXIA`,
  `  return c.json({ ok: true });
});

async function deleteR2Prefix(env: Env, prefix: string): Promise<void> {
  let cursor: string | undefined;
  do {
    const listed = await env.STORAGE.list({ prefix, cursor });
    if (listed.objects.length > 0) {
      await env.STORAGE.delete(listed.objects.map((o) => o.key));
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

async function purgeFarmCompletely(env: Env, farmId: string, farmSlug: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM farm_invitations WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM stock_movements WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM sales WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM expenses WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM animals WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM purchase_orders WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM inventory_counts WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM stock_items WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM farm_devices WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM sync_log WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM users WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM farms WHERE id = ?').bind(farmId),
  ]);
  await Promise.allSettled([
    deleteR2Prefix(env, \`farms/\${farmId}/\`),
    deleteR2Prefix(env, \`backups/\${farmSlug}/\`),
  ]);
}

app.delete('/api/protected/account', async (c) => {
  const session = c.get('session');
  const body = z
    .object({
      scope: z.enum(['user', 'farm']).default('user'),
      confirmSlug: z.string().optional(),
    })
    .parse(await c.req.json().catch(() => ({})));

  const farm = await c.env.DB.prepare('SELECT id, slug, name FROM farms WHERE id = ?')
    .bind(session.farmId)
    .first<{ id: string; slug: string; name: string }>();
  if (!farm) return c.json({ error: 'Exploitation introuvable.' }, 404);

  if (body.scope === 'farm') {
    if (session.role !== 'admin') {
      return c.json({ error: 'Seul un administrateur peut fermer définitivement toute la ferme.' }, 403);
    }
    if ((body.confirmSlug || '').trim().toLowerCase() !== farm.slug.toLowerCase()) {
      return c.json({ error: \`Tapez exactement "\${farm.slug}" pour confirmer la fermeture de la ferme.\` }, 400);
    }
    await purgeFarmCompletely(c.env, farm.id, farm.slug);
    await sendResendEmail(c.env, {
      to: session.email,
      subject: \`Confirmation de suppression de la ferme \${farm.name} — Ferméo\`,
      html: buildBrandedEmailHtml({
        eyebrow: 'Suppression de compte',
        title: \`Exploitation \${farm.name} supprimée\`,
        bodyHtml: \`<p>Bonjour \${session.displayName},</p><p>Votre exploitation <strong>\${farm.name}</strong>, l’ensemble de ses données, ses sauvegardes ainsi que le sous-domaine <strong>\${farm.slug}.ferm-eo.cv</strong> ont été définitivement supprimés.</p>\`,
      }),
    });
    return c.json({ ok: true, deletedScope: 'farm', releasedSubdomain: \`\${farm.slug}.ferm-eo.cv\` });
  }

  const membersRes = await c.env.DB.prepare('SELECT id, role FROM users WHERE farm_id = ?')
    .bind(farm.id)
    .all<{ id: string; role: string }>();
  const members = membersRes.results || [];
  const otherMembers = members.filter((m) => m.id !== session.sub);
  const otherAdmins = otherMembers.filter((m) => m.role === 'admin');

  if (otherMembers.length === 0) {
    await purgeFarmCompletely(c.env, farm.id, farm.slug);
    return c.json({ ok: true, deletedScope: 'farm', releasedSubdomain: \`\${farm.slug}.ferm-eo.cv\` });
  }

  if (session.role === 'admin' && otherAdmins.length === 0) {
    return c.json(
      { error: 'Vous êtes le seul administrateur. Nommez un autre administrateur dans Équipe & rôles, ou fermez toute la ferme.' },
      400
    );
  }

  await c.env.DB.prepare('DELETE FROM users WHERE id = ? AND farm_id = ?')
    .bind(session.sub, farm.id)
    .run();
  return c.json({ ok: true, deletedScope: 'user' });
});

// ============================================================================
// PORTAIL SUPER ADMIN NODEXIA`,
  'API DELETE /api/protected/account'
);

patchOnce(
  'apps/api-worker/src/index.ts',
  "app.delete('/api/admin/farms/:farmId'",
  `  if (!mailRes.sent) return c.json({ error: mailRes.reason || 'Envoi impossible.' }, 400);
  return c.json({ ok: true });
});

export default {`,
  `  if (!mailRes.sent) return c.json({ error: mailRes.reason || 'Envoi impossible.' }, 400);
  return c.json({ ok: true });
});

app.delete('/api/admin/farms/:farmId', async (c) => {
  const farmId = c.req.param('farmId');
  const farm = await c.env.DB.prepare('SELECT id, slug, name FROM farms WHERE id = ?')
    .bind(farmId)
    .first<{ id: string; slug: string; name: string }>();
  if (!farm) return c.json({ error: 'Ferme introuvable.' }, 404);
  await purgeFarmCompletely(c.env, farm.id, farm.slug);
  return c.json({ ok: true, deletedSlug: farm.slug });
});

export default {`,
  'API DELETE /api/admin/farms/:farmId'
);

// 4) AdminView : bouton Supprimer une ferme
patchOnce(
  'apps/web-app/src/components/SupportAndAdminView.tsx',
  'Trash, Users',
  "import { Buildings, ChatCircleDots, EnvelopeSimple, PaperPlaneTilt, ShieldCheck, Users } from '@phosphor-icons/react';",
  "import { Buildings, ChatCircleDots, EnvelopeSimple, PaperPlaneTilt, ShieldCheck, Trash, Users } from '@phosphor-icons/react';",
  'AdminView import Trash'
);

patchOnce(
  'apps/web-app/src/components/SupportAndAdminView.tsx',
  'async function handleDeleteFarm(',
  '  async function handleDirectEmail(e: FormEvent) {',
  `  async function handleDeleteFarm(farmId: string, farmName: string, farmSlug: string) {
    if (!window.confirm(\`Supprimer définitivement la ferme "\${farmName}" et désactiver \${farmSlug}.ferm-eo.cv ?\`)) return;
    try {
      await apiRequest(\`/api/admin/farms/\${farmId}\`, { method: 'DELETE' }, user.token);
      toast.success(\`Ferme "\${farmName}" et sous-domaine \${farmSlug}.ferm-eo.cv supprimés.\`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur lors de la suppression.');
    }
  }

  async function handleDirectEmail(e: FormEvent) {`,
  'AdminView handleDeleteFarm'
);

patchOnce(
  'apps/web-app/src/components/SupportAndAdminView.tsx',
  'handleDeleteFarm(f.id',
  `            <thead><tr><th>Ferme</th><th>Propriétaire</th><th>Membres</th><th>Devise</th><th>Créée le</th></tr></thead>
            <tbody>
              {data.farms.map((f) => (
                <tr key={f.id}>
                  <td><strong>{f.name}</strong><div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{f.slug}.ferm-eo.cv</div></td>
                  <td>{f.owner_email || '—'}</td>
                  <td className="mono-num">{f.members_count}</td>
                  <td className="mono-num">{f.currency_code}</td>
                  <td className="mono-num">{f.created_at.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>`,
  `            <thead><tr><th>Ferme</th><th>Propriétaire</th><th>Membres</th><th>Devise</th><th>Créée le</th><th>Action</th></tr></thead>
            <tbody>
              {data.farms.map((f) => (
                <tr key={f.id}>
                  <td><strong>{f.name}</strong><div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{f.slug}.ferm-eo.cv</div></td>
                  <td>{f.owner_email || '—'}</td>
                  <td className="mono-num">{f.members_count}</td>
                  <td className="mono-num">{f.currency_code}</td>
                  <td className="mono-num">{f.created_at.slice(0, 10)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ color: 'var(--danger-text, #ef4444)' }}
                      onClick={() => void handleDeleteFarm(f.id, f.name, f.slug)}
                    >
                      <Trash size={14} />
                      <span>Supprimer</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>`,
  'AdminView table delete button'
);

// 5) App.tsx : Synchro bidirectionnelle temps réel + Vraies notifications + Widgets Android & Windows + Suppression compte
const APP = 'apps/web-app/src/App.tsx';

patchOnce(
  APP,
  'useRef, useState',
  "import { useCallback, useEffect, useMemo, useState } from 'react';",
  "import { useCallback, useEffect, useMemo, useRef, useState } from 'react';",
  'App.tsx useRef import'
);

patchOnce(
  APP,
  'pullSyncSince',
  [
    "import { pushSyncBatch } from './adapters/api-client';",
    "import { apiRequest, pushSyncBatch } from './adapters/api-client';",
  ],
  `import {
  apiRequest,
  fetchFarmSettings,
  pullSyncSince,
  pushSyncBatch,
  saveFarmSettings,
  type PulledSyncOperation,
} from './adapters/api-client';
import {
  getSystemNotificationPermission,
  requestSystemNotificationPermission,
  sendSystemNotification,
  type NotifPermissionState,
} from './adapters/notifications';
import {
  isAndroidWidgetSupported,
  isDesktopWidgetSupported,
  pushAndroidHomeWidget,
  setWindowsMiniWidgetMode,
} from './adapters/widget';
import { DesktopMiniWidget } from './components/DesktopMiniWidget';`,
  'App.tsx sync + notifications + widget imports'
);

patchOnce(
  APP,
  'ActivityNotification',
  "import { NotificationCenter } from './components/NotificationCenter';",
  "import { NotificationCenter, type ActivityNotification } from './components/NotificationCenter';",
  'App.tsx ActivityNotification import'
);

patchOnce(
  APP,
  'applyRemoteOperationsToLocalDb',
  'export default function App() {',
  `async function applyRemoteOperationsToLocalDb(farmId: string, operations: PulledSyncOperation[]): Promise<number> {
  let applied = 0;
  for (const op of operations) {
    const p = op.payload || {};
    try {
      if (op.type === 'ITEM_UPSERT' && p.id) {
        await localDb.items.put({ ...(p as unknown as StockItem), farmId });
        applied++;
      } else if ((op.type === 'STOCK_MOVEMENT_CREATE' || op.type === 'INVENTORY_ADJUST') && (p.idempotencyKey || op.idempotencyKey)) {
        await localDb.movements.put({
          ...(p as unknown as StockMovement),
          idempotencyKey: String(p.idempotencyKey || op.idempotencyKey),
          farmId,
        });
        applied++;
      } else if (op.type === 'SALE_CREATE' && (p.idempotencyKey || op.idempotencyKey)) {
        await localDb.sales.put({
          ...(p as unknown as SaleRecord),
          idempotencyKey: String(p.idempotencyKey || op.idempotencyKey),
          farmId,
        });
        applied++;
      } else if (op.type === 'EXPENSE_CREATE' && (p.idempotencyKey || op.idempotencyKey)) {
        await localDb.expenses.put({
          ...(p as unknown as ExpenseRecord),
          idempotencyKey: String(p.idempotencyKey || op.idempotencyKey),
          farmId,
        });
        applied++;
      } else if (op.type === 'ANIMAL_UPSERT' && p.id) {
        await localDb.animals.put({ ...(p as unknown as AnimalRecord), farmId });
        applied++;
      } else if ((op.type === 'ORDER_CREATE' || op.type === 'ORDER_RECEIVE') && (p.idempotencyKey || op.idempotencyKey)) {
        await localDb.orders.put({
          ...(p as unknown as PurchaseOrder),
          idempotencyKey: String(p.idempotencyKey || op.idempotencyKey),
          farmId,
        });
        applied++;
      } else if (op.type === 'ORDER_DELETE') {
        const key = String(p.idempotencyKey || '');
        if (key) await localDb.orders.delete(key);
        else if (p.id) await localDb.orders.where('id').equals(String(p.id)).delete();
        applied++;
      } else if (op.type === 'CLIENT_UPSERT' && p.id) {
        await localDb.clients.put({ ...(p as unknown as ClientRecord), farmId });
        applied++;
      } else if (op.type === 'CLIENT_DELETE' && p.id) {
        await localDb.clients.delete(String(p.id));
        applied++;
      } else if (op.type === 'CUSTOM_MODULE_UPSERT' && p.id) {
        await localDb.customModules.put({ ...(p as unknown as CustomModuleDef), farmId });
        applied++;
      } else if (op.type === 'CUSTOM_MODULE_DELETE' && p.id) {
        await localDb.customModules.delete(String(p.id));
        await localDb.customEntries.where('moduleId').equals(String(p.id)).delete();
        applied++;
      } else if (op.type === 'CUSTOM_ENTRY_CREATE' && p.id) {
        await localDb.customEntries.put({ ...(p as unknown as CustomModuleEntry), farmId });
        applied++;
      } else if (op.type === 'CUSTOM_ENTRY_DELETE' && p.id) {
        await localDb.customEntries.delete(String(p.id));
        applied++;
      }
    } catch {
      // Ignore une opération malformée sans bloquer le lot
    }
  }
  return applied;
}

function describeRemoteOperation(op: PulledSyncOperation, currency: CurrencyConfig): { title: string; detail: string } | null {
  const p = op.payload || {};
  const actor = String(p.actorName || p.userName || p.requestedBy || 'Équipe');
  if (op.type === 'SALE_CREATE') {
    const total = Number(p.totalAmount || 0);
    return {
      title: 'Nouvelle vente enregistrée',
      detail: \`\${actor} · \${p.quantity ?? ''} \${p.unit ?? ''} \${p.itemName ?? ''} (\${formatCurrency(total, currency)})\`.trim(),
    };
  }
  if (op.type === 'EXPENSE_CREATE') {
    const total = Number(p.totalAmount || 0);
    return {
      title: 'Nouvelle dépense',
      detail: \`\${actor} · \${p.description ?? p.category ?? 'Dépense'} (\${formatCurrency(total, currency)})\`,
    };
  }
  if (op.type === 'STOCK_MOVEMENT_CREATE') {
    const dir = p.direction === 'sortie' ? 'Sortie' : 'Entrée';
    const qty = Math.abs(Number(p.signedQuantity || 0));
    return {
      title: \`\${dir} de stock\`,
      detail: \`\${actor} · \${qty} \${p.unit ?? ''} \${p.itemName ?? ''} — \${p.motif ?? ''}\`.trim(),
    };
  }
  if (op.type === 'ITEM_UPSERT') {
    return { title: 'Article ajouté / mis à jour', detail: \`\${actor} · \${p.name ?? 'Article'}\` };
  }
  if (op.type === 'ANIMAL_UPSERT') {
    return { title: 'Fiche animal mise à jour', detail: \`\${actor} · \${p.tagCode ?? ''} (\${p.species ?? ''})\`.trim() };
  }
  if (op.type === 'ORDER_CREATE') {
    return { title: 'Nouvelle demande de commande', detail: \`\${actor} · \${p.itemName ?? ''} (\${p.quantity ?? ''})\` };
  }
  if (op.type === 'CLIENT_UPSERT') {
    return { title: 'Nouveau client enregistré', detail: \`\${actor} · \${p.name ?? ''}\` };
  }
  if (op.type === 'CUSTOM_MODULE_UPSERT') {
    return { title: 'Nouveau module créé', detail: \`\${actor} · \${p.name ?? ''}\` };
  }
  if (op.type === 'CUSTOM_ENTRY_CREATE') {
    return { title: 'Nouvelle saisie module', detail: \`\${actor} · \${p.title ?? ''}\` };
  }
  return null;
}

export default function App() {`,
  'App.tsx remote sync helpers'
);

patchOnce(
  APP,
  'syncLockRef',
  '  const [notifOpen, setNotifOpen] = useState(false);',
  `  const [notifOpen, setNotifOpen] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotifPermissionState>('prompt');
  const [notifEnabled, setNotifEnabled] = useState<boolean>(() => localStorage.getItem('fermeo_notifications_enabled') !== 'false');
  const [activityFeed, setActivityFeed] = useState<ActivityNotification[]>(() => {
    try { return JSON.parse(localStorage.getItem('fermeo_activity_feed') || '[]') as ActivityNotification[]; } catch { return []; }
  });
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [widgetMode, setWidgetMode] = useState(false);
  const syncLockRef = useRef(false);
  const initialPullDoneFarmRef = useRef<string | null>(null);`,
  'App.tsx sync + notif + widget states'
);

patchOnce(
  APP,
  'deleteConfirmSlug',
  '  const [widgetMode, setWidgetMode] = useState(false);',
  `  const [widgetMode, setWidgetMode] = useState(false);
  const [deleteConfirmSlug, setDeleteConfirmSlug] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);`,
  'App.tsx deleteConfirmSlug states'
);

patchOnce(
  APP,
  'forceFullPull?: boolean',
  `  const syncPendingNow = useCallback(async () => {
    if (!user || !navigator.onLine || user.isDemoMode) return;
    const pending = await localDb.outbox.where('farmId').equals(user.farmId).toArray();
    if (pending.length === 0) return;

    setIsSyncing(true);
    try {
      const res = await pushSyncBatch(user.token, getOrCreateDeviceId(), pending);
      const settled = [...res.acceptedKeys, ...res.duplicateKeys];
      if (settled.length > 0) {
        await localDb.outbox.bulkDelete(settled);
        toast.success(\`\${settled.length} opération(s) synchronisée(s).\`);
      }
      await reloadLocalFarm(user.farmId);
    } catch {
      // Reste en attente et retentera au retour du réseau
    } finally {
      setIsSyncing(false);
    }
  }, [user, reloadLocalFarm]);

  useEffect(() => {
    const onUp = () => {
      setIsOnline(true);
      toast.info('Connexion rétablie — synchronisation en cours.');
      void syncPendingNow();
    };
    const onDown = () => {
      setIsOnline(false);
      toast.warning('Mode hors ligne : vos saisies restent enregistrées sur cet appareil.');
    };
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, [syncPendingNow]);

  useEffect(() => {
    if (user) {
      localStorage.setItem('fermeo_session', JSON.stringify(user));
      void reloadLocalFarm(user.farmId);
      void checkRemoteUpdate().then((u) => { if (u?.hasUpdate) setRemoteUpdate(u); });
    }
  }, [user, reloadLocalFarm]);`,
  `  useEffect(() => {
    localStorage.setItem('fermeo_activity_feed', JSON.stringify(activityFeed.slice(0, 25)));
  }, [activityFeed]);

  useEffect(() => {
    localStorage.setItem('fermeo_notifications_enabled', notifEnabled ? 'true' : 'false');
  }, [notifEnabled]);

  useEffect(() => {
    void getSystemNotificationPermission().then(setNotifPerm);
  }, []);

  const syncPendingNow = useCallback(async (opts?: { silent?: boolean; forceFullPull?: boolean }) => {
    if (!user || !navigator.onLine || user.isDemoMode) return;
    if (syncLockRef.current) return;
    syncLockRef.current = true;
    setIsSyncing(true);

    const myDeviceId = getOrCreateDeviceId();
    const cursorKey = \`fermeo_sync_cursor_\${user.farmId}\`;

    try {
      if (opts?.forceFullPull) {
        const [allItems, allMovs, allSales, allExps, allAnimals, allOrders, allClients, allMods, allEntries] = await Promise.all([
          localDb.items.where('farmId').equals(user.farmId).toArray(),
          localDb.movements.where('farmId').equals(user.farmId).toArray(),
          localDb.sales.where('farmId').equals(user.farmId).toArray(),
          localDb.expenses.where('farmId').equals(user.farmId).toArray(),
          localDb.animals.where('farmId').equals(user.farmId).toArray(),
          localDb.orders.where('farmId').equals(user.farmId).toArray(),
          localDb.clients.where('farmId').equals(user.farmId).toArray(),
          localDb.customModules.where('farmId').equals(user.farmId).toArray(),
          localDb.customEntries.where('farmId').equals(user.farmId).toArray(),
        ]);
        const nowIso = new Date().toISOString();
        const backfill: Array<Parameters<typeof localDb.outbox.put>[0]> = [];
        for (const it of allItems) backfill.push({ idempotencyKey: \`bf-item-\${it.id}\`, farmId: user.farmId, type: 'ITEM_UPSERT', payload: it, createdAt: nowIso, retryCount: 0 });
        for (const mv of allMovs) backfill.push({ idempotencyKey: mv.idempotencyKey, farmId: user.farmId, type: 'STOCK_MOVEMENT_CREATE', payload: mv, createdAt: mv.occurredAt || nowIso, retryCount: 0 });
        for (const sl of allSales) backfill.push({ idempotencyKey: sl.idempotencyKey, farmId: user.farmId, type: 'SALE_CREATE', payload: sl, createdAt: sl.occurredAt || nowIso, retryCount: 0 });
        for (const ex of allExps) backfill.push({ idempotencyKey: ex.idempotencyKey, farmId: user.farmId, type: 'EXPENSE_CREATE', payload: ex, createdAt: ex.occurredAt || nowIso, retryCount: 0 });
        for (const an of allAnimals) backfill.push({ idempotencyKey: \`bf-animal-\${an.id}\`, farmId: user.farmId, type: 'ANIMAL_UPSERT', payload: an, createdAt: nowIso, retryCount: 0 });
        for (const od of allOrders) backfill.push({ idempotencyKey: od.idempotencyKey, farmId: user.farmId, type: 'ORDER_CREATE', payload: od, createdAt: od.createdAt || nowIso, retryCount: 0 });
        for (const cl of allClients) backfill.push({ idempotencyKey: \`bf-client-\${cl.id}\`, farmId: user.farmId, type: 'CLIENT_UPSERT', payload: cl, createdAt: cl.createdAt || nowIso, retryCount: 0 });
        for (const cm of allMods) backfill.push({ idempotencyKey: \`bf-mod-\${cm.id}\`, farmId: user.farmId, type: 'CUSTOM_MODULE_UPSERT', payload: cm, createdAt: cm.createdAt || nowIso, retryCount: 0 });
        for (const ce of allEntries) backfill.push({ idempotencyKey: \`bf-ce-\${ce.id}\`, farmId: user.farmId, type: 'CUSTOM_ENTRY_CREATE', payload: ce, createdAt: ce.occurredAt || nowIso, retryCount: 0 });
        if (backfill.length > 0) await localDb.outbox.bulkPut(backfill);
      }

      const pending = await localDb.outbox.where('farmId').equals(user.farmId).toArray();
      let pushedCount = 0;
      if (pending.length > 0) {
        for (let i = 0; i < pending.length; i += 100) {
          const chunk = pending.slice(i, i + 100);
          const res = await pushSyncBatch(user.token, myDeviceId, chunk);
          const settled = [...res.acceptedKeys, ...res.duplicateKeys];
          if (settled.length > 0) {
            await localDb.outbox.bulkDelete(settled);
            pushedCount += res.acceptedKeys.length;
          }
          if (res.rejected.length > 0 && !opts?.silent) {
            toast.warning(\`Certaines saisies n’ont pas pu être synchronisées : \${res.rejected[0].reason}\`);
          }
        }
      }

      const isInitialForFarm = initialPullDoneFarmRef.current !== user.farmId;
      let cursor = opts?.forceFullPull ? 0 : Number(localStorage.getItem(cursorKey) || '0');
      if (!Number.isFinite(cursor) || cursor < 0) cursor = 0;

      let totalPulled = 0;
      const remoteFromOthers: PulledSyncOperation[] = [];
      let safetyLoops = 0;

      while (safetyLoops < 20) {
        safetyLoops++;
        const pull = await pullSyncSince(user.token, cursor);
        if (!pull.operations || pull.operations.length === 0) break;

        await applyRemoteOperationsToLocalDb(user.farmId, pull.operations);
        totalPulled += pull.operations.length;

        for (const op of pull.operations) {
          if (op.deviceId && op.deviceId !== myDeviceId) {
            remoteFromOthers.push(op);
          }
        }

        if (pull.nextCursor <= cursor) break;
        cursor = pull.nextCursor;
        localStorage.setItem(cursorKey, String(cursor));
        if (!pull.hasMore && pull.operations.length < 500) break;
      }

      initialPullDoneFarmRef.current = user.farmId;

      if (isInitialForFarm || opts?.forceFullPull) {
        try {
          const srvSettings = await fetchFarmSettings(user.token);
          const matchedCur = CURRENCIES.find((c) => c.code === srvSettings.currencyCode);
          if (matchedCur) setCurrency(matchedCur);
          if (Array.isArray(srvSettings.enabledModules) && srvSettings.enabledModules.length > 0) {
            setEnabledModules(srvSettings.enabledModules);
          }
        } catch {
          // Ignore si hors ligne
        }
      }

      await reloadLocalFarm(user.farmId);
      setLastSyncedAt(new Date().toISOString());

      if (!isInitialForFarm && !opts?.forceFullPull && remoteFromOthers.length > 0) {
        const described = remoteFromOthers
          .map((op) => ({ op, info: describeRemoteOperation(op, currency) }))
          .filter((x): x is { op: PulledSyncOperation; info: { title: string; detail: string } } => Boolean(x.info));

        if (described.length > 0) {
          const newItems: ActivityNotification[] = described.slice(-8).reverse().map(({ op, info }) => ({
            id: op.idempotencyKey,
            title: info.title,
            detail: info.detail,
            createdAt: op.createdAt,
          }));
          setActivityFeed((prev) => {
            const seen = new Set(prev.map((x) => x.id));
            return [...newItems.filter((n) => !seen.has(n.id)), ...prev].slice(0, 25);
          });

          const latest = described[described.length - 1].info;
          const notifTitle = described.length === 1
            ? \`Ferméo · \${latest.title}\`
            : \`Ferméo · \${described.length} nouvelles opérations\`;
          const notifBody = described.length === 1
            ? latest.detail
            : \`\${latest.title} (\${latest.detail}) et \${described.length - 1} autre(s).\`;

          toast.info(notifTitle, { description: notifBody, duration: 5500 });
          void sendSystemNotification(notifTitle, notifBody, \`sync-\${cursor}\`);
        }
      } else if (!opts?.silent && (pushedCount > 0 || totalPulled > 0 || opts?.forceFullPull)) {
        toast.success(
          opts?.forceFullPull
            ? \`Synchronisation complète terminée (\${totalPulled} opération(s) récupérée(s)).\`
            : totalPulled > 0
              ? \`Synchronisé (\${pushedCount} envoyée(s), \${totalPulled} reçue(s)).\`
              : \`\${pushedCount} opération(s) synchronisée(s).\`
        );
      }
    } catch (err) {
      if (!opts?.silent) {
        toast.error(err instanceof Error ? err.message : 'Synchronisation impossible pour le moment.');
      }
    } finally {
      syncLockRef.current = false;
      setIsSyncing(false);
    }
  }, [user, reloadLocalFarm, currency]);

  useEffect(() => {
    const onUp = () => {
      setIsOnline(true);
      toast.info('Connexion rétablie — synchronisation en cours.');
      void syncPendingNow({ silent: true });
    };
    const onDown = () => {
      setIsOnline(false);
      toast.warning('Mode hors ligne : vos saisies restent enregistrées sur cet appareil.');
    };
    const onFocusOrVisible = () => {
      if (!document.hidden && navigator.onLine) {
        void syncPendingNow({ silent: true });
      }
    };
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [syncPendingNow]);

  useEffect(() => {
    if (!user) return;
    localStorage.setItem('fermeo_session', JSON.stringify(user));
    void reloadLocalFarm(user.farmId);
    void checkRemoteUpdate().then((u) => { if (u?.hasUpdate) setRemoteUpdate(u); });

    if (!user.isDemoMode) {
      void syncPendingNow({ silent: true });
      const poll = window.setInterval(() => {
        if (navigator.onLine && !document.hidden) {
          void syncPendingNow({ silent: true });
        }
      }, 15_000);
      return () => window.clearInterval(poll);
    }
  }, [user, reloadLocalFarm, syncPendingNow]);`,
  'App.tsx full bidirectional sync + 15s polling'
);

patchOnce(
  APP,
  'alert-${top.id}',
  `      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try { new Notification(\`Ferméo · \${top.title}\`, { body: top.detail }); } catch { /* ignore */ }
      }`,
  `      void sendSystemNotification(\`Ferméo · \${top.title}\`, top.detail, \`alert-\${top.id}\`);`,
  'App.tsx real native alert notifications'
);

// Sync live KPIs into Android Home Screen Widget
patchOnce(
  APP,
  'pushAndroidHomeWidget({',
  '  const syncLabel = formatSyncStatusLabel({',
  `  useEffect(() => {
    if (!user || !summary || !isAndroidWidgetSupported()) return;
    const net = summary.monthlySales - summary.monthlyExpenses;
    void pushAndroidHomeWidget({
      farmName: user.farmName || 'Ferméo',
      salesText: formatCurrency(summary.monthlySales, currency),
      expensesText: formatCurrency(summary.monthlyExpenses, currency),
      netText: formatCurrency(net, currency),
      alertsText: activeAlerts.length > 0 ? \`\${activeAlerts.length} alerte(s)\` : 'Tout OK',
      syncText: lastSyncedAt ? \`Synchro \${lastSyncedAt.slice(11, 16)}\` : (isOnline ? 'Synchronisé' : 'Hors ligne'),
    });
  }, [user, summary, currency, activeAlerts.length, lastSyncedAt, isOnline]);

  const syncLabel = formatSyncStatusLabel({`,
  'App.tsx Android Home Screen Widget live updater'
);

patchOnce(
  APP,
  '    lastSyncedAt,',
  '    lastSyncedAt: null,',
  '    lastSyncedAt,',
  'App.tsx syncLabel lastSyncedAt'
);

// Render DesktopMiniWidget when compact widget mode is active on Windows
patchOnce(
  APP,
  '<DesktopMiniWidget',
  '  if (user.needsOnboarding && !user.isDemoMode) {',
  `  if (widgetMode && summary) {
    const net = summary.monthlySales - summary.monthlyExpenses;
    return (
      <>
        <Toaster position="bottom-right" expand={false} richColors closeButton theme={theme} />
        <DesktopMiniWidget
          farmName={user.farmName}
          salesText={formatCurrency(summary.monthlySales, currency)}
          expensesText={formatCurrency(summary.monthlyExpenses, currency)}
          netText={formatCurrency(net, currency)}
          alertsCount={activeAlerts.length}
          syncLabel={syncLabel}
          isSyncing={isSyncing}
          onSyncNow={() => void syncPendingNow()}
          onExpandToTab={(tab) => {
            void handleToggleDesktopWidget(false);
            openView(tab);
          }}
        />
      </>
    );
  }

  if (user.needsOnboarding && !user.isDemoMode) {`,
  'App.tsx DesktopMiniWidget render branch'
);

// Sync auto-created clients, clients, orders, custom modules, custom entries
patchOnce(
  APP,
  "enqueueAndPersist('CLIENT_UPSERT', autoCli",
  `    if (cleanClientName && !clients.some((c) => normalizeText(c.name) === normalizeText(cleanClientName))) {
      await localDb.clients.put({
        id: \`cli_\${generateIdempotencyKey().slice(0, 12)}\`,
        farmId: user!.farmId,
        name: cleanClientName,
        phone: '',
        createdAt: new Date().toISOString(),
      });
    }`,
  `    if (cleanClientName && !clients.some((c) => normalizeText(c.name) === normalizeText(cleanClientName))) {
      const cliKey = generateIdempotencyKey();
      const autoCli: ClientRecord = {
        id: \`cli_\${cliKey.slice(0, 12)}\`,
        farmId: user!.farmId,
        name: cleanClientName,
        phone: '',
        createdAt: new Date().toISOString(),
      };
      await localDb.clients.put(autoCli);
      await enqueueAndPersist('CLIENT_UPSERT', autoCli, cliKey);
    }`,
  'App.tsx sync auto-created client in sale'
);

patchOnce(
  APP,
  "enqueueAndPersist('CLIENT_DELETE'",
  `  async function handleAddClient() {
    if (!clientName.trim()) { toast.error('Indiquez le nom du client.'); return; }
    if (duplicateClient) { toast.warning(\`Client déjà enregistré : \${duplicateClient.name}.\`); return; }
    const rec: ClientRecord = {
      id: \`cli_\${generateIdempotencyKey().slice(0, 12)}\`,
      farmId: user!.farmId,
      name: clientName.trim(),
      phone: clientPhone.trim(),
      location: clientLocation.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    await localDb.clients.put(rec);
    await reloadLocalFarm(user!.farmId);
    setClientName(''); setClientPhone(''); setClientLocation('');
    toast.success(\`Client « \${rec.name} » ajouté.\`);
  }

  async function handleDeleteClient(client: ClientRecord) {
    await localDb.clients.delete(client.id);
    await reloadLocalFarm(user!.farmId);
    toast.info(\`Client « \${client.name} » retiré.\`);
  }`,
  `  async function handleAddClient() {
    if (!clientName.trim()) { toast.error('Indiquez le nom du client.'); return; }
    if (duplicateClient) { toast.warning(\`Client déjà enregistré : \${duplicateClient.name}.\`); return; }
    const key = generateIdempotencyKey();
    const rec: ClientRecord = {
      id: \`cli_\${key.slice(0, 12)}\`,
      farmId: user!.farmId,
      name: clientName.trim(),
      phone: clientPhone.trim(),
      location: clientLocation.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    await localDb.clients.put(rec);
    await enqueueAndPersist('CLIENT_UPSERT', rec, key);
    setClientName(''); setClientPhone(''); setClientLocation('');
    toast.success(\`Client « \${rec.name} » ajouté.\`);
  }

  async function handleDeleteClient(client: ClientRecord) {
    await localDb.clients.delete(client.id);
    await enqueueAndPersist('CLIENT_DELETE', { id: client.id }, generateIdempotencyKey());
    toast.info(\`Client « \${client.name} » retiré.\`);
  }`,
  'App.tsx sync clients add/delete'
);

patchOnce(
  APP,
  "enqueueAndPersist('CUSTOM_ENTRY_DELETE'",
  `  async function handleDeleteOrder(order: PurchaseOrder) {
    await localDb.orders.delete(order.idempotencyKey);
    await reloadLocalFarm(user!.farmId);
    toast.info(\`Demande \${order.orderNumber} retirée.\`);
  }

  // Création d'un module personnalisé par l'utilisateur
  async function handleCreateCustomModule() {
    const clean = cmName.trim();
    if (!clean) { toast.error('Donnez un nom à votre module (ex : Pisciculture, Poulailler…).'); return; }
    if (customModules.some((m) => normalizeText(m.name) === normalizeText(clean))) {
      toast.warning(\`Le module « \${clean} » existe déjà.\`);
      return;
    }
    const mod: CustomModuleDef = {
      id: \`mod_\${generateIdempotencyKey().slice(0, 10)}\`,
      farmId: user!.farmId,
      name: clean,
      unit: cmUnit.trim() || 'unités',
      description: cmDesc.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    await localDb.customModules.put(mod);
    await reloadLocalFarm(user!.farmId);
    setCmName(''); setCmDesc('');
    toast.success(\`Module « \${mod.name} » créé et ajouté à votre menu.\`);
    openView(\`custom:\${mod.id}\`);
  }

  async function handleDeleteCustomModule(mod: CustomModuleDef) {
    await localDb.customModules.delete(mod.id);
    await localDb.customEntries.where('moduleId').equals(mod.id).delete();
    await reloadLocalFarm(user!.farmId);
    if (activeTab === \`custom:\${mod.id}\`) setActiveTab('dashboard');
    toast.info(\`Module « \${mod.name} » supprimé.\`);
  }

  async function handleAddCustomEntry(mod: CustomModuleDef) {
    if (!ceTitle.trim()) { toast.error('Indiquez un libellé pour cette ligne.'); return; }
    const entry: CustomModuleEntry = {
      id: \`ce_\${generateIdempotencyKey().slice(0, 12)}\`,
      farmId: user!.farmId,
      moduleId: mod.id,
      title: ceTitle.trim(),
      quantity: Number(ceQty) || 0,
      unit: mod.unit,
      amount: Number(ceAmount) || 0,
      note: ceNote.trim() || undefined,
      photoUrl: cePhoto,
      occurredAt: new Date().toISOString(),
      userName: user!.displayName,
    };
    await localDb.customEntries.put(entry);
    await reloadLocalFarm(user!.farmId);
    setCeTitle(''); setCeQty(''); setCeAmount(''); setCeNote(''); setCePhoto(undefined);
    toast.success(\`Ligne ajoutée dans \${mod.name}.\`);
  }

  async function handleDeleteCustomEntry(entry: CustomModuleEntry) {
    await localDb.customEntries.delete(entry.id);
    await reloadLocalFarm(user!.farmId);
    toast.info('Ligne supprimée.');
  }`,
  `  async function handleDeleteOrder(order: PurchaseOrder) {
    await localDb.orders.delete(order.idempotencyKey);
    await enqueueAndPersist('ORDER_DELETE', { id: order.id, idempotencyKey: order.idempotencyKey }, generateIdempotencyKey());
    toast.info(\`Demande \${order.orderNumber} retirée.\`);
  }

  async function handleCreateCustomModule() {
    const clean = cmName.trim();
    if (!clean) { toast.error('Donnez un nom à votre module (ex : Pisciculture, Poulailler…).'); return; }
    if (customModules.some((m) => normalizeText(m.name) === normalizeText(clean))) {
      toast.warning(\`Le module « \${clean} » existe déjà.\`);
      return;
    }
    const key = generateIdempotencyKey();
    const mod: CustomModuleDef = {
      id: \`mod_\${key.slice(0, 10)}\`,
      farmId: user!.farmId,
      name: clean,
      unit: cmUnit.trim() || 'unités',
      description: cmDesc.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    await localDb.customModules.put(mod);
    await enqueueAndPersist('CUSTOM_MODULE_UPSERT', mod, key);
    setCmName(''); setCmDesc('');
    toast.success(\`Module « \${mod.name} » créé et ajouté à votre menu.\`);
    openView(\`custom:\${mod.id}\`);
  }

  async function handleDeleteCustomModule(mod: CustomModuleDef) {
    await localDb.customModules.delete(mod.id);
    await localDb.customEntries.where('moduleId').equals(mod.id).delete();
    await enqueueAndPersist('CUSTOM_MODULE_DELETE', { id: mod.id }, generateIdempotencyKey());
    if (activeTab === \`custom:\${mod.id}\`) setActiveTab('dashboard');
    toast.info(\`Module « \${mod.name} » supprimé.\`);
  }

  async function handleAddCustomEntry(mod: CustomModuleDef) {
    if (!ceTitle.trim()) { toast.error('Indiquez un libellé pour cette ligne.'); return; }
    const key = generateIdempotencyKey();
    const entry: CustomModuleEntry = {
      id: \`ce_\${key.slice(0, 12)}\`,
      farmId: user!.farmId,
      moduleId: mod.id,
      title: ceTitle.trim(),
      quantity: Number(ceQty) || 0,
      unit: mod.unit,
      amount: Number(ceAmount) || 0,
      note: ceNote.trim() || undefined,
      photoUrl: cePhoto,
      occurredAt: new Date().toISOString(),
      userName: user!.displayName,
    };
    await localDb.customEntries.put(entry);
    await enqueueAndPersist('CUSTOM_ENTRY_CREATE', entry, key);
    setCeTitle(''); setCeQty(''); setCeAmount(''); setCeNote(''); setCePhoto(undefined);
    toast.success(\`Ligne ajoutée dans \${mod.name}.\`);
  }

  async function handleDeleteCustomEntry(entry: CustomModuleEntry) {
    await localDb.customEntries.delete(entry.id);
    await enqueueAndPersist('CUSTOM_ENTRY_DELETE', { id: entry.id }, generateIdempotencyKey());
    toast.info('Ligne supprimée.');
  }`,
  'App.tsx sync orders & custom modules/entries'
);

// Add handlers for Notifications + Desktop Widget + Account Delete
patchOnce(
  APP,
  'async function handleToggleDesktopWidget(',
  `  async function handleLogout() {
    await signOutFirebase();
    localStorage.removeItem('fermeo_session');
    setUser(null);
    toast.info('Session fermée.');
  }`,
  `  async function handleLogout() {
    if (widgetMode) {
      setWidgetMode(false);
      void setWindowsMiniWidgetMode(false);
    }
    await signOutFirebase();
    localStorage.removeItem('fermeo_session');
    initialPullDoneFarmRef.current = null;
    setUser(null);
    toast.info('Session fermée.');
  }

  async function handleToggleDesktopWidget(compact: boolean) {
    const ok = await setWindowsMiniWidgetMode(compact);
    if (ok) {
      setWidgetMode(compact);
    } else {
      setWidgetMode(compact);
    }
  }

  async function handleEnableNotifications() {
    const state = await requestSystemNotificationPermission();
    setNotifPerm(state);
    if (state === 'granted') {
      setNotifEnabled(true);
      toast.success('Notifications système activées.');
      await sendSystemNotification('Ferméo · Notifications activées', 'Vous recevrez les alertes et l’activité de votre ferme en temps réel.');
    } else if (state === 'denied') {
      toast.error('Notifications bloquées dans les réglages de votre appareil.');
    } else {
      toast.warning('Notifications non prises en charge sur ce navigateur.');
    }
  }

  async function handleTestNotification() {
    let state = await getSystemNotificationPermission();
    if (state === 'prompt') {
      state = await requestSystemNotificationPermission();
      setNotifPerm(state);
    }
    if (state !== 'granted') {
      toast.error('Autorisez d’abord les notifications pour cet appareil.');
      return;
    }
    const ok = await sendSystemNotification(
      \`Ferméo · \${user?.farmName || 'Votre ferme'}\`,
      'Test réussi : les vraies notifications fonctionnent sur cet appareil.',
      \`test-\${Date.now()}\`
    );
    if (ok) toast.success('Notification système envoyée !');
    else toast.warning('Impossible d’afficher la notification système (vérifiez Ne pas déranger).');
  }`,
  'App.tsx widget + notifications handlers'
);

patchOnce(
  APP,
  'async function handleDeleteAccount(',
  '  async function handleTestNotification() {',
  `  async function handleDeleteAccount(scope: 'user' | 'farm') {
    if (!user || user.isDemoMode) return;
    if (scope === 'farm' && deleteConfirmSlug.trim().toLowerCase() !== user.farmSlug.toLowerCase()) {
      toast.error(\`Saisissez exactement "\${user.farmSlug}" pour confirmer la fermeture.\`);
      return;
    }
    setDeletingAccount(true);
    try {
      await apiRequest(
        '/api/protected/account',
        { method: 'DELETE', body: JSON.stringify({ scope, confirmSlug: deleteConfirmSlug.trim() }) },
        user.token
      );
      await Promise.all([
        localDb.items.where('farmId').equals(user.farmId).delete(),
        localDb.movements.where('farmId').equals(user.farmId).delete(),
        localDb.sales.where('farmId').equals(user.farmId).delete(),
        localDb.expenses.where('farmId').equals(user.farmId).delete(),
        localDb.animals.where('farmId').equals(user.farmId).delete(),
        localDb.orders.where('farmId').equals(user.farmId).delete(),
        localDb.clients.where('farmId').equals(user.farmId).delete(),
        localDb.customModules.where('farmId').equals(user.farmId).delete(),
        localDb.customEntries.where('farmId').equals(user.farmId).delete(),
        localDb.outbox.where('farmId').equals(user.farmId).delete(),
      ]);
      localStorage.removeItem(\`fermeo_sync_cursor_\${user.farmId}\`);
      await signOutFirebase();
      localStorage.removeItem('fermeo_session');
      initialPullDoneFarmRef.current = null;
      setDeleteConfirmSlug('');
      setUser(null);
      toast.success(
        scope === 'farm'
          ? \`Ferme et sous-domaine \${user.farmSlug}.ferm-eo.cv supprimés définitivement.\`
          : 'Votre compte utilisateur a été supprimé.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Impossible de supprimer le compte.');
    } finally {
      setDeletingAccount(false);
    }
  }

  async function handleTestNotification() {`,
  'App.tsx handleDeleteAccount'
);

// Persist enabledModules & currency to D1
patchOnce(
  APP,
  'saveFarmSettings(user.token, { name: user.farmName, currencyCode: currency.code',
  `                            onChange={(next) => {
                              const id = m.id as OptionalModuleId;
                              setEnabledModules((prev) => next ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id));
                              toast.success(\`Module « \${m.label} » \${next ? 'activé' : 'désactivé'}.\`);
                            }}`,
  `                            onChange={(next) => {
                              const id = m.id as OptionalModuleId;
                              const nextMods = next ? (enabledModules.includes(id) ? enabledModules : [...enabledModules, id]) : enabledModules.filter((x) => x !== id);
                              setEnabledModules(nextMods);
                              toast.success(\`Module « \${m.label} » \${next ? 'activé' : 'désactivé'}.\`);
                              if (!user.isDemoMode && user.role === 'admin' && navigator.onLine) {
                                void saveFarmSettings(user.token, { name: user.farmName, currencyCode: currency.code, currencySymbol: currency.symbol, enabledModules: nextMods }).catch(() => {});
                              }
                            }}`,
  'App.tsx persist enabledModules to D1'
);

patchOnce(
  APP,
  'saveFarmSettings(user.token, { name: user.farmName, currencyCode: cur.code',
  'onClick={() => { setCurrency(cur); toast.success(`Devise : ${cur.code}`); }}',
  `onClick={() => {
                            setCurrency(cur);
                            toast.success(\`Devise : \${cur.code}\`);
                            if (!user.isDemoMode && user.role === 'admin' && navigator.onLine) {
                              void saveFarmSettings(user.token, { name: user.farmName, currencyCode: cur.code, currencySymbol: cur.symbol, enabledModules }).catch(() => {});
                            }
                          }}`,
  'App.tsx persist currency to D1'
);

// Topbar Bell badge + Desktop Mini-Widget toggle icon
patchOnce(
  APP,
  'activeAlerts.length + activityFeed.length',
  "<Bell size={19} weight={activeAlerts.length > 0 ? 'fill' : 'duotone'} />",
  "<Bell size={19} weight={activeAlerts.length + activityFeed.length > 0 ? 'fill' : 'duotone'} />",
  'App.tsx Bell icon weight'
);

patchOnce(
  APP,
  'bell-badge">{activeAlerts.length + activityFeed.length}',
  '{activeAlerts.length > 0 && <span className="bell-badge">{activeAlerts.length}</span>}',
  '{activeAlerts.length + activityFeed.length > 0 && <span className="bell-badge">{activeAlerts.length + activityFeed.length}</span>}',
  'App.tsx Bell badge count'
);

patchOnce(
  APP,
  'Mode mini-widget bureau',
  '<button type="button" className="icon-btn" title="Synchroniser maintenant" onClick={() => void syncPendingNow()} disabled={isSyncing}>',
  `{isDesktopWidgetSupported() && (
                  <button
                    type="button"
                    className="icon-btn"
                    title="Mode mini-widget bureau (toujours visible)"
                    onClick={() => void handleToggleDesktopWidget(true)}
                  >
                    <SquaresFour size={19} weight="duotone" />
                  </button>
                )}
                <button type="button" className="icon-btn" title="Synchroniser maintenant" onClick={() => void syncPendingNow()} disabled={isSyncing}>`,
  'App.tsx Topbar Desktop Widget button'
);

// Settings blocks: Notifications + Widget + Full Resync + Danger Zone
patchOnce(
  APP,
  'Notifications système (téléphone, PC &amp; site)',
  `                    <PressHoldButton
                      label="Maintenir pour se déconnecter"
                      holdingLabel="Déconnexion…"
                      durationMs={850}
                      variant="danger"
                      icon={<SignOut size={16} />}
                      onConfirm={() => void handleLogout()}
                    />
                  </div>`,
  `                    <PressHoldButton
                      label="Maintenir pour se déconnecter"
                      holdingLabel="Déconnexion…"
                      durationMs={850}
                      variant="danger"
                      icon={<SignOut size={16} />}
                      onConfirm={() => void handleLogout()}
                    />
                  </div>

                  {/* Notifications système natives (Android, Windows, Web) */}
                  <div style={{ padding: '14px 16px', borderRadius: 12, background: 'var(--surface-alt)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Bell size={20} weight="duotone" style={{ color: 'var(--accent)' }} />
                        <div>
                          <strong style={{ display: 'block' }}>Notifications système (téléphone, PC &amp; site)</strong>
                          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                            {notifPerm === 'granted'
                              ? 'Autorisées — ventes, mouvements d’équipe et alertes urgentes en temps réel.'
                              : notifPerm === 'denied'
                                ? 'Bloquées dans les paramètres système de cet appareil.'
                                : 'Activez les notifications natives pour être prévenu dès qu’une opération arrive.'}
                          </span>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={notifEnabled && notifPerm === 'granted'}
                        ariaLabel="Activer les notifications système"
                        onChange={(next) => {
                          if (next) void handleEnableNotifications();
                          else { setNotifEnabled(false); toast.info('Notifications système mises en pause sur cet appareil.'); }
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {notifPerm !== 'granted' && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleEnableNotifications()}>
                          <Bell size={15} weight="bold" />
                          <span>Activer les notifications</span>
                        </button>
                      )}
                      <button type="button" className="btn btn-sm" onClick={() => void handleTestNotification()}>
                        <span>Tester une notification</span>
                      </button>
                    </div>
                  </div>

                  {/* Widget écran d'accueil Android & Mini-widget bureau Windows */}
                  <div style={{ padding: '14px 16px', borderRadius: 12, background: 'var(--surface-alt)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <strong>Widget d’accès rapide (Android &amp; Windows)</strong>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        {isDesktopWidgetSupported()
                          ? 'Affichez un mini-widget Ferméo flottant toujours visible sur votre bureau Windows.'
                          : isAndroidWidgetSupported()
                            ? 'Ajoutez le widget Ferméo depuis votre écran d’accueil Android (appui long → Widgets → Ferméo).'
                            : 'Disponible sur l’application Android (widget d’accueil) et sur Windows (mini-widget bureau).'}
                      </div>
                    </div>
                    {isDesktopWidgetSupported() && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleToggleDesktopWidget(true)}>
                        <SquaresFour size={15} weight="bold" />
                        <span>Ouvrir le mini-widget</span>
                      </button>
                    )}
                    {isAndroidWidgetSupported() && summary && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={async () => {
                          const ok = await pushAndroidHomeWidget({
                            farmName: user.farmName || 'Ferméo',
                            salesText: formatCurrency(summary.monthlySales, currency),
                            expensesText: formatCurrency(summary.monthlyExpenses, currency),
                            netText: formatCurrency(summary.monthlySales - summary.monthlyExpenses, currency),
                            alertsText: activeAlerts.length > 0 ? \`\${activeAlerts.length} alerte(s)\` : 'Tout OK',
                            syncText: lastSyncedAt ? \`Synchro \${lastSyncedAt.slice(11, 16)}\` : 'Synchronisé',
                          });
                          if (ok) toast.success('Widget Android actualisé.');
                        }}
                      >
                        <ArrowsClockwise size={15} weight="bold" />
                        <span>Actualiser le widget</span>
                      </button>
                    )}
                  </div>

                  {/* Synchronisation multi-appareils */}
                  {!user.isDemoMode && (
                    <div style={{ padding: '14px 16px', borderRadius: 12, background: 'var(--surface-alt)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <strong>Synchronisation multi-appareils</strong>
                        <div className="mono-num" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                          {lastSyncedAt ? \`Dernière synchro : \${lastSyncedAt.slice(11, 19)}\` : 'Synchronisation automatique toutes les 15 s'}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={isSyncing || !isOnline}
                        onClick={() => void syncPendingNow({ forceFullPull: true })}
                      >
                        <ArrowsClockwise size={15} weight="bold" />
                        <span>Tout resynchroniser</span>
                      </button>
                    </div>
                  )}`,
  'App.tsx Settings blocks (Notifs + Widget + Resync)'
);

patchOnce(
  APP,
  'Zone de danger — Fermeture du compte',
  `                        <span>Tout resynchroniser</span>
                      </button>
                    </div>
                  )}`,
  `                        <span>Tout resynchroniser</span>
                      </button>
                    </div>
                  )}

                  {!user.isDemoMode && (
                    <div style={{ marginTop: 4, padding: '16px', borderRadius: 12, border: '1px solid rgba(220,38,38,0.35)', background: 'rgba(220,38,38,0.06)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <strong style={{ color: 'var(--danger-text, #ef4444)' }}>Zone de danger — Fermeture du compte</strong>
                      {user.role === 'admin' ? (
                        <>
                          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                            Fermer définitivement cette ferme supprime toutes ses données, ses photos, ses sauvegardes ainsi que le sous-domaine <strong className="mono-num">{farmDomain}</strong>. Cette action est irréversible.
                          </p>
                          <input
                            className="field-input"
                            placeholder={\`Tapez "\${user.farmSlug}" pour confirmer\`}
                            value={deleteConfirmSlug}
                            onChange={(e) => setDeleteConfirmSlug(e.target.value)}
                            disabled={deletingAccount}
                          />
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                            <PressHoldButton
                              label={deletingAccount ? 'Suppression…' : 'Maintenir pour fermer la ferme'}
                              holdingLabel="Suppression définitive…"
                              durationMs={1400}
                              variant="danger"
                              icon={<Trash size={16} />}
                              onConfirm={() => void handleDeleteAccount('farm')}
                            />
                            <PressHoldButton
                              label="Supprimer uniquement mon profil"
                              holdingLabel="Suppression…"
                              durationMs={1100}
                              variant="danger"
                              icon={<Trash size={16} />}
                              onConfirm={() => void handleDeleteAccount('user')}
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                            Supprime uniquement votre compte personnel sans affecter les données ni le sous-domaine de l’exploitation.
                          </p>
                          <div>
                            <PressHoldButton
                              label={deletingAccount ? 'Suppression…' : 'Maintenir pour supprimer mon compte'}
                              holdingLabel="Suppression…"
                              durationMs={1200}
                              variant="danger"
                              icon={<Trash size={16} />}
                              onConfirm={() => void handleDeleteAccount('user')}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}`,
  'App.tsx Danger Zone UI'
);

patchOnce(
  APP,
  'onEnableSystemNotifications',
  `      <NotificationCenter
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        alerts={activeAlerts}
        onAct={(al) => { setMovItemId(al.itemId); openView('entrees'); }}
        onSnooze={(id) => {
          setSnoozedAlerts((prev) => ({ ...prev, [id]: Date.now() + 2 * 60 * 60 * 1000 }));
          toast.info('Rappel reporté de 2 heures.');
        }}
        onDismiss={(id) => {
          setDismissedAlerts((prev) => (prev.includes(id) ? prev : [...prev, id]));
          toast.success('Alerte masquée.');
        }}
        onEnableBrowserPush={() => {
          if (typeof Notification !== 'undefined') {
            void Notification.requestPermission().then((p) => {
              if (p === 'granted') toast.success('Notifications système activées.');
            });
          }
        }}
      />`,
  `      <NotificationCenter
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        alerts={activeAlerts}
        activityFeed={activityFeed}
        permissionState={notifPerm}
        onAct={(al) => { setMovItemId(al.itemId); openView('entrees'); }}
        onSnooze={(id) => {
          setSnoozedAlerts((prev) => ({ ...prev, [id]: Date.now() + 2 * 60 * 60 * 1000 }));
          toast.info('Rappel reporté de 2 heures.');
        }}
        onDismiss={(id) => {
          setDismissedAlerts((prev) => (prev.includes(id) ? prev : [...prev, id]));
          toast.success('Alerte masquée.');
        }}
        onClearActivity={() => setActivityFeed([])}
        onEnableSystemNotifications={() => void handleEnableNotifications()}
        onTestSystemNotification={() => void handleTestNotification()}
      />`,
  'App.tsx NotificationCenter props'
);

// 6) Landing HTML : H1 Ferméo + lien Confidentialité dans tous les footers
patchOnce(
  'apps/landing/index.html',
  '<h1>Ferméo — Pilotez votre ferme',
  '<h1>Pilotez votre ferme <em>simplement</em>, même sans Internet.</h1>',
  '<h1>Ferméo — Pilotez votre ferme <em>simplement</em>, même sans Internet.</h1>',
  'landing index.html H1 with Ferméo'
);

for (const page of ['index.html', 'fonctionnement.html', 'a-propos.html', 'contact.html']) {
  const rel = `apps/landing/${page}`;
  if (!fs.existsSync(path.join(ROOT, rel))) continue;
  let h = read(rel);
  if (!h.includes('/confidentialite')) {
    h = h.replace(
      '<a href="/contact">Contact</a>\n          <a href="https://nodexia.cv"',
      '<a href="/contact">Contact</a>\n          <a href="/confidentialite">Confidentialité</a>\n          <a href="https://nodexia.cv"'
    );
    write(rel, h);
    console.log(`[OK] ${rel} footer -> Confidentialité`);
  }
}

console.log('\n[SUCCÈS] Mise à niveau Ferméo v8.2 (v1.3.2 — Sync + Notifications + Widgets + Suppression) appliquée !');
