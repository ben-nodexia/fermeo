import { useEffect, useState } from 'react';

/**
 * Transition d'entrée signature unique : Rideau avec logo (< 900ms, GPU transform uniquement).
 * Respecte prefers-reduced-motion.
 */
export function BrandSplash() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setVisible(false), reduced ? 120 : 890);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;

  return (
    <div className="brand-splash" role="status" aria-label="Ouverture de Ferméo">
      <div className="brand-splash-inner">
        <img src="/favicon.svg" alt="Ferméo" width={60} height={60} style={{ borderRadius: 16 }} />
        <strong style={{ fontFamily: 'var(--font-display)', fontSize: 24, letterSpacing: '-0.03em' }}>
          Ferméo
        </strong>
      </div>
    </div>
  );
}
