import { useEffect, useRef, useState } from 'react';

export type OrbMode = 'sync' | 'search' | 'save' | 'connect' | 'think';

interface Props {
  label: string;
  mode?: OrbMode;
}

const DOTS = [
  { d: 0, r: 1, c: 0 },
  { d: 1, r: 0, c: 1 },
  { d: 2, r: 1, c: 2 },
  { d: 3, r: 0, c: 0 },
  { d: 4, r: 2, c: 1 },
  { d: 5, r: 0, c: 2 },
  { d: 6, r: 1, c: 0 },
  { d: 7, r: 0, c: 1 },
  { d: 8, r: 1, c: 2 },
];

/**
 * Thinking Orb à 9 points inspiré de Jakub Antalik :
 * - 5 comportements visuels distincts selon l'action réelle
 * - Se met automatiquement en pause hors écran (IntersectionObserver)
 * - Reste fixe si prefers-reduced-motion est activé
 */
export function ThinkingOrb({ label, mode = 'sync' }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => setVisible(entries[0]?.isIntersecting ?? true),
      { threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <span ref={ref} className="thinking-orb" role="status" aria-live="polite">
      <span
        className={`orb-matrix orb-mode-${mode} ${visible ? '' : 'paused'}`}
        aria-hidden="true"
      >
        {DOTS.map((pt, idx) => (
          <i
            key={idx}
            style={{
              ['--d' as string]: pt.d,
              ['--r' as string]: pt.r,
              ['--c' as string]: pt.c,
            }}
          />
        ))}
      </span>
      <span>{label}</span>
    </span>
  );
}
