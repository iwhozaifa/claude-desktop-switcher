import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { DUR, EASE, gsap, MOTION_OK, useGSAP } from '../motion';

export interface MenuItem { label: string; onSelect: () => void; danger?: boolean; separatorBefore?: boolean }

/** Per-card overflow menu: arrow keys move, Esc closes and returns focus to the trigger. */
export function OverflowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useGSAP(() => {
    if (!open) return;
    anchor.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    gsap.matchMedia().add(MOTION_OK, () => {
      gsap.from('.menu', { scale: 0.96, opacity: 0, duration: DUR.micro, ease: EASE.out, transformOrigin: 'top right' });
    });
  }, { dependencies: [open], scope: anchor });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!anchor.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const close = () => { setOpen(false); trigger.current?.focus(); };
  const onKey = (e: KeyboardEvent) => {
    const els = [...(anchor.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); els[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); els.at(-1)?.focus(); }
    else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <div className="menu-anchor" ref={anchor} onKeyDown={onKey}>
      <button ref={trigger} type="button" className="icon-btn" aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </button>
      {open && (
        <div className="menu" role="menu" id={menuId} aria-label={label}>
          {items.map((it) => (
            <div key={it.label}>
              {it.separatorBefore && <hr />}
              <button type="button" role="menuitem" tabIndex={-1} className={it.danger ? 'danger' : undefined} onClick={() => { setOpen(false); it.onSelect(); }}>{it.label}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
