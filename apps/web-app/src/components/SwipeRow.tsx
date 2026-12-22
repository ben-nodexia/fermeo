import { useRef, useState, type ReactNode } from 'react';
import { Trash } from '@phosphor-icons/react';

interface Props {
  children: ReactNode;
  actionLabel?: string;
  onDelete: () => void;
}

export function SwipeRow({ children, actionLabel = 'Retirer', onDelete }: Props) {
  const [offset, setOffset] = useState(0);
  const startX = useRef<number | null>(null);

  return (
    <div className="swipe-container">
      <button
        type="button"
        className="swipe-bg-action"
        onClick={() => {
          setOffset(0);
          onDelete();
        }}
      >
        <Trash size={16} weight="bold" />
        <span>{actionLabel}</span>
      </button>
      <div
        className="swipe-fg"
        style={{ transform: `translateX(${offset}px)` }}
        onTouchStart={(e) => { startX.current = e.touches[0]?.clientX ?? null; }}
        onTouchMove={(e) => {
          if (startX.current === null) return;
          const dx = (e.touches[0]?.clientX ?? startX.current) - startX.current;
          if (dx < 0) setOffset(Math.max(-96, dx));
          else if (offset < 0) setOffset(Math.min(0, -96 + dx));
        }}
        onTouchEnd={() => {
          startX.current = null;
          setOffset((prev) => (prev < -48 ? -96 : 0));
        }}
      >
        {children}
      </div>
    </div>
  );
}
