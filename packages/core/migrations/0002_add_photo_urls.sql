-- ============================================================================
-- Ferméo v1.1 — Ajout des photos produits, animaux, médicaments et justificatifs
-- Les images compressées sont stockées par ferme dans Cloudflare R2 (fermeo-storage).
-- ============================================================================
ALTER TABLE stock_items ADD COLUMN photo_url TEXT;
ALTER TABLE animals ADD COLUMN photo_url TEXT;
ALTER TABLE expenses ADD COLUMN photo_url TEXT;
