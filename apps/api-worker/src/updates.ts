import type { Env } from './types';

export interface ReleaseManifest {
  version: string;
  versionCode?: number;
  notes: string;
  pub_date: string;
  downloadUrl: string;
  sha256?: string;
  mandatory?: boolean;
  // Champs compatibles Tauri v2 Updater pour desktop
  platforms?: Record<string, { url: string; signature?: string }>;
}

const ALLOWED_PLATFORMS = new Set(['android', 'desktop']);

/**
 * Lit le manifeste latest.json depuis Cloudflare R2 (bucket STORAGE)
 * pour la plateforme demandée ('android' ou 'desktop').
 */
export async function getLatestReleaseManifest(
  env: Env,
  platform: string
): Promise<ReleaseManifest | null> {
  if (!ALLOWED_PLATFORMS.has(platform)) return null;
  const obj = await env.STORAGE.get(`updates/${platform}/latest.json`);
  if (!obj) return null;
  return (await obj.json()) as ReleaseManifest;
}

/**
 * Diffuse un fichier de mise à jour (.apk, .exe, .nsis.zip, latest.json)
 * stocké dans Cloudflare R2 (STORAGE) en HTTPS direct.
 */
export async function serveUpdateArtifact(
  env: Env,
  platform: string,
  filename: string
): Promise<Response> {
  if (!ALLOWED_PLATFORMS.has(platform)) {
    return new Response('Plateforme non supportée.', { status: 400 });
  }
  // Empêcher toute traversée de chemin
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
    return new Response('Nom de fichier invalide.', { status: 400 });
  }

  const obj = await env.STORAGE.get(`updates/${platform}/${filename}`);
  if (!obj) {
    return new Response('Fichier de mise à jour introuvable.', { status: 404 });
  }

  const headers = new Headers();
  if (filename.endsWith('.apk')) {
    headers.set('Content-Type', 'application/vnd.android.package-archive');
    headers.set('Content-Disposition', `attachment; filename="${filename}"`);
  } else if (filename.endsWith('.exe')) {
    headers.set('Content-Type', 'application/vnd.microsoft.portable-executable');
    headers.set('Content-Disposition', `attachment; filename="${filename}"`);
  } else if (filename.endsWith('.json')) {
    headers.set('Content-Type', 'application/json; charset=utf-8');
    headers.set('Cache-Control', 'no-cache');
  } else {
    headers.set('Content-Type', 'application/octet-stream');
  }

  if (!filename.endsWith('.json')) {
    headers.set('Cache-Control', 'public, max-age=3600');
  }
  headers.set('ETag', obj.httpEtag);

  return new Response(obj.body, { status: 200, headers });
}
