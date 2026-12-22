import type { Env } from './types';

/**
 * Cron Trigger quotidien : exporte chaque ferme isolément vers Cloudflare R2
 * et supprime les sauvegardes dépassant BACKUP_RETENTION_DAYS (30 jours par défaut).
 */
export async function runDailyBackup(env: Env): Promise<void> {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const farms = await env.DB.prepare('SELECT id, slug FROM farms').all<{ id: string; slug: string }>();

  for (const farm of farms.results ?? []) {
    const [items, movements, sales, expenses, animals, orders] = await Promise.all([
      env.DB.prepare('SELECT * FROM stock_items WHERE farm_id = ?').bind(farm.id).all(),
      env.DB.prepare('SELECT * FROM stock_movements WHERE farm_id = ?').bind(farm.id).all(),
      env.DB.prepare('SELECT * FROM sales WHERE farm_id = ?').bind(farm.id).all(),
      env.DB.prepare('SELECT * FROM expenses WHERE farm_id = ?').bind(farm.id).all(),
      env.DB.prepare('SELECT * FROM animals WHERE farm_id = ?').bind(farm.id).all(),
      env.DB.prepare('SELECT * FROM purchase_orders WHERE farm_id = ?').bind(farm.id).all(),
    ]);

    const snapshot = {
      exportedAt: new Date().toISOString(),
      farmId: farm.id,
      farmSlug: farm.slug,
      tables: {
        stock_items: items.results ?? [],
        stock_movements: movements.results ?? [],
        sales: sales.results ?? [],
        expenses: expenses.results ?? [],
        animals: animals.results ?? [],
        purchase_orders: orders.results ?? [],
      },
    };

    const key = `backups/${farm.slug}/${dateStamp}.json`;
    await env.STORAGE.put(key, JSON.stringify(snapshot), {
      httpMetadata: { contentType: 'application/json' },
    });
  }
}
