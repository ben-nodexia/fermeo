-- ============================================================================
-- Ferméo v1.3 — Équipes multi-utilisateurs, Onboarding Ferme & Messagerie Support
-- ============================================================================

ALTER TABLE farms ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS farm_invitations (
  id TEXT PRIMARY KEY,
  farm_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'employe', 'lecteur')),
  invite_code TEXT NOT NULL UNIQUE,
  invited_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_invitations_farm ON farm_invitations(farm_id);
CREATE INDEX IF NOT EXISTS idx_invitations_code ON farm_invitations(invite_code);

CREATE TABLE IF NOT EXISTS support_messages (
  id TEXT PRIMARY KEY,
  farm_id TEXT,
  farm_name TEXT,
  sender_name TEXT NOT NULL,
  sender_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'nouveau' CHECK (status IN ('nouveau', 'repondu', 'resolu')),
  admin_reply TEXT,
  replied_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_support_created ON support_messages(created_at DESC);
