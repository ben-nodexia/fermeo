import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import {
  ArrowCircleDown,
  Bell,
  ChartPieSlice,
  ChatCircleDots,
  ShieldCheck,
  UsersThree,
  ArrowCircleUp,
  ArrowsClockwise,
  CheckCircle,
  ClipboardText,
  Cube,
  GearSix,
  House,
  List,
  MagnifyingGlass,
  Moon,
  Package,
  PawPrint,
  Pill,
  Plus,
  Receipt,
  ShoppingBag,
  SignOut,
  SquaresFour,
  Stethoscope,
  Sun,
  Trash,
  Truck,
  Users,
  Warning,
  WifiHigh,
  WifiSlash,
  X,
} from '@phosphor-icons/react';
import {
  CORE_MODULES,
  OPTIONAL_MODULES,
  canWithdrawStock,
  computeDashboardAlerts,
  computeLineTotal,
  computeMonthlySummary,
  computeStockBalance,
  formatCurrency,
  formatSyncStatusLabel,
  generateIdempotencyKey,
  getActiveNavigation,
  type AnimalRecord,
  type CurrencyConfig,
  type ExpenseRecord,
  type OptionalModuleId,
  type PurchaseOrder,
  type SaleRecord,
  type StockItem,
  type StockMovement,
  type TabId,
} from '@fermeo/core';
import {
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
import { DesktopMiniWidget } from './components/DesktopMiniWidget';
import { signOutFirebase } from './adapters/firebase-auth';
import {
  detectTenantSlugFromHost,
  getOrCreateDeviceId,
  localDb,
  normalizePhone,
  normalizeText,
  type ClientRecord,
  type CustomModuleDef,
  type CustomModuleEntry,
} from './adapters/platform';
import { APP_VERSION, checkRemoteUpdate, type RemoteUpdateInfo } from './adapters/updater';
import { AuthScreen, type AuthUser } from './components/AuthScreen';
import { BrandSplash } from './components/BrandSplash';
import { CommandSearch } from './components/CommandSearch';
import { CopyButton } from './components/CopyButton';
import { NumberTicker } from './components/NumberTicker';
import { PhotoPicker } from './components/PhotoPicker';
import { PressHoldButton } from './components/PressHoldButton';
import { SwipeRow } from './components/SwipeRow';
import { ThinkingOrb } from './components/ThinkingOrb';
import { ToggleSwitch } from './components/ToggleSwitch';
import { UpdateBanner } from './components/UpdateBanner';
import { FarmOnboarding } from './components/FarmOnboarding';
import { NotificationCenter, type ActivityNotification } from './components/NotificationCenter';
import { ReportsView } from './components/ReportsView';
import { SupportView, SuperAdminView } from './components/SupportAndAdminView';
import { TeamView } from './components/TeamView';

const DEFAULT_CURRENCY: CurrencyConfig = { code: 'USD', symbol: '$', decimals: 2 };
const CURRENCIES: CurrencyConfig[] = [
  { code: 'USD', symbol: '$', decimals: 2 },
  { code: 'CDF', symbol: 'FC', decimals: 0 },
  { code: 'EUR', symbol: '€', decimals: 2 },
  { code: 'XAF', symbol: 'FCFA', decimals: 0 },
];

type ActiveView = TabId | 'equipe' | 'support' | 'nodexia_admin' | `custom:${string}`;

function TabIcon({ id, size = 19, active = false }: { id: string; size?: number; active?: boolean }) {
  const weight = active ? 'fill' : 'duotone';
  if (id.startsWith('custom:')) return <SquaresFour size={size} weight={weight} />;
  switch (id) {
    case 'dashboard': return <House size={size} weight={weight} />;
    case 'ventes': return <ShoppingBag size={size} weight={weight} />;
    case 'depenses': return <Receipt size={size} weight={weight} />;
    case 'animaux': return <PawPrint size={size} weight={weight} />;
    case 'stock': return <Cube size={size} weight={weight} />;
    case 'inventaire': return <ClipboardText size={size} weight={weight} />;
    case 'produits': return <Package size={size} weight={weight} />;
    case 'medicaments': return <Pill size={size} weight={weight} />;
    case 'commandes': return <Truck size={size} weight={weight} />;
    case 'entrees': return <ArrowCircleDown size={size} weight={weight} />;
    case 'sorties': return <ArrowCircleUp size={size} weight={weight} />;
    case 'clients_credits': return <Users size={size} weight={weight} />;
    case 'rapports_pdf': return <ChartPieSlice size={size} weight={weight} />;
    case 'equipe': return <UsersThree size={size} weight={weight} />;
    case 'support': return <ChatCircleDots size={size} weight={weight} />;
    case 'nodexia_admin': return <ShieldCheck size={size} weight={weight} />;
    case 'parametres': return <GearSix size={size} weight={weight} />;
    default: return <SquaresFour size={size} weight={weight} />;
  }
}

async function applyRemoteOperationsToLocalDb(farmId: string, operations: PulledSyncOperation[]): Promise<number> {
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
      detail: `${actor} · ${p.quantity ?? ''} ${p.unit ?? ''} ${p.itemName ?? ''} (${formatCurrency(total, currency)})`.trim(),
    };
  }
  if (op.type === 'EXPENSE_CREATE') {
    const total = Number(p.totalAmount || 0);
    return {
      title: 'Nouvelle dépense',
      detail: `${actor} · ${p.description ?? p.category ?? 'Dépense'} (${formatCurrency(total, currency)})`,
    };
  }
  if (op.type === 'STOCK_MOVEMENT_CREATE') {
    const dir = p.direction === 'sortie' ? 'Sortie' : 'Entrée';
    const qty = Math.abs(Number(p.signedQuantity || 0));
    return {
      title: `${dir} de stock`,
      detail: `${actor} · ${qty} ${p.unit ?? ''} ${p.itemName ?? ''} — ${p.motif ?? ''}`.trim(),
    };
  }
  if (op.type === 'ITEM_UPSERT') {
    return { title: 'Article ajouté / mis à jour', detail: `${actor} · ${p.name ?? 'Article'}` };
  }
  if (op.type === 'ANIMAL_UPSERT') {
    return { title: 'Fiche animal mise à jour', detail: `${actor} · ${p.tagCode ?? ''} (${p.species ?? ''})`.trim() };
  }
  if (op.type === 'ORDER_CREATE') {
    return { title: 'Nouvelle demande de commande', detail: `${actor} · ${p.itemName ?? ''} (${p.quantity ?? ''})` };
  }
  if (op.type === 'CLIENT_UPSERT') {
    return { title: 'Nouveau client enregistré', detail: `${actor} · ${p.name ?? ''}` };
  }
  if (op.type === 'CUSTOM_MODULE_UPSERT') {
    return { title: 'Nouveau module créé', detail: `${actor} · ${p.name ?? ''}` };
  }
  if (op.type === 'CUSTOM_ENTRY_CREATE') {
    return { title: 'Nouvelle saisie module', detail: `${actor} · ${p.title ?? ''}` };
  }
  return null;
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    (localStorage.getItem('fermeo_theme') as 'light' | 'dark') || 'light'
  );
  const [user, setUser] = useState<AuthUser | null>(() => {
    const raw = localStorage.getItem('fermeo_session');
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  });
  const [activeTab, setActiveTab] = useState<ActiveView>('dashboard');
  const [currency, setCurrency] = useState<CurrencyConfig>(() => {
    const raw = localStorage.getItem('fermeo_currency');
    return raw ? (JSON.parse(raw) as CurrencyConfig) : DEFAULT_CURRENCY;
  });
  const [enabledModules, setEnabledModules] = useState<OptionalModuleId[]>(() => {
    const raw = localStorage.getItem('fermeo_enabled_modules');
    return raw ? (JSON.parse(raw) as OptionalModuleId[]) : ['clients_credits', 'rapports_pdf'];
  });
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [remoteUpdate, setRemoteUpdate] = useState<RemoteUpdateInfo | null>(null);
  const [zoomPhoto, setZoomPhoto] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotifPermissionState>('prompt');
  const [notifEnabled, setNotifEnabled] = useState<boolean>(() => localStorage.getItem('fermeo_notifications_enabled') !== 'false');
  const [activityFeed, setActivityFeed] = useState<ActivityNotification[]>(() => {
    try { return JSON.parse(localStorage.getItem('fermeo_activity_feed') || '[]') as ActivityNotification[]; } catch { return []; }
  });
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [widgetMode, setWidgetMode] = useState(false);
  const [deleteConfirmSlug, setDeleteConfirmSlug] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const syncLockRef = useRef(false);
  const initialPullDoneFarmRef = useRef<string | null>(null);
  const [dismissedAlerts, setDismissedAlerts] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('fermeo_dismissed_alerts') || '[]') as string[]; } catch { return []; }
  });
  const [snoozedAlerts, setSnoozedAlerts] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem('fermeo_snoozed_alerts') || '{}') as Record<string, number>; } catch { return {}; }
  });
  const [tabQuery, setTabQuery] = useState('');

  // Données locales isolées par ferme
  const [items, setItems] = useState<StockItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [animals, setAnimals] = useState<AnimalRecord[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [customModules, setCustomModules] = useState<CustomModuleDef[]>([]);
  const [customEntries, setCustomEntries] = useState<CustomModuleEntry[]>([]);

  // États formulaires
  const [movItemId, setMovItemId] = useState('');
  const [movQty, setMovQty] = useState('');
  const [movMotif, setMovMotif] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [newItemCat, setNewItemCat] = useState<StockItem['category']>('stock');
  const [newItemUnit, setNewItemUnit] = useState('kg');
  const [newItemThreshold, setNewItemThreshold] = useState('10');
  const [newItemExpiry, setNewItemExpiry] = useState('');
  const [newItemBatch, setNewItemBatch] = useState('');
  const [newItemPhoto, setNewItemPhoto] = useState<string | undefined>(undefined);
  const [salePrice, setSalePrice] = useState('');
  const [saleClient, setSaleClient] = useState('');
  const [expCategory, setExpCategory] = useState('Alimentation animale');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expPhoto, setExpPhoto] = useState<string | undefined>(undefined);
  const [animalTag, setAnimalTag] = useState('');
  const [animalSpecies, setAnimalSpecies] = useState('Vache');
  const [animalWeight, setAnimalWeight] = useState('');
  const [animalPhoto, setAnimalPhoto] = useState<string | undefined>(undefined);
  const [vetAnimalId, setVetAnimalId] = useState('');
  const [vetMedId, setVetMedId] = useState('');
  const [vetDose, setVetDose] = useState('');
  const [vetNote, setVetNote] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientLocation, setClientLocation] = useState('');
  const [orderSupplier, setOrderSupplier] = useState('');
  const [orderItemName, setOrderItemName] = useState('');
  const [orderQty, setOrderQty] = useState('');

  // Créateur de modules personnalisés + saisie d'entrée libre
  const [cmName, setCmName] = useState('');
  const [cmUnit, setCmUnit] = useState('kg');
  const [cmDesc, setCmDesc] = useState('');
  const [ceTitle, setCeTitle] = useState('');
  const [ceQty, setCeQty] = useState('');
  const [ceAmount, setCeAmount] = useState('');
  const [ceNote, setCeNote] = useState('');
  const [cePhoto, setCePhoto] = useState<string | undefined>(undefined);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('fermeo_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('fermeo_currency', JSON.stringify(currency));
  }, [currency]);

  useEffect(() => {
    localStorage.setItem('fermeo_enabled_modules', JSON.stringify(enabledModules));
  }, [enabledModules]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const reloadLocalFarm = useCallback(async (farmId: string) => {
    const [it, mv, sl, ex, an, od, cl, cms, ces, ob] = await Promise.all([
      localDb.items.where('farmId').equals(farmId).toArray(),
      localDb.movements.where('farmId').equals(farmId).toArray(),
      localDb.sales.where('farmId').equals(farmId).toArray(),
      localDb.expenses.where('farmId').equals(farmId).toArray(),
      localDb.animals.where('farmId').equals(farmId).toArray(),
      localDb.orders.where('farmId').equals(farmId).toArray(),
      localDb.clients.where('farmId').equals(farmId).toArray(),
      localDb.customModules.where('farmId').equals(farmId).toArray(),
      localDb.customEntries.where('farmId').equals(farmId).toArray(),
      localDb.outbox.where('farmId').equals(farmId).toArray(),
    ]);
    setItems(it);
    setMovements(mv.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)));
    setSales(sl.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)));
    setExpenses(ex.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)));
    setAnimals(an);
    setOrders(od.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setClients(cl.sort((a, b) => a.name.localeCompare(b.name)));
    setCustomModules(cms.sort((a, b) => a.name.localeCompare(b.name)));
    setCustomEntries(ces.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)));
    setPendingCount(ob.length);
  }, []);

  useEffect(() => {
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
    const cursorKey = `fermeo_sync_cursor_${user.farmId}`;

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
        for (const it of allItems) backfill.push({ idempotencyKey: `bf-item-${it.id}`, farmId: user.farmId, type: 'ITEM_UPSERT', payload: it, createdAt: nowIso, retryCount: 0 });
        for (const mv of allMovs) backfill.push({ idempotencyKey: mv.idempotencyKey, farmId: user.farmId, type: 'STOCK_MOVEMENT_CREATE', payload: mv, createdAt: mv.occurredAt || nowIso, retryCount: 0 });
        for (const sl of allSales) backfill.push({ idempotencyKey: sl.idempotencyKey, farmId: user.farmId, type: 'SALE_CREATE', payload: sl, createdAt: sl.occurredAt || nowIso, retryCount: 0 });
        for (const ex of allExps) backfill.push({ idempotencyKey: ex.idempotencyKey, farmId: user.farmId, type: 'EXPENSE_CREATE', payload: ex, createdAt: ex.occurredAt || nowIso, retryCount: 0 });
        for (const an of allAnimals) backfill.push({ idempotencyKey: `bf-animal-${an.id}`, farmId: user.farmId, type: 'ANIMAL_UPSERT', payload: an, createdAt: nowIso, retryCount: 0 });
        for (const od of allOrders) backfill.push({ idempotencyKey: od.idempotencyKey, farmId: user.farmId, type: 'ORDER_CREATE', payload: od, createdAt: od.createdAt || nowIso, retryCount: 0 });
        for (const cl of allClients) backfill.push({ idempotencyKey: `bf-client-${cl.id}`, farmId: user.farmId, type: 'CLIENT_UPSERT', payload: cl, createdAt: cl.createdAt || nowIso, retryCount: 0 });
        for (const cm of allMods) backfill.push({ idempotencyKey: `bf-mod-${cm.id}`, farmId: user.farmId, type: 'CUSTOM_MODULE_UPSERT', payload: cm, createdAt: cm.createdAt || nowIso, retryCount: 0 });
        for (const ce of allEntries) backfill.push({ idempotencyKey: `bf-ce-${ce.id}`, farmId: user.farmId, type: 'CUSTOM_ENTRY_CREATE', payload: ce, createdAt: ce.occurredAt || nowIso, retryCount: 0 });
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
            toast.warning(`Certaines saisies n’ont pas pu être synchronisées : ${res.rejected[0].reason}`);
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
            ? `Ferméo · ${latest.title}`
            : `Ferméo · ${described.length} nouvelles opérations`;
          const notifBody = described.length === 1
            ? latest.detail
            : `${latest.title} (${latest.detail}) et ${described.length - 1} autre(s).`;

          toast.info(notifTitle, { description: notifBody, duration: 5500 });
          void sendSystemNotification(notifTitle, notifBody, `sync-${cursor}`);
        }
      } else if (!opts?.silent && (pushedCount > 0 || totalPulled > 0 || opts?.forceFullPull)) {
        toast.success(
          opts?.forceFullPull
            ? `Synchronisation complète terminée (${totalPulled} opération(s) récupérée(s)).`
            : totalPulled > 0
              ? `Synchronisé (${pushedCount} envoyée(s), ${totalPulled} reçue(s)).`
              : `${pushedCount} opération(s) synchronisée(s).`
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
  }, [user, reloadLocalFarm, syncPendingNow]);

  const navItems = useMemo(() => getActiveNavigation(enabledModules), [enabledModules]);
  const currentMonth = new Date().toISOString().slice(0, 7);

  const summary = useMemo(
    () => (user ? computeMonthlySummary(sales, expenses, user.farmId, currentMonth) : null),
    [sales, expenses, user, currentMonth]
  );

  const alerts = useMemo(
    () => (user ? computeDashboardAlerts(items, movements, user.farmId, new Date().toISOString()) : { lowStockAlerts: [], medicationAlerts: [] }),
    [items, movements, user]
  );


  const activeAlerts = useMemo(() => {
    const now = Date.now();
    const combined = [...alerts.lowStockAlerts, ...alerts.medicationAlerts];
    return combined.filter((a) => {
      if (dismissedAlerts.includes(a.id)) return false;
      const snoozeUntil = snoozedAlerts[a.id];
      if (snoozeUntil && snoozeUntil > now) return false;
      return true;
    });
  }, [alerts, dismissedAlerts, snoozedAlerts]);

  useEffect(() => {
    localStorage.setItem('fermeo_dismissed_alerts', JSON.stringify(dismissedAlerts));
  }, [dismissedAlerts]);

  useEffect(() => {
    localStorage.setItem('fermeo_snoozed_alerts', JSON.stringify(snoozedAlerts));
  }, [snoozedAlerts]);

  // Rappel automatique tant que l'utilisateur n'a pas ignoré ou reporté l'urgence
  useEffect(() => {
    if (!user || activeAlerts.length === 0) return;
    const fireReminder = () => {
      const top = activeAlerts[0];
      if (!top) return;
      toast.warning(`Alerte urgente : ${top.title} (${top.detail})`, {
        duration: 6500,
        action: { label: 'Voir', onClick: () => setNotifOpen(true) },
      });
      void sendSystemNotification(`Ferméo · ${top.title}`, top.detail, `alert-${top.id}`);
    };
    const first = window.setTimeout(fireReminder, 2400);
    const interval = window.setInterval(fireReminder, 5 * 60 * 1000);
    return () => { window.clearTimeout(first); window.clearInterval(interval); };
  }, [user, activeAlerts]);

  const duplicateItem = useMemo(() => {
    const nq = normalizeText(newItemName);
    if (nq.length < 2) return null;
    return items.find((i) => normalizeText(i.name) === nq) || null;
  }, [newItemName, items]);

  const duplicateAnimal = useMemo(() => {
    const nq = normalizeText(animalTag);
    if (nq.length < 2) return null;
    return animals.find((a) => normalizeText(a.tagCode) === nq) || null;
  }, [animalTag, animals]);

  const duplicateClient = useMemo(() => {
    const nn = normalizeText(clientName);
    const np = normalizePhone(clientPhone);
    if (nn.length < 2 && np.length < 6) return null;
    return clients.find((c) =>
      (nn.length >= 2 && normalizeText(c.name) === nn) ||
      (np.length >= 6 && normalizePhone(c.phone) === np)
    ) || null;
  }, [clientName, clientPhone, clients]);

  const matchedSaleClients = useMemo(() => {
    const nq = normalizeText(saleClient);
    if (!nq) return clients.slice(0, 5);
    return clients.filter((c) => normalizeText(`${c.name} ${c.phone}`).includes(nq)).slice(0, 5);
  }, [saleClient, clients]);

  const expenseBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      map.set(e.category, (map.get(e.category) || 0) + e.totalAmount);
    }
    const list = Array.from(map.entries()).map(([cat, total]) => ({ cat, total })).sort((a, b) => b.total - a.total);
    const grand = list.reduce((acc, x) => acc + x.total, 0) || 1;
    return list.map((x) => ({ ...x, pct: Math.round((x.total / grand) * 100) }));
  }, [expenses]);

  useEffect(() => {
    if (!user || !summary || !isAndroidWidgetSupported()) return;
    const net = summary.monthlySales - summary.monthlyExpenses;
    void pushAndroidHomeWidget({
      farmName: user.farmName || 'Ferméo',
      salesText: formatCurrency(summary.monthlySales, currency),
      expensesText: formatCurrency(summary.monthlyExpenses, currency),
      netText: formatCurrency(net, currency),
      alertsText: activeAlerts.length > 0 ? `${activeAlerts.length} alerte(s)` : 'Tout OK',
      syncText: lastSyncedAt ? `Synchro ${lastSyncedAt.slice(11, 16)}` : (isOnline ? 'Synchronisé' : 'Hors ligne'),
    });
  }, [user, summary, currency, activeAlerts.length, lastSyncedAt, isOnline]);

  const syncLabel = formatSyncStatusLabel({
    isOnline,
    isSyncing,
    pendingCount,
    lastSyncedAt,
    lastError: null,
  });

  if (!user) {
    return (
      <>
        <Toaster position="bottom-right" expand={false} richColors closeButton theme={theme} />
        <BrandSplash />
        <AuthScreen detectedSlug={detectTenantSlugFromHost()} onAuthenticated={setUser} />
      </>
    );
  }

  if (widgetMode && summary) {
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
            openView(tab as ActiveView);
          }}
        />
      </>
    );
  }

  if (user.needsOnboarding && !user.isDemoMode) {
    return (
      <>
        <Toaster position="bottom-right" expand={false} richColors closeButton theme={theme} />
        <FarmOnboarding
          user={user}
          currencies={CURRENCIES}
          onComplete={(nextUser, chosenCurrency) => {
            setCurrency(chosenCurrency);
            setUser(nextUser);
            localStorage.setItem('fermeo_session', JSON.stringify(nextUser));
          }}
        />
      </>
    );
  }

  function openView(view: ActiveView, query = '') {
    setActiveTab(view);
    setTabQuery(query);
    setDrawerOpen(false);
  }

  async function enqueueAndPersist(type: Parameters<typeof localDb.outbox.put>[0]['type'], payload: unknown, idempotencyKey: string) {
    await localDb.outbox.put({
      idempotencyKey,
      farmId: user!.farmId,
      type,
      payload,
      createdAt: new Date().toISOString(),
      retryCount: 0,
    });
    await reloadLocalFarm(user!.farmId);
    if (navigator.onLine && !user!.isDemoMode) void syncPendingNow();
  }

  async function handleAddItem() {
    if (!newItemName.trim()) { toast.error('Indiquez le nom de l’article.'); return; }
    if (duplicateItem) { toast.warning(`« ${duplicateItem.name} » existe déjà.`); return; }
    const key = generateIdempotencyKey();
    const item: StockItem = {
      id: `item_${key.slice(0, 12)}`,
      farmId: user!.farmId,
      name: newItemName.trim(),
      category: newItemCat,
      unit: newItemUnit,
      unitCost: 0,
      lowStockThreshold: Number(newItemThreshold) || 5,
      batchNumber: newItemBatch || undefined,
      expiryDate: newItemExpiry || undefined,
      photoUrl: newItemPhoto,
    };
    await localDb.items.put(item);
    await enqueueAndPersist('ITEM_UPSERT', item, key);
    setNewItemName(''); setNewItemBatch(''); setNewItemExpiry(''); setNewItemPhoto(undefined);
    toast.success(`Article « ${item.name} » ajouté.`);
  }

  async function handleAddMovement(direction: 'entree' | 'sortie') {
    const item = items.find((i) => i.id === movItemId);
    const qty = Number(movQty);
    if (!item || !qty || qty <= 0 || !movMotif.trim()) {
      toast.error('Sélectionnez un article, une quantité positive et un motif.');
      return;
    }
    if (direction === 'sortie') {
      const check = canWithdrawStock(movements, user!.farmId, item.id, qty);
      if (!check.allowed) {
        toast.error(`Stock insuffisant (${check.available} ${item.unit} disponibles).`);
        return;
      }
    }
    const key = generateIdempotencyKey();
    const mov: StockMovement = {
      id: `mov_${key.slice(0, 12)}`,
      idempotencyKey: key,
      farmId: user!.farmId,
      itemId: item.id,
      itemName: item.name,
      entityType: item.category === 'medicament' ? 'medicament' : item.category === 'produit' ? 'produit' : 'marchandise',
      direction,
      signedQuantity: direction === 'entree' ? qty : -qty,
      unit: item.unit,
      unitPrice: item.unitCost,
      motif: movMotif.trim(),
      userId: user!.id,
      userName: user!.displayName,
      occurredAt: new Date().toISOString(),
    };
    await localDb.movements.put(mov);
    await enqueueAndPersist('STOCK_MOVEMENT_CREATE', mov, key);
    setMovQty(''); setMovMotif('');
    toast.success(direction === 'entree' ? 'Entrée enregistrée.' : 'Sortie confirmée.');
  }

  async function handleAddSale() {
    const item = items.find((i) => i.id === movItemId);
    const qty = Number(movQty);
    const price = Number(salePrice);
    if (!item || qty <= 0 || price <= 0) { toast.error('Complétez l’article, la quantité et le prix.'); return; }
    const check = canWithdrawStock(movements, user!.farmId, item.id, qty);
    if (!check.allowed) { toast.error(`Stock insuffisant (${check.available} ${item.unit}).`); return; }

    const cleanClientName = saleClient.trim();
    if (cleanClientName && !clients.some((c) => normalizeText(c.name) === normalizeText(cleanClientName))) {
      const cliKey = generateIdempotencyKey();
      const autoCli: ClientRecord = {
        id: `cli_${cliKey.slice(0, 12)}`,
        farmId: user!.farmId,
        name: cleanClientName,
        phone: '',
        createdAt: new Date().toISOString(),
      };
      await localDb.clients.put(autoCli);
      await enqueueAndPersist('CLIENT_UPSERT', autoCli, cliKey);
    }

    const saleKey = generateIdempotencyKey();
    const movKey = generateIdempotencyKey();
    const now = new Date().toISOString();
    const total = computeLineTotal(qty, price);

    const sale: SaleRecord = {
      id: `sale_${saleKey.slice(0, 12)}`,
      idempotencyKey: saleKey,
      farmId: user!.farmId,
      itemId: item.id,
      itemName: item.name,
      quantity: qty,
      unit: item.unit,
      unitPrice: price,
      totalAmount: total,
      clientName: cleanClientName || undefined,
      occurredAt: now,
      userId: user!.id,
      userName: user!.displayName,
    };
    const mov: StockMovement = {
      id: `mov_${movKey.slice(0, 12)}`,
      idempotencyKey: movKey,
      farmId: user!.farmId,
      itemId: item.id,
      itemName: item.name,
      entityType: 'produit',
      direction: 'sortie',
      signedQuantity: -qty,
      unit: item.unit,
      unitPrice: price,
      motif: `Vente${cleanClientName ? ` — ${cleanClientName}` : ''}`,
      userId: user!.id,
      userName: user!.displayName,
      occurredAt: now,
    };
    await localDb.sales.put(sale);
    await localDb.movements.put(mov);
    await enqueueAndPersist('SALE_CREATE', sale, saleKey);
    await enqueueAndPersist('STOCK_MOVEMENT_CREATE', mov, movKey);
    setMovQty(''); setSalePrice(''); setSaleClient('');
    toast.success(`Vente de ${formatCurrency(total, currency)} enregistrée.`);
  }

  async function handleAddExpense() {
    const total = Number(expAmount);
    if (!expDesc.trim() || total <= 0) { toast.error('Indiquez une description et un montant.'); return; }
    const key = generateIdempotencyKey();
    const exp: ExpenseRecord = {
      id: `exp_${key.slice(0, 12)}`,
      idempotencyKey: key,
      farmId: user!.farmId,
      category: expCategory,
      description: expDesc.trim(),
      quantity: 1,
      unitPrice: total,
      totalAmount: computeLineTotal(1, total),
      occurredAt: new Date().toISOString(),
      userId: user!.id,
      userName: user!.displayName,
      photoUrl: expPhoto,
    };
    await localDb.expenses.put(exp);
    await enqueueAndPersist('EXPENSE_CREATE', exp, key);
    setExpDesc(''); setExpAmount(''); setExpPhoto(undefined);
    toast.success('Dépense enregistrée.');
  }

  async function handleAddAnimal() {
    if (!animalTag.trim()) { toast.error('Indiquez un numéro de boucle ou nom.'); return; }
    if (duplicateAnimal) { toast.warning(`La boucle « ${duplicateAnimal.tagCode} » existe déjà.`); return; }
    const key = generateIdempotencyKey();
    const a: AnimalRecord = {
      id: `an_${key.slice(0, 12)}`,
      farmId: user!.farmId,
      tagCode: animalTag.trim(),
      species: animalSpecies,
      breed: '',
      sex: 'F',
      weightKg: Number(animalWeight) || 0,
      healthStatus: 'Sain',
      status: 'Actif',
      photoUrl: animalPhoto,
    };
    await localDb.animals.put(a);
    await enqueueAndPersist('ANIMAL_UPSERT', a, key);
    setAnimalTag(''); setAnimalWeight(''); setAnimalPhoto(undefined);
    toast.success(`Animal « ${a.tagCode} » ajouté.`);
  }

  async function handleAddVetTreatment() {
    const animal = animals.find((a) => a.id === vetAnimalId);
    const med = items.find((i) => i.id === vetMedId);
    const dose = Number(vetDose);
    if (!animal || !med || dose <= 0) { toast.error('Choisissez l’animal, le médicament et la dose.'); return; }
    const check = canWithdrawStock(movements, user!.farmId, med.id, dose);
    if (!check.allowed) { toast.error(`Stock insuffisant (${check.available} ${med.unit}).`); return; }
    const key = generateIdempotencyKey();
    const mov: StockMovement = {
      id: `mov_${key.slice(0, 12)}`,
      idempotencyKey: key,
      farmId: user!.farmId,
      itemId: med.id,
      itemName: med.name,
      entityType: 'medicament',
      direction: 'sortie',
      signedQuantity: -dose,
      unit: med.unit,
      unitPrice: med.unitCost,
      motif: `Soin ${animal.tagCode} (${animal.species})${vetNote.trim() ? ` — ${vetNote.trim()}` : ''}`,
      userId: user!.id,
      userName: user!.displayName,
      occurredAt: new Date().toISOString(),
    };
    await localDb.movements.put(mov);
    await enqueueAndPersist('STOCK_MOVEMENT_CREATE', mov, key);
    setVetDose(''); setVetNote('');
    toast.success(`Soin enregistré sur ${animal.tagCode}.`);
  }

  async function handleAddClient() {
    if (!clientName.trim()) { toast.error('Indiquez le nom du client.'); return; }
    if (duplicateClient) { toast.warning(`Client déjà enregistré : ${duplicateClient.name}.`); return; }
    const key = generateIdempotencyKey();
    const rec: ClientRecord = {
      id: `cli_${key.slice(0, 12)}`,
      farmId: user!.farmId,
      name: clientName.trim(),
      phone: clientPhone.trim(),
      location: clientLocation.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    await localDb.clients.put(rec);
    await enqueueAndPersist('CLIENT_UPSERT', rec, key);
    setClientName(''); setClientPhone(''); setClientLocation('');
    toast.success(`Client « ${rec.name} » ajouté.`);
  }

  async function handleDeleteClient(client: ClientRecord) {
    await localDb.clients.delete(client.id);
    await enqueueAndPersist('CLIENT_DELETE', { id: client.id }, generateIdempotencyKey());
    toast.info(`Client « ${client.name} » retiré.`);
  }

  async function handleAddOrder() {
    const qty = Number(orderQty);
    if (!orderItemName.trim() || qty <= 0) { toast.error('Indiquez l’article et la quantité.'); return; }
    const key = generateIdempotencyKey();
    const order: PurchaseOrder = {
      id: `ord_${key.slice(0, 12)}`,
      idempotencyKey: key,
      farmId: user!.farmId,
      orderNumber: `CMD-${String(orders.length + 1).padStart(3, '0')}`,
      supplierName: orderSupplier.trim() || 'Fournisseur local',
      itemName: orderItemName.trim(),
      quantity: qty,
      unit: 'kg',
      estimatedTotal: 0,
      status: 'demande',
      requestedBy: user!.displayName,
      createdAt: new Date().toISOString(),
    };
    await localDb.orders.put(order);
    await enqueueAndPersist('ORDER_CREATE', order, key);
    setOrderSupplier(''); setOrderItemName(''); setOrderQty('');
    toast.success(`Demande ${order.orderNumber} enregistrée.`);
  }

  async function handleDeleteOrder(order: PurchaseOrder) {
    await localDb.orders.delete(order.idempotencyKey);
    await enqueueAndPersist('ORDER_DELETE', { id: order.id, idempotencyKey: order.idempotencyKey }, generateIdempotencyKey());
    toast.info(`Demande ${order.orderNumber} retirée.`);
  }

  async function handleCreateCustomModule() {
    const clean = cmName.trim();
    if (!clean) { toast.error('Donnez un nom à votre module (ex : Pisciculture, Poulailler…).'); return; }
    if (customModules.some((m) => normalizeText(m.name) === normalizeText(clean))) {
      toast.warning(`Le module « ${clean} » existe déjà.`);
      return;
    }
    const key = generateIdempotencyKey();
    const mod: CustomModuleDef = {
      id: `mod_${key.slice(0, 10)}`,
      farmId: user!.farmId,
      name: clean,
      unit: cmUnit.trim() || 'unités',
      description: cmDesc.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    await localDb.customModules.put(mod);
    await enqueueAndPersist('CUSTOM_MODULE_UPSERT', mod, key);
    setCmName(''); setCmDesc('');
    toast.success(`Module « ${mod.name} » créé et ajouté à votre menu.`);
    openView(`custom:${mod.id}`);
  }

  async function handleDeleteCustomModule(mod: CustomModuleDef) {
    await localDb.customModules.delete(mod.id);
    await localDb.customEntries.where('moduleId').equals(mod.id).delete();
    await enqueueAndPersist('CUSTOM_MODULE_DELETE', { id: mod.id }, generateIdempotencyKey());
    if (activeTab === `custom:${mod.id}`) setActiveTab('dashboard');
    toast.info(`Module « ${mod.name} » supprimé.`);
  }

  async function handleAddCustomEntry(mod: CustomModuleDef) {
    if (!ceTitle.trim()) { toast.error('Indiquez un libellé pour cette ligne.'); return; }
    const key = generateIdempotencyKey();
    const entry: CustomModuleEntry = {
      id: `ce_${key.slice(0, 12)}`,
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
    toast.success(`Ligne ajoutée dans ${mod.name}.`);
  }

  async function handleDeleteCustomEntry(entry: CustomModuleEntry) {
    await localDb.customEntries.delete(entry.id);
    await enqueueAndPersist('CUSTOM_ENTRY_DELETE', { id: entry.id }, generateIdempotencyKey());
    toast.info('Ligne supprimée.');
  }

  async function handleResetDemoCache() {
    if (!user?.isDemoMode) return;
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
    await reloadLocalFarm(user.farmId);
    toast.success('Données de démonstration vidées.');
  }

  async function handleLogout() {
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

  async function handleDeleteAccount(scope: 'user' | 'farm') {
    if (!user || user.isDemoMode) return;
    if (scope === 'farm' && deleteConfirmSlug.trim().toLowerCase() !== user.farmSlug.toLowerCase()) {
      toast.error(`Saisissez exactement "${user.farmSlug}" pour confirmer la fermeture.`);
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
      localStorage.removeItem(`fermeo_sync_cursor_${user.farmId}`);
      await signOutFirebase();
      localStorage.removeItem('fermeo_session');
      initialPullDoneFarmRef.current = null;
      setDeleteConfirmSlug('');
      setUser(null);
      toast.success(
        scope === 'farm'
          ? `Ferme et sous-domaine ${user.farmSlug}.ferm-eo.cv supprimés définitivement.`
          : 'Votre compte utilisateur a été supprimé.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Impossible de supprimer le compte.');
    } finally {
      setDeletingAccount(false);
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
      `Ferméo · ${user?.farmName || 'Votre ferme'}`,
      'Test réussi : les vraies notifications fonctionnent sur cet appareil.',
      `test-${Date.now()}`
    );
    if (ok) toast.success('Notification système envoyée !');
    else toast.warning('Impossible d’afficher la notification système (vérifiez Ne pas déranger).');
  }

  const nTabQ = normalizeText(tabQuery);
  const medItems = items.filter((i) => i.category === 'medicament');
  const maxBar = Math.max(summary?.monthlySales || 0, summary?.monthlyExpenses || 0, 1);
  const farmDomain = `${user.farmSlug}.ferm-eo.cv`;

  const activeCustomMod = activeTab.startsWith('custom:')
    ? customModules.find((m) => `custom:${m.id}` === activeTab) || null
    : null;

  const activeTitle = activeCustomMod
    ? activeCustomMod.name
    : activeTab === 'equipe' ? 'Équipe & rôles'
    : activeTab === 'support' ? 'Assistance'
    : activeTab === 'nodexia_admin' ? 'Console Nodexia'
    : activeTab === 'rapports_pdf' ? 'Rapports & graphiques'
    : navItems.find((n) => n.id === activeTab)?.label || 'Ferméo';

  const activeOptionalDefs = OPTIONAL_MODULES.filter((m) => enabledModules.includes(m.id as OptionalModuleId));

  return (
    <>
      <Toaster position="bottom-right" expand={false} richColors closeButton theme={theme} />
      <BrandSplash />

      <div className="app-shell">
        {/* SIDEBAR DESKTOP */}
        <aside className="sidebar" aria-label="Navigation principale">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 16, padding: '0 4px' }}>
              <img src="/favicon.svg" alt="Ferméo" width={34} height={34} style={{ borderRadius: 9 }} />
              <div>
                <strong style={{ fontFamily: 'var(--font-display)', fontSize: 19, display: 'block', lineHeight: 1.05 }}>Ferméo</strong>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{user.farmName}</span>
              </div>
            </div>

            <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div className="nav-section-label">Quotidien</div>
              {CORE_MODULES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`nav-btn ${activeTab === m.id ? 'active' : ''}`}
                  onClick={() => openView(m.id)}
                >
                  <TabIcon id={m.id} size={18} active={activeTab === m.id} />
                  <span>{m.label}</span>
                </button>
              ))}

              {(activeOptionalDefs.length > 0 || customModules.length > 0) && (
                <>
                  <div className="nav-section-label">Vos modules</div>
                  {activeOptionalDefs.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`nav-btn ${activeTab === m.id ? 'active' : ''}`}
                      onClick={() => openView(m.id)}
                    >
                      <TabIcon id={m.id} size={18} active={activeTab === m.id} />
                      <span>{m.label}</span>
                    </button>
                  ))}
                  {customModules.map((cm) => (
                    <button
                      key={cm.id}
                      type="button"
                      className={`nav-btn ${activeTab === `custom:${cm.id}` ? 'active' : ''}`}
                      onClick={() => openView(`custom:${cm.id}`)}
                    >
                      <TabIcon id={`custom:${cm.id}`} size={18} active={activeTab === `custom:${cm.id}`} />
                      <span>{cm.name}</span>
                    </button>
                  ))}
                </>
              )}

              <div className="nav-section-label">Espace</div>
              <button type="button" className={`nav-btn ${activeTab === 'equipe' ? 'active' : ''}`} onClick={() => openView('equipe')}>
                <TabIcon id="equipe" size={18} active={activeTab === 'equipe'} />
                <span>Équipe & rôles</span>
              </button>
              <button type="button" className={`nav-btn ${activeTab === 'support' ? 'active' : ''}`} onClick={() => openView('support')}>
                <TabIcon id="support" size={18} active={activeTab === 'support'} />
                <span>Assistance</span>
              </button>
              {user.isSuperAdmin && (
                <button type="button" className={`nav-btn ${activeTab === 'nodexia_admin' ? 'active' : ''}`} onClick={() => openView('nodexia_admin')}>
                  <TabIcon id="nodexia_admin" size={18} active={activeTab === 'nodexia_admin'} />
                  <span>Console Nodexia</span>
                </button>
              )}
              <button type="button" className={`nav-btn ${activeTab === 'parametres' ? 'active' : ''}`} onClick={() => openView('parametres')}>
                <TabIcon id="parametres" size={18} active={activeTab === 'parametres'} />
                <span>Paramètres & modules</span>
              </button>
            </nav>
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <PressHoldButton
              label="Déconnexion"
              holdingLabel="Maintenir…"
              durationMs={850}
              variant="danger"
              className="btn-sm"
              icon={<SignOut size={16} />}
              onConfirm={() => void handleLogout()}
            />
          </div>
        </aside>

        {/* CONTENU PRINCIPAL */}
        <main className="main-area">
          <header className="topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
              <button
                type="button"
                className="icon-btn mobile-only"
                aria-label="Ouvrir tous les modules"
                onClick={() => setDrawerOpen(true)}
              >
                <List size={21} weight="bold" />
              </button>
              <div style={{ minWidth: 0 }}>
                <h1 style={{ margin: 0, fontSize: 22, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {activeTitle}
                </h1>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 1 }}>
                  {user.farmName} · <span className="mono-num">{currency.code}</span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {/* Bouton recherche compact (icône loupe propre sur mobile et desktop) */}
              <button
                type="button"
                className="icon-btn"
                aria-label="Rechercher"
                title="Rechercher (Ctrl+K)"
                onClick={() => setSearchOpen(true)}
              >
                <MagnifyingGlass size={19} weight="bold" />
              </button>

              <div className="bell-wrap">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Alertes et rappels"
                  title="Alertes et rappels"
                  onClick={() => setNotifOpen(true)}
                >
                  <Bell size={19} weight={activeAlerts.length + activityFeed.length > 0 ? 'fill' : 'duotone'} />
                </button>
                {activeAlerts.length + activityFeed.length > 0 && <span className="bell-badge">{activeAlerts.length + activityFeed.length}</span>}
              </div>

              <span
                className="pill-badge"
                style={{
                  background: isOnline ? 'var(--accent-soft)' : 'var(--warn-bg)',
                  color: isOnline ? 'var(--accent)' : 'var(--warn-text)',
                }}
                title={syncLabel}
              >
                {isOnline ? <WifiHigh size={15} weight="bold" /> : <WifiSlash size={15} weight="bold" />}
                <span className="desktop-only">{syncLabel}</span>
              </span>

              {pendingCount > 0 && isOnline && (
                <>
<>
                {isDesktopWidgetSupported() && (
                  <button
                    type="button"
                    className="icon-btn"
                    title="Mode mini-widget bureau (toujours visible)"
                    onClick={() => void handleToggleDesktopWidget(true)}
                  >
                    <SquaresFour size={19} weight="duotone" />
                  </button>
                )}
                <button type="button" className="icon-btn" title="Synchroniser maintenant" onClick={() => void syncPendingNow()} disabled={isSyncing}>
                  <ArrowsClockwise size={18} weight="bold" />
                </button>
              </>
</>
              )}
            </div>
          </header>

          {isSyncing && <div style={{ marginBottom: 14 }}><ThinkingOrb label="Synchronisation en cours…" mode="sync" /></div>}
          {remoteUpdate && <UpdateBanner update={remoteUpdate} onDismiss={() => setRemoteUpdate(null)} />}

          <div key={activeTab} className="tab-stage">
            {/* TABLEAU DE BORD */}
            {activeTab === 'dashboard' && (
              <>
                <div className="quick-deck" aria-label="Raccourcis rapides">
                  <button type="button" className="deck-chip" onClick={() => openView('ventes')}><ShoppingBag size={15} weight="duotone" /><span>+ Vente</span></button>
                  <button type="button" className="deck-chip" onClick={() => openView('depenses')}><Receipt size={15} weight="duotone" /><span>+ Dépense</span></button>
                  <button type="button" className="deck-chip" onClick={() => openView('entrees')}><ArrowCircleDown size={15} weight="duotone" /><span>+ Entrée</span></button>
                  <button type="button" className="deck-chip" onClick={() => openView('animaux')}><Stethoscope size={15} weight="duotone" /><span>+ Soin</span></button>
                  <button type="button" className="deck-chip" onClick={() => openView('rapports_pdf')}><ChartPieSlice size={15} weight="duotone" /><span>Rapports</span></button>
                  <button type="button" className="deck-chip" onClick={() => openView('equipe')}><UsersThree size={15} weight="duotone" /><span>Équipe</span></button>
                  <button type="button" className="deck-chip" onClick={() => openView('support')}><ChatCircleDots size={15} weight="duotone" /><span>Aide</span></button>
                  {user.isSuperAdmin && (
                    <button type="button" className="deck-chip" onClick={() => openView('nodexia_admin')}><ShieldCheck size={15} weight="duotone" /><span>Admin</span></button>
                  )}
                </div>

                <section className="kpi-grid">
                  <div className="kpi-card stagger-item" style={{ ['--i' as string]: 0 }}>
                    <div className="kpi-head"><span>Ventes du mois</span><span className="kpi-icon"><ShoppingBag size={18} weight="duotone" /></span></div>
                    <div className="kpi-val mono-num"><NumberTicker value={summary?.monthlySales || 0} formatter={(v) => formatCurrency(v, currency)} /></div>
                  </div>
                  <div className="kpi-card stagger-item" style={{ ['--i' as string]: 1 }}>
                    <div className="kpi-head"><span>Dépenses du mois</span><span className="kpi-icon"><Receipt size={18} weight="duotone" /></span></div>
                    <div className="kpi-val mono-num"><NumberTicker value={summary?.monthlyExpenses || 0} formatter={(v) => formatCurrency(v, currency)} /></div>
                  </div>
                  <div className="kpi-card stagger-item" style={{ ['--i' as string]: 2 }}>
                    <div className="kpi-head"><span>Solde net</span><span className="kpi-icon"><CheckCircle size={18} weight="duotone" /></span></div>
                    <div className="kpi-val mono-num" style={{ color: (summary?.netMargin || 0) >= 0 ? 'var(--accent)' : 'var(--danger-text)' }}>
                      <NumberTicker value={summary?.netMargin || 0} formatter={(v) => formatCurrency(v, currency)} />
                    </div>
                  </div>
                  <div className="kpi-card stagger-item" style={{ ['--i' as string]: 3 }}>
                    <div className="kpi-head"><span>Alertes</span><span className="kpi-icon"><Warning size={18} weight="duotone" /></span></div>
                    <div className="kpi-val mono-num">
                      <NumberTicker value={alerts.lowStockAlerts.length + alerts.medicationAlerts.length} />
                    </div>
                  </div>
                </section>

                <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16, marginBottom: 18 }}>
                  <div className="card">
                    <h2 style={{ margin: '0 0 14px', fontSize: 17 }}>Balance du mois</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 6 }}>
                          <span>Ventes</span>
                          <strong className="mono-num">{formatCurrency(summary?.monthlySales || 0, currency)}</strong>
                        </div>
                        <div style={{ height: 10, borderRadius: 99, background: 'var(--surface-alt)', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${Math.round(((summary?.monthlySales || 0) / maxBar) * 100)}%`, background: 'var(--accent)', borderRadius: 99, transition: 'width 420ms var(--ease-out)' }} />
                        </div>
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 6 }}>
                          <span>Dépenses</span>
                          <strong className="mono-num">{formatCurrency(summary?.monthlyExpenses || 0, currency)}</strong>
                        </div>
                        <div style={{ height: 10, borderRadius: 99, background: 'var(--surface-alt)', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${Math.round(((summary?.monthlyExpenses || 0) / maxBar) * 100)}%`, background: '#D97706', borderRadius: 99, transition: 'width 420ms var(--ease-out)' }} />
                        </div>
                      </div>
                    </div>
                    {expenseBreakdown.length > 0 && (
                      <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8 }}>Postes de dépenses</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {expenseBreakdown.slice(0, 4).map((b) => (
                            <div key={b.cat} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                              <span>{b.cat}</span>
                              <span className="mono-num">{formatCurrency(b.total, currency)} ({b.pct}%)</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="card">
                    <h2 style={{ margin: '0 0 14px', fontSize: 17 }}>Alertes stocks & médicaments</h2>
                    {alerts.lowStockAlerts.length === 0 && alerts.medicationAlerts.length === 0 ? (
                      <div style={{ color: 'var(--text-muted)', fontSize: 14, display: 'flex', alignItems: 'center', gap: 9 }}>
                        <CheckCircle size={20} weight="duotone" style={{ color: 'var(--accent)', flexShrink: 0 }} />
                        <span>Aucune alerte : tous vos niveaux sont normaux.</span>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {alerts.lowStockAlerts.map((al) => (
                          <div key={al.id} className="dedup-banner">
                            <span><strong>{al.title}</strong> — <span className="mono-num">{al.detail}</span></span>
                            <button type="button" className="btn btn-sm" onClick={() => { setMovItemId(al.itemId); openView('entrees'); }}>Ajouter</button>
                          </div>
                        ))}
                        {alerts.medicationAlerts.map((al) => (
                          <div key={al.id} className="dedup-banner">
                            <span><strong>{al.title}</strong> — <span className="mono-num">{al.detail}</span></span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                <section className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                    <h2 style={{ margin: 0, fontSize: 17 }}>Derniers mouvements</h2>
                    <button type="button" className="btn btn-sm" onClick={() => openView('entrees')}>Voir les entrées</button>
                  </div>
                  <div className="tbl-wrap">
                    <table className="data-tbl">
                      <thead><tr><th>Date</th><th>Type</th><th>Article</th><th>Quantité</th><th>Motif</th><th>Par</th></tr></thead>
                      <tbody>
                        {movements.slice(0, 8).map((m) => (
                          <tr key={m.idempotencyKey}>
                            <td className="mono-num">{m.occurredAt.slice(0, 10)}</td>
                            <td>
                              <span className="pill-badge" style={{ background: m.direction === 'entree' ? 'var(--accent-soft)' : 'var(--warn-bg)', color: m.direction === 'entree' ? 'var(--accent)' : 'var(--warn-text)' }}>
                                {m.direction === 'entree' ? 'Entrée' : 'Sortie'}
                              </span>
                            </td>
                            <td><strong>{m.itemName}</strong></td>
                            <td className="mono-num">{m.signedQuantity > 0 ? `+${m.signedQuantity}` : m.signedQuantity} {m.unit}</td>
                            <td>{m.motif}</td>
                            <td>{m.userName}</td>
                          </tr>
                        ))}
                        {movements.length === 0 && <tr><td colSpan={6} style={{ color: 'var(--text-muted)' }}>Aucun mouvement enregistré pour le moment.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}

            {/* STOCK / PRODUITS / MÉDICAMENTS / INVENTAIRE */}
            {(activeTab === 'stock' || activeTab === 'produits' || activeTab === 'medicaments' || activeTab === 'inventaire') && (
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 17 }}>Ajouter un article</h2>
                  <div className="search-inline" style={{ width: 'min(260px, 100%)' }}>
                    <MagnifyingGlass size={16} />
                    <input className="field-input" placeholder="Filtrer la liste…" value={tabQuery} onChange={(e) => setTabQuery(e.target.value)} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 10 }}>
                  <input className="field-input" placeholder="Nom (ex: Maïs blanc)" value={newItemName} onChange={(e) => setNewItemName(e.target.value)} />
                  <select className="field-input" value={newItemCat} onChange={(e) => setNewItemCat(e.target.value as StockItem['category'])}>
                    <option value="stock">Stock général</option>
                    <option value="produit">Produit agricole</option>
                    <option value="medicament">Médicament</option>
                    <option value="aliment">Alimentation</option>
                  </select>
                  <input className="field-input" placeholder="Unité (kg, L, doses)" value={newItemUnit} onChange={(e) => setNewItemUnit(e.target.value)} />
                  <input className="field-input" type="number" placeholder="Seuil d’alerte" value={newItemThreshold} onChange={(e) => setNewItemThreshold(e.target.value)} />
                  {newItemCat === 'medicament' && (
                    <>
                      <input className="field-input" placeholder="N° de lot" value={newItemBatch} onChange={(e) => setNewItemBatch(e.target.value)} />
                      <input className="field-input" type="date" value={newItemExpiry} onChange={(e) => setNewItemExpiry(e.target.value)} />
                    </>
                  )}
                </div>

                {duplicateItem && (
                  <div className="dedup-banner" role="alert">
                    <span>
                      <strong>Article déjà présent :</strong> {duplicateItem.name} (solde :{' '}
                      <span className="mono-num">{computeStockBalance(movements, user.farmId, duplicateItem.id)} {duplicateItem.unit}</span>).
                    </span>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => { setMovItemId(duplicateItem.id); setNewItemName(''); openView('entrees'); }}>
                      Faire une entrée
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <PhotoPicker label="Photo du produit" value={newItemPhoto} token={user.token} isDemoMode={user.isDemoMode} onChange={setNewItemPhoto} />
                  <button type="button" className="btn btn-primary" onClick={handleAddItem} disabled={Boolean(duplicateItem)}>
                    <Plus size={17} weight="bold" />
                    <span>Enregistrer</span>
                  </button>
                </div>

                <div className="tbl-wrap">
                  <table className="data-tbl">
                    <thead><tr><th>Photo</th><th>Article</th><th>Catégorie</th><th>Solde</th><th>Seuil</th><th>Lot / Exp.</th></tr></thead>
                    <tbody>
                      {items
                        .filter((i) => activeTab === 'medicaments' ? i.category === 'medicament' : activeTab === 'produits' ? i.category === 'produit' : true)
                        .filter((i) => !nTabQ || normalizeText(`${i.name} ${i.category} ${i.batchNumber || ''}`).includes(nTabQ))
                        .map((i) => {
                          const bal = computeStockBalance(movements, user.farmId, i.id);
                          return (
                            <tr key={i.id}>
                              <td>{i.photoUrl ? <img src={i.photoUrl} alt={i.name} className="item-thumb" onClick={() => setZoomPhoto(i.photoUrl!)} /> : '—'}</td>
                              <td><strong>{i.name}</strong></td>
                              <td>{i.category}</td>
                              <td className="mono-num" style={{ fontWeight: 700, color: bal <= i.lowStockThreshold ? 'var(--danger-text)' : 'var(--text)' }}>{bal} {i.unit}</td>
                              <td className="mono-num">{i.lowStockThreshold} {i.unit}</td>
                              <td className="mono-num">{i.expiryDate ? `${i.batchNumber || '—'} · ${i.expiryDate}` : '—'}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* ENTRÉES & SORTIES */}
            {(activeTab === 'entrees' || activeTab === 'sorties') && (
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <h2 style={{ margin: 0, fontSize: 17 }}>
                  {activeTab === 'entrees' ? 'Nouvelle entrée en stock' : 'Nouvelle sortie de stock'}
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 10 }}>
                  <select className="field-input" value={movItemId} onChange={(e) => setMovItemId(e.target.value)}>
                    <option value="">Choisir un article</option>
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({computeStockBalance(movements, user.farmId, i.id)} {i.unit})
                      </option>
                    ))}
                  </select>
                  <input className="field-input" type="number" step="0.01" placeholder="Quantité" value={movQty} onChange={(e) => setMovQty(e.target.value)} />
                  <input className="field-input" placeholder="Motif" value={movMotif} onChange={(e) => setMovMotif(e.target.value)} />
                </div>
                <div>
                  {activeTab === 'sorties' ? (
                    <PressHoldButton
                      label="Maintenir pour valider la sortie"
                      holdingLabel="Confirmation…"
                      durationMs={900}
                      variant="primary"
                      icon={<ArrowCircleUp size={18} weight="bold" />}
                      onConfirm={() => void handleAddMovement('sortie')}
                    />
                  ) : (
                    <button type="button" className="btn btn-primary" onClick={() => void handleAddMovement('entree')}>
                      <Plus size={17} weight="bold" />
                      <span>Valider l’entrée</span>
                    </button>
                  )}
                </div>
                <div className="tbl-wrap">
                  <table className="data-tbl">
                    <thead><tr><th>Date</th><th>Article</th><th>Quantité</th><th>Motif</th><th>Par</th></tr></thead>
                    <tbody>
                      {movements
                        .filter((m) => m.direction === (activeTab === 'entrees' ? 'entree' : 'sortie'))
                        .map((m) => (
                          <tr key={m.idempotencyKey}>
                            <td className="mono-num">{m.occurredAt.slice(0, 10)}</td>
                            <td><strong>{m.itemName}</strong></td>
                            <td className="mono-num">{Math.abs(m.signedQuantity)} {m.unit}</td>
                            <td>{m.motif}</td>
                            <td>{m.userName}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* VENTES */}
            {activeTab === 'ventes' && (
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 17 }}>Enregistrer une vente</h2>
                  <div className="search-inline" style={{ width: 'min(260px, 100%)' }}>
                    <MagnifyingGlass size={16} />
                    <input className="field-input" placeholder="Filtrer par client ou article…" value={tabQuery} onChange={(e) => setTabQuery(e.target.value)} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                  <select className="field-input" value={movItemId} onChange={(e) => setMovItemId(e.target.value)}>
                    <option value="">Article vendu</option>
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({computeStockBalance(movements, user.farmId, i.id)} {i.unit})
                      </option>
                    ))}
                  </select>
                  <input className="field-input" type="number" step="0.01" placeholder="Quantité" value={movQty} onChange={(e) => setMovQty(e.target.value)} />
                  <input className="field-input" type="number" step="0.01" placeholder={`Prix unitaire (${currency.symbol})`} value={salePrice} onChange={(e) => setSalePrice(e.target.value)} />
                  <input className="field-input" placeholder="Client (optionnel)" value={saleClient} onChange={(e) => setSaleClient(e.target.value)} />
                </div>

                {matchedSaleClients.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                    <span style={{ color: 'var(--text-muted)' }}>Clients connus :</span>
                    {matchedSaleClients.map((c) => (
                      <button key={c.id} type="button" className="btn btn-sm" style={{ minHeight: 30, fontSize: 12 }} onClick={() => setSaleClient(c.name)}>
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}

                <div>
                  <button type="button" className="btn btn-primary" onClick={handleAddSale}>
                    <Plus size={17} weight="bold" />
                    <span>Enregistrer la vente</span>
                  </button>
                </div>

                <div className="tbl-wrap">
                  <table className="data-tbl">
                    <thead><tr><th>Date</th><th>Article</th><th>Client</th><th>Quantité</th><th>Total</th></tr></thead>
                    <tbody>
                      {sales
                        .filter((s) => !nTabQ || normalizeText(`${s.itemName} ${s.clientName || ''}`).includes(nTabQ))
                        .map((s) => (
                          <tr key={s.idempotencyKey}>
                            <td className="mono-num">{s.occurredAt.slice(0, 10)}</td>
                            <td><strong>{s.itemName}</strong></td>
                            <td>{s.clientName || '—'}</td>
                            <td className="mono-num">{s.quantity} {s.unit}</td>
                            <td className="mono-num"><strong>{formatCurrency(s.totalAmount, currency)}</strong></td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* DÉPENSES */}
            {activeTab === 'depenses' && (
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 17 }}>Nouvelle dépense</h2>
                  <div className="search-inline" style={{ width: 'min(260px, 100%)' }}>
                    <MagnifyingGlass size={16} />
                    <input className="field-input" placeholder="Filtrer…" value={tabQuery} onChange={(e) => setTabQuery(e.target.value)} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
                  <select className="field-input" value={expCategory} onChange={(e) => setExpCategory(e.target.value)}>
                    <option>Alimentation animale</option><option>Médicaments</option><option>Transport</option><option>Maintenance</option><option>Main-d’œuvre</option><option>Autres</option>
                  </select>
                  <input className="field-input" placeholder="Description" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} />
                  <input className="field-input" type="number" step="0.01" placeholder={`Montant (${currency.symbol})`} value={expAmount} onChange={(e) => setExpAmount(e.target.value)} />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <PhotoPicker label="Photo du reçu" value={expPhoto} token={user.token} isDemoMode={user.isDemoMode} onChange={setExpPhoto} />
                  <button type="button" className="btn btn-primary" onClick={handleAddExpense}>
                    <Plus size={17} weight="bold" />
                    <span>Enregistrer</span>
                  </button>
                </div>
                <div className="tbl-wrap">
                  <table className="data-tbl">
                    <thead><tr><th>Reçu</th><th>Date</th><th>Catégorie</th><th>Description</th><th>Montant</th></tr></thead>
                    <tbody>
                      {expenses
                        .filter((e) => !nTabQ || normalizeText(`${e.description} ${e.category}`).includes(nTabQ))
                        .map((e) => (
                          <tr key={e.idempotencyKey}>
                            <td>{e.photoUrl ? <img src={e.photoUrl} alt="Reçu" className="item-thumb" onClick={() => setZoomPhoto(e.photoUrl!)} /> : '—'}</td>
                            <td className="mono-num">{e.occurredAt.slice(0, 10)}</td>
                            <td>{e.category}</td>
                            <td>{e.description}</td>
                            <td className="mono-num"><strong>{formatCurrency(e.totalAmount, currency)}</strong></td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* ANIMAUX + SOINS */}
            {activeTab === 'animaux' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <h2 style={{ margin: 0, fontSize: 17 }}>Cheptel</h2>
                    <div className="search-inline" style={{ width: 'min(250px, 100%)' }}>
                      <MagnifyingGlass size={16} />
                      <input className="field-input" placeholder="Chercher boucle ou espèce…" value={tabQuery} onChange={(e) => setTabQuery(e.target.value)} />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 10 }}>
                    <input className="field-input" placeholder="N° boucle / nom (ex: V-014)" value={animalTag} onChange={(e) => setAnimalTag(e.target.value)} />
                    <select className="field-input" value={animalSpecies} onChange={(e) => setAnimalSpecies(e.target.value)}>
                      <option>Vache</option><option>Porc</option><option>Chèvre</option><option>Mouton</option><option>Poule</option>
                    </select>
                    <input className="field-input" type="number" placeholder="Poids (kg)" value={animalWeight} onChange={(e) => setAnimalWeight(e.target.value)} />
                  </div>
                  {duplicateAnimal && (
                    <div className="dedup-banner" role="alert">
                      <span><strong>Boucle déjà enregistrée :</strong> {duplicateAnimal.tagCode} ({duplicateAnimal.species}).</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <PhotoPicker label="Photo de l’animal" value={animalPhoto} token={user.token} isDemoMode={user.isDemoMode} onChange={setAnimalPhoto} />
                    <button type="button" className="btn btn-primary" onClick={handleAddAnimal} disabled={Boolean(duplicateAnimal)}>
                      <Plus size={17} weight="bold" />
                      <span>Ajouter</span>
                    </button>
                  </div>
                  <div className="tbl-wrap">
                    <table className="data-tbl">
                      <thead><tr><th>Photo</th><th>Boucle</th><th>Espèce</th><th>Poids</th><th>État</th></tr></thead>
                      <tbody>
                        {animals
                          .filter((a) => !nTabQ || normalizeText(`${a.tagCode} ${a.species}`).includes(nTabQ))
                          .map((a) => (
                            <tr key={a.id}>
                              <td>{a.photoUrl ? <img src={a.photoUrl} alt={a.tagCode} className="item-thumb" onClick={() => setZoomPhoto(a.photoUrl!)} /> : '—'}</td>
                              <td><strong>{a.tagCode}</strong></td>
                              <td>{a.species}</td>
                              <td className="mono-num">{a.weightKg} kg</td>
                              <td><span className="pill-badge" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>{a.healthStatus}</span></td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <Stethoscope size={20} weight="duotone" style={{ color: 'var(--accent)' }} />
                    <h2 style={{ margin: 0, fontSize: 17 }}>Enregistrer un soin vétérinaire</h2>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 10 }}>
                    <select className="field-input" value={vetAnimalId} onChange={(e) => setVetAnimalId(e.target.value)}>
                      <option value="">Animal</option>
                      {animals.map((a) => <option key={a.id} value={a.id}>{a.tagCode} ({a.species})</option>)}
                    </select>
                    <select className="field-input" value={vetMedId} onChange={(e) => setVetMedId(e.target.value)}>
                      <option value="">Médicament en stock</option>
                      {medItems.map((m) => (
                        <option key={m.id} value={m.id}>{m.name} ({computeStockBalance(movements, user.farmId, m.id)} {m.unit})</option>
                      ))}
                    </select>
                    <input className="field-input" type="number" step="0.1" placeholder="Dose" value={vetDose} onChange={(e) => setVetDose(e.target.value)} />
                    <input className="field-input" placeholder="Note (optionnel)" value={vetNote} onChange={(e) => setVetNote(e.target.value)} />
                  </div>
                  <div>
                    <button type="button" className="btn btn-primary" onClick={handleAddVetTreatment}>
                      <Stethoscope size={17} weight="bold" />
                      <span>Valider le soin</span>
                    </button>
                  </div>
                </section>
              </div>
            )}

            {/* CLIENTS */}
            {activeTab === 'clients_credits' && (
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 17 }}>Répertoire clients</h2>
                  <div className="search-inline" style={{ width: 'min(260px, 100%)' }}>
                    <MagnifyingGlass size={16} />
                    <input className="field-input" placeholder="Nom ou téléphone…" value={tabQuery} onChange={(e) => setTabQuery(e.target.value)} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
                  <input className="field-input" placeholder="Nom complet" value={clientName} onChange={(e) => setClientName(e.target.value)} />
                  <input className="field-input" placeholder="Téléphone" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} />
                  <input className="field-input" placeholder="Localité / Marché" value={clientLocation} onChange={(e) => setClientLocation(e.target.value)} />
                </div>

                {duplicateClient && (
                  <div className="dedup-banner" role="alert">
                    <span>
                      <strong>Déjà enregistré :</strong> {duplicateClient.name}
                      {duplicateClient.phone ? ` (${duplicateClient.phone})` : ''}.
                    </span>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => { setSaleClient(duplicateClient.name); openView('ventes'); }}>
                      Nouvelle vente
                    </button>
                  </div>
                )}

                <div>
                  <button type="button" className="btn btn-primary" onClick={handleAddClient} disabled={Boolean(duplicateClient)}>
                    <Plus size={17} weight="bold" />
                    <span>Ajouter le client</span>
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {clients
                    .filter((c) => !nTabQ || normalizeText(`${c.name} ${c.phone} ${c.location || ''}`).includes(nTabQ))
                    .map((c) => {
                      const clientSales = sales.filter((s) => normalizeText(s.clientName || '') === normalizeText(c.name));
                      const totalBought = clientSales.reduce((acc, s) => acc + s.totalAmount, 0);
                      return (
                        <SwipeRow key={c.id} onDelete={() => void handleDeleteClient(c)}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                            <div>
                              <strong style={{ fontSize: 15 }}>{c.name}</strong>
                              <div className="mono-num" style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                                {c.phone || 'Sans numéro'}{c.location ? ` · ${c.location}` : ''} · {clientSales.length} vente(s) ({formatCurrency(totalBought, currency)})
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              {c.phone && <CopyButton text={c.phone} label="Numéro" copiedLabel="Copié" onCopied={() => toast.success('Numéro copié.')} />}
                              <button type="button" className="btn btn-sm" onClick={() => { setSaleClient(c.name); openView('ventes'); }}>Vendre</button>
                              <button type="button" className="btn btn-sm" aria-label="Retirer" onClick={() => void handleDeleteClient(c)} style={{ color: 'var(--danger-text)' }}>
                                <Trash size={15} />
                              </button>
                            </div>
                          </div>
                        </SwipeRow>
                      );
                    })}
                  {clients.length === 0 && (
                    <div style={{ padding: 14, color: 'var(--text-muted)', fontSize: 13.5 }}>
                      Aucun client enregistré pour le moment.
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* COMMANDES */}
            {activeTab === 'commandes' && (
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <h2 style={{ margin: 0, fontSize: 17 }}>Demandes et commandes</h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
                  <input className="field-input" placeholder="Fournisseur" value={orderSupplier} onChange={(e) => setOrderSupplier(e.target.value)} />
                  <input className="field-input" placeholder="Article" value={orderItemName} onChange={(e) => setOrderItemName(e.target.value)} />
                  <input className="field-input" type="number" placeholder="Quantité" value={orderQty} onChange={(e) => setOrderQty(e.target.value)} />
                </div>
                <div><button type="button" className="btn btn-primary" onClick={handleAddOrder}><Plus size={17} weight="bold" /><span>Créer la demande</span></button></div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {orders.map((o) => (
                    <SwipeRow key={o.idempotencyKey} onDelete={() => void handleDeleteOrder(o)}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <div>
                          <strong className="mono-num">{o.orderNumber}</strong> · <strong>{o.itemName}</strong> ({o.quantity} {o.unit})
                          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{o.supplierName} · {o.status}</div>
                        </div>
                        <button type="button" className="btn btn-sm" onClick={() => void handleDeleteOrder(o)} style={{ color: 'var(--danger-text)' }}>
                          <Trash size={15} />
                        </button>
                      </div>
                    </SwipeRow>
                  ))}
                  {orders.length === 0 && <div style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>Aucune commande enregistrée.</div>}
                </div>
              </section>
            )}

            {/* MODULE PERSONNALISÉ CRÉÉ PAR L'UTILISATEUR */}
            {activeCustomMod && (
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 18 }}>{activeCustomMod.name}</h2>
                    {activeCustomMod.description && (
                      <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{activeCustomMod.description}</div>
                    )}
                  </div>
                  <PressHoldButton
                    label="Supprimer ce module"
                    holdingLabel="Suppression…"
                    durationMs={950}
                    variant="danger"
                    className="btn-sm"
                    icon={<Trash size={15} />}
                    onConfirm={() => void handleDeleteCustomModule(activeCustomMod)}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 10 }}>
                  <input className="field-input" placeholder="Libellé (ex: Bassin 1, Lot A…)" value={ceTitle} onChange={(e) => setCeTitle(e.target.value)} />
                  <input className="field-input" type="number" step="0.01" placeholder={`Quantité (${activeCustomMod.unit})`} value={ceQty} onChange={(e) => setCeQty(e.target.value)} />
                  <input className="field-input" type="number" step="0.01" placeholder={`Valeur / coût (${currency.symbol})`} value={ceAmount} onChange={(e) => setCeAmount(e.target.value)} />
                  <input className="field-input" placeholder="Observation" value={ceNote} onChange={(e) => setCeNote(e.target.value)} />
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <PhotoPicker label="Ajouter une photo" value={cePhoto} token={user.token} isDemoMode={user.isDemoMode} onChange={setCePhoto} />
                  <button type="button" className="btn btn-primary" onClick={() => void handleAddCustomEntry(activeCustomMod)}>
                    <Plus size={17} weight="bold" />
                    <span>Enregistrer</span>
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {customEntries
                    .filter((e) => e.moduleId === activeCustomMod.id)
                    .map((entry) => (
                      <SwipeRow key={entry.id} onDelete={() => void handleDeleteCustomEntry(entry)}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            {entry.photoUrl && (
                              <img src={entry.photoUrl} alt={entry.title} className="item-thumb" onClick={() => setZoomPhoto(entry.photoUrl!)} />
                            )}
                            <div>
                              <strong>{entry.title}</strong>
                              <div className="mono-num" style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                                {entry.occurredAt.slice(0, 10)} · {entry.quantity} {entry.unit}
                                {entry.amount > 0 ? ` · ${formatCurrency(entry.amount, currency)}` : ''}
                                {entry.note ? ` · ${entry.note}` : ''}
                              </div>
                            </div>
                          </div>
                          <button type="button" className="btn btn-sm" onClick={() => void handleDeleteCustomEntry(entry)} style={{ color: 'var(--danger-text)' }}>
                            <Trash size={15} />
                          </button>
                        </div>
                      </SwipeRow>
                    ))}
                  {customEntries.filter((e) => e.moduleId === activeCustomMod.id).length === 0 && (
                    <div style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>
                      Aucune saisie dans « {activeCustomMod.name} » pour le moment.
                    </div>
                  )}
                </div>
              </section>
            )}


            {activeTab === 'rapports_pdf' && (
              <ReportsView
                farmName={user.farmName}
                farmId={user.farmId}
                currency={currency}
                sales={sales}
                expenses={expenses}
                items={items}
                movements={movements}
                animals={animals}
                clients={clients}
              />
            )}

            {activeTab === 'equipe' && <TeamView user={user} />}
            {activeTab === 'support' && <SupportView user={user} />}
            {activeTab === 'nodexia_admin' && user.isSuperAdmin && <SuperAdminView user={user} />}

            {/* PARAMÈTRES + CRÉATEUR DE MODULES PERSONNALISÉS (ZÉRO JARGON) */}
            {activeTab === 'parametres' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {/* 1. Créer ses propres modules */}
                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>Créer un module sur mesure</h2>
                    <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                      Ajoutez vos propres rubriques (ex. Pisciculture, Poulailler, Apiculture, Récolte café) : elles apparaissent immédiatement dans votre menu.
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                    <input className="field-input" placeholder="Nom du module" value={cmName} onChange={(e) => setCmName(e.target.value)} />
                    <input className="field-input" placeholder="Unité (kg, L, plateaux…)" value={cmUnit} onChange={(e) => setCmUnit(e.target.value)} />
                    <input className="field-input" placeholder="Description courte (optionnel)" value={cmDesc} onChange={(e) => setCmDesc(e.target.value)} />
                  </div>
                  <div>
                    <button type="button" className="btn btn-primary" onClick={() => void handleCreateCustomModule()}>
                      <Plus size={17} weight="bold" />
                      <span>Créer le module</span>
                    </button>
                  </div>
                </section>

                {/* 2. Modules prêts à l'emploi */}
                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>Modules complémentaires</h2>
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 8 }}>
                    Une fois activés, ouvrez-les à tout moment depuis le bouton <strong>Plus</strong> en bas sur téléphone ou la barre gauche sur ordinateur.
                  </div>
                  {OPTIONAL_MODULES.map((m) => {
                    const active = enabledModules.includes(m.id as OptionalModuleId);
                    return (
                      <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, padding: '12px 0', borderBottom: '1px solid var(--border)' }}>
                        <div>
                          <strong>{m.label}</strong>
                          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{m.description}</div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {active && (
                            <button type="button" className="btn btn-sm" onClick={() => openView(m.id)}>Ouvrir</button>
                          )}
                          <ToggleSwitch
                            checked={active}
                            ariaLabel={`Activer ${m.label}`}
                            onChange={(next) => {
                              const id = m.id as OptionalModuleId;
                              const nextMods = next ? (enabledModules.includes(id) ? enabledModules : [...enabledModules, id]) : enabledModules.filter((x) => x !== id);
                              setEnabledModules(nextMods);
                              toast.success(`Module « ${m.label} » ${next ? 'activé' : 'désactivé'}.`);
                              if (!user.isDemoMode && user.role === 'admin' && navigator.onLine) {
                                void saveFarmSettings(user.token, { name: user.farmName, currencyCode: currency.code, currencySymbol: currency.symbol, enabledModules: nextMods }).catch(() => {});
                              }
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </section>

                {/* 3. Préférences, devise & lien d'équipe */}
                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: 14, borderBottom: '1px solid var(--border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {theme === 'dark' ? <Moon size={20} weight="duotone" /> : <Sun size={20} weight="duotone" />}
                      <div>
                        <strong style={{ display: 'block' }}>Mode sombre</strong>
                        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Confortable le soir ou dans les bâtiments peu éclairés.</span>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={theme === 'dark'}
                      onChange={(next) => setTheme(next ? 'dark' : 'light')}
                      ariaLabel="Activer le mode sombre"
                    />
                  </div>

                  <div>
                    <strong style={{ display: 'block', marginBottom: 10 }}>Devise de l’exploitation</strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {CURRENCIES.map((cur) => (
                        <button
                          key={cur.code}
                          type="button"
                          className={`btn btn-sm ${currency.code === cur.code ? 'btn-primary' : ''}`}
                          onClick={() => {
                            setCurrency(cur);
                            toast.success(`Devise : ${cur.code}`);
                            if (!user.isDemoMode && user.role === 'admin' && navigator.onLine) {
                              void saveFarmSettings(user.token, { name: user.farmName, currencyCode: cur.code, currencySymbol: cur.symbol, enabledModules }).catch(() => {});
                            }
                          }}
                        >
                          {cur.code} ({cur.symbol})
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ padding: '14px 16px', borderRadius: 12, background: 'var(--surface-alt)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <strong>Adresse d’accès de votre équipe</strong>
                      <div className="mono-num" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>https://{farmDomain}</div>
                    </div>
                    <CopyButton text={`https://${farmDomain}`} label="Copier le lien" copiedLabel="Lien copié" onCopied={() => toast.success('Lien de votre ferme copié.')} />
                  </div>

                  <div style={{ padding: '14px 16px', borderRadius: 12, background: 'var(--surface-alt)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <strong>Mises à jour de l’application</strong>
                      <div className="mono-num" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Version {APP_VERSION}</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        const info = await checkRemoteUpdate();
                        if (info?.hasUpdate) {
                          setRemoteUpdate(info);
                          toast.info(`Nouvelle version ${info.latestVersion} disponible.`);
                        } else {
                          toast.success('Votre application est à jour.');
                        }
                      }}
                    >
                      <ArrowsClockwise size={15} weight="bold" />
                      <span>Vérifier</span>
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {user.isDemoMode && (
                      <PressHoldButton
                        label="Maintenir pour vider la démo"
                        holdingLabel="Réinitialisation…"
                        durationMs={1000}
                        variant="danger"
                        icon={<Trash size={16} />}
                        onConfirm={() => void handleResetDemoCache()}
                      />
                    )}
                    <PressHoldButton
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
                            alertsText: activeAlerts.length > 0 ? `${activeAlerts.length} alerte(s)` : 'Tout OK',
                            syncText: lastSyncedAt ? `Synchro ${lastSyncedAt.slice(11, 16)}` : 'Synchronisé',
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
                          {lastSyncedAt ? `Dernière synchro : ${lastSyncedAt.slice(11, 19)}` : 'Synchronisation automatique toutes les 15 s'}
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
                            placeholder={`Tapez "${user.farmSlug}" pour confirmer`}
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
                  )}
                </section>
              </div>
            )}

            {/* MODULES COMPLÉMENTAIRES PRÉ-CONFIGURÉS (Abattages, Lait, Salaires, Rapports) */}
            {OPTIONAL_MODULES.some((m) => m.id === activeTab && m.id !== 'clients_credits' && m.id !== 'rapports_pdf') && (() => {
              const modDef = OPTIONAL_MODULES.find((m) => m.id === activeTab)!;
              const synthMod: CustomModuleDef = {
                id: modDef.id,
                farmId: user.farmId,
                name: modDef.label,
                unit: modDef.id === 'lait' ? 'L' : modDef.id === 'abattages' ? 'kg' : 'unités',
                description: modDef.description,
                createdAt: '',
              };
              const list = customEntries.filter((e) => e.moduleId === modDef.id);
              return (
                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div>
                    <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>{modDef.label}</h2>
                    <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>{modDef.description}</div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 10 }}>
                    <input className="field-input" placeholder="Libellé / détail" value={ceTitle} onChange={(e) => setCeTitle(e.target.value)} />
                    <input className="field-input" type="number" step="0.01" placeholder={`Quantité (${synthMod.unit})`} value={ceQty} onChange={(e) => setCeQty(e.target.value)} />
                    <input className="field-input" type="number" step="0.01" placeholder={`Montant (${currency.symbol})`} value={ceAmount} onChange={(e) => setCeAmount(e.target.value)} />
                    <input className="field-input" placeholder="Observation" value={ceNote} onChange={(e) => setCeNote(e.target.value)} />
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <PhotoPicker label="Photo (optionnel)" value={cePhoto} token={user.token} isDemoMode={user.isDemoMode} onChange={setCePhoto} />
                    <button type="button" className="btn btn-primary" onClick={() => void handleAddCustomEntry(synthMod)}>
                      <Plus size={17} weight="bold" />
                      <span>Enregistrer</span>
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {list.map((entry) => (
                      <SwipeRow key={entry.id} onDelete={() => void handleDeleteCustomEntry(entry)}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            {entry.photoUrl && <img src={entry.photoUrl} alt={entry.title} className="item-thumb" onClick={() => setZoomPhoto(entry.photoUrl!)} />}
                            <div>
                              <strong>{entry.title}</strong>
                              <div className="mono-num" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                                {entry.occurredAt.slice(0, 10)} · {entry.quantity} {entry.unit}
                                {entry.amount > 0 ? ` · ${formatCurrency(entry.amount, currency)}` : ''}
                              </div>
                            </div>
                          </div>
                          <button type="button" className="btn btn-sm" onClick={() => void handleDeleteCustomEntry(entry)} style={{ color: 'var(--danger-text)' }}>
                            <Trash size={15} />
                          </button>
                        </div>
                      </SwipeRow>
                    ))}
                    {list.length === 0 && <div style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>Aucune ligne enregistrée dans {modDef.label}.</div>}
                  </div>
                </section>
              );
            })()}
          </div>
        </main>
      </div>

      {/* BARRE MOBILE PROPRE : 4 ESSENTIELS + "PLUS" POUR ACCÉDER À TOUT */}
      <nav className="mobile-nav" aria-label="Navigation mobile">
        {([
          { id: 'dashboard', label: 'Accueil' },
          { id: 'ventes', label: 'Ventes' },
          { id: 'stock', label: 'Stock' },
          { id: 'animaux', label: 'Animaux' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`mobile-nav-btn ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => openView(tab.id)}
          >
            <TabIcon id={tab.id} size={22} active={activeTab === tab.id} />
            <span>{tab.label}</span>
          </button>
        ))}
        <button
          type="button"
          className={`mobile-nav-btn ${drawerOpen ? 'active' : ''}`}
          onClick={() => setDrawerOpen(true)}
        >
          <SquaresFour size={22} weight={drawerOpen ? 'fill' : 'duotone'} />
          <span>Plus</span>
        </button>
      </nav>

      {/* TIROIR COMPLET « TOUS VOS MODULES » (MOBILE) */}
      {drawerOpen && (
        <div className="sheet-backdrop" role="dialog" aria-label="Tous les modules" onClick={() => setDrawerOpen(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>Tous vos modules</h2>
              <button type="button" className="icon-btn" aria-label="Fermer" onClick={() => setDrawerOpen(false)}>
                <X size={18} weight="bold" />
              </button>
            </div>

            <div className="sheet-group-title">Gestion quotidienne</div>
            <div className="sheet-grid">
              {CORE_MODULES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`sheet-tile ${activeTab === m.id ? 'active' : ''}`}
                  onClick={() => openView(m.id)}
                >
                  <TabIcon id={m.id} size={20} active={activeTab === m.id} />
                  <span>{m.shortLabel}</span>
                </button>
              ))}
            </div>

            {(activeOptionalDefs.length > 0 || customModules.length > 0) && (
              <>
                <div className="sheet-group-title">Modules activés & sur mesure</div>
                <div className="sheet-grid">
                  {activeOptionalDefs.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`sheet-tile ${activeTab === m.id ? 'active' : ''}`}
                      onClick={() => openView(m.id)}
                    >
                      <TabIcon id={m.id} size={20} active={activeTab === m.id} />
                      <span>{m.shortLabel}</span>
                    </button>
                  ))}
                  {customModules.map((cm) => (
                    <button
                      key={cm.id}
                      type="button"
                      className={`sheet-tile ${activeTab === `custom:${cm.id}` ? 'active' : ''}`}
                      onClick={() => openView(`custom:${cm.id}`)}
                    >
                      <SquaresFour size={20} weight="duotone" />
                      <span>{cm.name}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="sheet-group-title">Équipe & assistance</div>
            <div className="sheet-grid">
              <button type="button" className={`sheet-tile ${activeTab === 'equipe' ? 'active' : ''}`} onClick={() => openView('equipe')}>
                <UsersThree size={20} weight="duotone" /><span>Équipe & rôles</span>
              </button>
              <button type="button" className={`sheet-tile ${activeTab === 'support' ? 'active' : ''}`} onClick={() => openView('support')}>
                <ChatCircleDots size={20} weight="duotone" /><span>Assistance</span>
              </button>
              {user.isSuperAdmin && (
                <button type="button" className={`sheet-tile ${activeTab === 'nodexia_admin' ? 'active' : ''}`} onClick={() => openView('nodexia_admin')}>
                  <ShieldCheck size={20} weight="duotone" /><span>Console Nodexia</span>
                </button>
              )}
            </div>

            <div style={{ marginTop: 18, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openView('parametres')}>
                <Plus size={16} weight="bold" />
                <span>Créer un module</span>
              </button>
              <button type="button" className="btn btn-sm" onClick={() => openView('parametres')}>
                <GearSix size={16} weight="duotone" />
                <span>Paramètres</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <CommandSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={(tab, q) => openView(tab as ActiveView, q || '')}
        items={items}
        clients={clients}
        animals={animals}
        sales={sales}
        expenses={expenses}
        customModules={customModules}
        currency={currency}
      />

      <NotificationCenter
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
      />

      {zoomPhoto && (
        <div className="photo-lightbox" role="dialog" aria-label="Aperçu photo" onClick={() => setZoomPhoto(null)}>
          <img src={zoomPhoto} alt="Aperçu agrandi" />
        </div>
      )}
    </>
  );
}
