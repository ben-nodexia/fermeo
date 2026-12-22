import { useState, type ChangeEvent } from 'react';
import { Camera } from '@phosphor-icons/react';
import { prepareAndUploadFarmPhoto } from '../adapters/media';

interface Props {
  label?: string;
  value?: string;
  token: string;
  isDemoMode?: boolean;
  onChange: (url: string | undefined) => void;
}

export function PhotoPicker({ label = 'Ajouter une photo', value, token, isDemoMode, onChange }: Props) {
  const [busy, setBusy] = useState(false);

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const url = await prepareAndUploadFarmPhoto(file, token, isDemoMode);
      onChange(url);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <label className="btn btn-sm" style={{ minHeight: 40, padding: '0 14px' }}>
        <Camera size={17} weight="duotone" />
        <span>{busy ? 'Traitement…' : value ? 'Changer la photo' : label}</span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          disabled={busy}
          onChange={handleFile}
        />
      </label>
      {value && (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <img
            src={value}
            alt="Aperçu"
            style={{ width: 42, height: 42, borderRadius: 9, objectFit: 'cover', border: '1px solid var(--border)' }}
          />
          <button type="button" className="btn btn-sm" onClick={() => onChange(undefined)}>
            Retirer
          </button>
        </div>
      )}
    </div>
  );
}
