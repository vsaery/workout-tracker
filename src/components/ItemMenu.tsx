import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconMore } from './icons';

export interface ItemActions {
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRemove: () => void;
}

/** "⋯" button with move / delete and optional extra content. */
export function ItemMenu({ onMoveUp, onMoveDown, onRemove, children }: ItemActions & { children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  const act = (fn?: () => void) => () => {
    setOpen(false);
    fn?.();
  };
  return (
    <div className="item-menu" ref={ref}>
      <button type="button" className="icon-btn" aria-label="More options" aria-expanded={open} onClick={() => setOpen(!open)}>
        <IconMore />
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          {children}
          {onMoveUp && (
            <button type="button" role="menuitem" onClick={act(onMoveUp)}>
              Move up
            </button>
          )}
          {onMoveDown && (
            <button type="button" role="menuitem" onClick={act(onMoveDown)}>
              Move down
            </button>
          )}
          <button type="button" role="menuitem" className="danger" onClick={act(onRemove)}>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
