import { fetchWithApiFallback } from './api-client';

export async function compressPhotoFile(file: File, maxDim = 900, quality = 0.78): Promise<{ dataUrl: string; blob: Blob }> {
  const rawUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Impossible de lire l’image sélectionnée.'));
      el.src = rawUrl;
    });

    const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Contexte graphique indisponible.');
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Échec de compression de la photo.'))), 'image/jpeg', quality);
    });
    return { dataUrl, blob };
  } finally {
    URL.revokeObjectURL(rawUrl);
  }
}

export async function prepareAndUploadFarmPhoto(
  file: File,
  token: string,
  isDemoMode?: boolean
): Promise<string> {
  const { dataUrl, blob } = await compressPhotoFile(file);
  if (!navigator.onLine || isDemoMode || !token || token === 'local-offline-demo') {
    return dataUrl;
  }

  try {
    const res = await fetchWithApiFallback('/api/protected/media/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'image/jpeg',
      },
      body: blob,
    });
    if (!res.ok) return dataUrl;
    const payload = (await res.json()) as { url?: string };
    return payload.url || dataUrl;
  } catch {
    return dataUrl;
  }
}
