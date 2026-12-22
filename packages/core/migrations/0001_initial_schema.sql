-- ============================================================================
-- Ferméo v1 — Schéma SQLite / Cloudflare D1 (Multi-fermes isolées)
-- Toutes les tables métier portent farm_id pour garantir une isolation stricte.
-- ============================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS farms (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,           -- ex: ferme-du-kivu -> ferme-du-kivu.ferm-eo.cv
  name TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'USD',
  currency_symbol TEXT NOT NULL DEFAULT '$',
  exchange_rate_to_usd REAL NOT NULL DEFAULT 1.0,
  enabled_modules_json TEXT NOT NULL DEFAULT '[]', -- modules optionnels activés
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  farm_id TEXT NOT NULL,
  firebase_uid TEXT,                   -- rempli pour Google / Facebook (v2)
  email TEXT NOT NULL,
  password_hash TEXT,                  -- PBKDF2-SHA256 salé (jamais en clair)
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'employe', 'lecteur')),
  active INTEGER NOT NULL DEFAULT 1,
  -- Architecture préparée pour les codes PIN (Version 2)
  pin_hash TEXT,                       -- PBKDF2-SHA256 (v2)
  pin_failed_attempts INTEGER NOT NULL DEFAULT 0,
  pin_locked_until TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  UNIQUE(farm_id, email)
);

-- Appareils enrôlés (architecture préparée pour liaison appareil PIN en v2)
CREATE TABLE IF NOT EXISTS farm_devices (
  id TEXT PRIMARY KEY,
  farm_id TEXT NOT NULL,
  device_fingerprint TEXT NOT NULL,
  label TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('windows', 'macos', 'android', 'web')),
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
);

-- Articles de stock (marchandises, aliments, récoltes, médicaments)
CREATE TABLE IF NOT EXISTS stock_items (
  id TEXT PRIMARY KEY,
  farm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('stock', 'produit', 'medicament', 'aliment', 'autre')),
  unit TEXT NOT NULL,                  -- kg, L, doses, sacs, pièces
  unit_cost REAL NOT NULL DEFAULT 0,   -- en devise de la ferme
  low_stock_threshold REAL NOT NULL DEFAULT 5,
  -- Champs spécifiques médicaments
  batch_number TEXT,
  expiry_date TEXT,                    -- YYYY-MM-DD
  storage_location TEXT,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
);

-- Journal immuable des entrées et sorties (MODÈLE ADDITIF : jamais d'écrasement!)
CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE, -- UUID unique généré hors ligne
  farm_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('marchandise', 'medicament', 'animal', 'produit')),
  direction TEXT NOT NULL CHECK (direction IN ('entree', 'sortie', 'ajustement')),
  quantity REAL NOT NULL,               -- positif pour entree, négatif pour sortie, signé pour ajustement
  unit_price REAL NOT NULL DEFAULT 0,
  motif TEXT NOT NULL,
  reference_id TEXT,                    -- lien vers vente, dépense, commande ou inventaire
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  occurred_at TEXT NOT NULL,            -- date/heure ISO de l'opération terrain
  synced_at TEXT,
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  farm_id TEXT NOT NULL,
  item_id TEXT,
  item_name TEXT NOT NULL,
  quantity REAL NOT NULL,
  unit TEXT NOT NULL,
  unit_price REAL NOT NULL,
  total_amount REAL NOT NULL,
  client_name TEXT,
  payment_method TEXT NOT NULL DEFAULT 'caisse',
  occurred_at TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  farm_id TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  quantity REAL NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL,
  total_amount REAL NOT NULL,
  from_stock_item_id TEXT,              -- si dépense issue du stock
  occurred_at TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS animals (
  id TEXT PRIMARY KEY,
  farm_id TEXT NOT NULL,
  tag_code TEXT NOT NULL,
  species TEXT NOT NULL,
  breed TEXT,
  sex TEXT CHECK (sex IN ('M', 'F')),
  birth_date TEXT,
  weight_kg REAL NOT NULL DEFAULT 0,
  health_status TEXT NOT NULL DEFAULT 'Sain',
  status TEXT NOT NULL DEFAULT 'Actif' CHECK (status IN ('Actif', 'Vendu', 'Abattu', 'Decede', 'Transfere')),
  updated_at TEXT NOT NULL,
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  farm_id TEXT NOT NULL,
  order_number TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  item_id TEXT,
  item_name TEXT NOT NULL,
  quantity REAL NOT NULL,
  unit TEXT NOT NULL,
  estimated_total REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('demande', 'commandee', 'recue', 'annulee')),
  requested_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  received_at TEXT,
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS inventory_counts (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  farm_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  expected_qty REAL NOT NULL,
  counted_qty REAL NOT NULL,
  variance_qty REAL NOT NULL,           -- counted_qty - expected_qty
  motif TEXT NOT NULL,
  counted_by TEXT NOT NULL,
  counted_at TEXT NOT NULL,
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
);

-- Journal de synchronisation serveur (curseur incrémental + déduplication)
CREATE TABLE IF NOT EXISTS sync_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  idempotency_key TEXT NOT NULL UNIQUE,
  farm_id TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  user_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- File locale hors ligne (utilisée uniquement dans SQLite client Windows/Android)
CREATE TABLE IF NOT EXISTS sync_outbox (
  idempotency_key TEXT PRIMARY KEY,
  farm_id TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);

CREATE INDEX IF NOT EXISTS idx_movements_farm_item ON stock_movements(farm_id, item_id);
CREATE INDEX IF NOT EXISTS idx_movements_farm_date ON stock_movements(farm_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_sales_farm_date ON sales(farm_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_expenses_farm_date ON expenses(farm_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_sync_log_farm_seq ON sync_log(farm_id, seq);
