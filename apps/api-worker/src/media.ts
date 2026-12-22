import type { Env } from './types';

const ALLOWED_MIME = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 Mo max après compression client

/**
 * Enregistre une photo (produit, animal, médicament, justificatif) dans Cloudflare R2
 * sous un préfixe strictement isolé par ferme : farms/{farmId}/media/{uuid}.{ext}
 */
export async function uploadFarmPhoto(
  env: Env,
  farmId: string,
  contentType: string,
  body: ArrayBuffer
): Promise<{ key: string; url: string }> {
  const mime = (contentType || 'image/jpeg').split(';')[0].trim().toLowerCase();
  const ext = ALLOWED_MIME.get(mime);
  if (!ext) {
    throw new Error('Format image non supporté (JPEG, PNG ou WebP uniquement).');
  }
  if (body.byteLength === 0 || body.byteLength > MAX_PHOTO_BYTES) {
    throw new Error('La taille de la photo doit être comprise entre 1 octet et 2 Mo.');
  }

  const fileId = crypto.randomUUID();
  const filename = `${fileId}.${ext}`;
  const key = `farms/${farmId}/media/${filename}`;

  await env.STORAGE.put(key, body, {
    httpMetadata: {
      contentType: mime,
      cacheControl: 'public, max-age=31536000, immutable',
    },
  });

  return {
    key,
    url: `https://api.${env.APP_BASE_DOMAIN}/api/media/${encodeURIComponent(farmId)}/${filename}`,
  };
}

/**
 * Sert une photo stockée dans Cloudflare R2.
 */
export async function serveFarmPhoto(
  env: Env,
  farmId: string,
  filename: string
): Promise<Response> {
  if (!/^[a-zA-Z0-9_-]+$/.test(farmId) || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
    return new Response('Paramètres invalides.', { status: 400 });
  }
  const obj = await env.STORAGE.get(`farms/${farmId}/media/${filename}`);
  if (!obj) {
    return new Response('Photo introuvable.', { status: 404 });
  }
  const headers = new Headers();
  headers.set('Content-Type', obj.httpMetadata?.contentType || 'image/jpeg');
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('ETag', obj.httpEtag);
  return new Response(obj.body, { status: 200, headers });
}
