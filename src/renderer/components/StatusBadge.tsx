import { useRef } from 'react';
import type { Badge } from '../../ipc-types';
import { DUR, gsap, MOTION_OK, useGSAP } from '../motion';

const TEXT: Record<Badge, string> = { never: 'Never signed in', active: 'Active', soon: 'Expiring soon', expired: 'Expired', unreadable: 'Unreadable' };

export function StatusBadge({ badge }: { badge: Badge }) {
  const ref = useRef<HTMLSpanElement>(null);
  const first = useRef(true);
  // Crossfade only when the state actually changes, not on first paint.
  useGSAP(() => {
    if (first.current) { first.current = false; return; }
    gsap.matchMedia().add(MOTION_OK, () => { gsap.from(ref.current, { opacity: 0, duration: DUR.small, ease: 'power2.out' }); });
  }, { dependencies: [badge], scope: ref });
  return <span ref={ref} className={`badge badge--${badge}`}>{TEXT[badge]}</span>;
}
