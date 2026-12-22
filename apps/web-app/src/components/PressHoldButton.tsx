import { useEffect, useRef, useState, type ReactNode } from 'react';

interface Props {
  label: string;
  holdingLabel?: string;
  durationMs?: number;
  onConfirm: () => void;
  variant?: 'danger' | 'primary';
  icon?: ReactNode;
  disabled?: boolean;
  className?: string;
}

/**
 * Bouton « Maintenir pour confirmer » (Vidéo 3 #7) :
 * empêche les clics accidentels sur les actions critiques (sortie stock, déconnexion, purge).
 */
export function PressHoldButton({
  label,
  holdingLabel = 'Maintenir…',
  durationMs = 1000,
  onConfirm,
  variant = 'danger',
  icon,
  disabled,
  className = '',
}: Props) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const firedRef = useRef(false);

  const stop = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    setProgress(0);
  };

  useEffect(() => () => stop(), []);

  const begin = () => {
    if (disabled) return;
    firedRef.current = false;
    setHolding(true);
    startRef.current = performance.now();

    const tick = (now: number) => {
      const pct = Math.min(1, (now - startRef.current) / durationMs);
      setProgress(pct);
      if (pct >= 1) {
        if (!firedRef.current) {
          firedRef.current = true;
          stop();
          onConfirm();
        }
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      className={`btn press-hold-btn variant-${variant} ${variant === 'primary' ? 'btn-primary' : ''} ${className}`}
      onPointerDown={begin}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !holding) {
          e.preventDefault();
          begin();
        }
      }}
      onKeyUp={stop}
      title="Maintenez appuyé pour confirmer"
    >
      <span
        className="press-hold-fill"
        style={{ transform: `scaleX(${progress})` }}
        aria-hidden="true"
      />
      <span className="press-hold-content">
        {icon}
        <span>{holding ? holdingLabel : label}</span>
      </span>
    </button>
  );
}
