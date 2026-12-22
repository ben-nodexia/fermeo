import { useEffect, useState } from 'react';

interface Props {
  value: number;
  formatter?: (val: number) => string;
}

/** Roulement de chiffres une seule fois à l'affichage (rAF + easeOut, respect reduced-motion). */
export function NumberTicker({ value, formatter = (v) => String(Math.round(v)) }: Props) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    const duration = 450;
    let raf = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(value * eased);
      if (progress < 1) raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <span>{formatter(display)}</span>;
}
