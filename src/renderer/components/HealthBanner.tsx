import { useRef, useState } from 'react';
import type { HealthItem } from '../../ipc-types';
import { DUR, EASE, gsap, MOTION_OK, useGSAP } from '../motion';

/** F26: prominent but non-blocking; overlays the content so nothing shifts under the cursor. */
export function HealthBanner({ items, onRepair }: { items: HealthItem[]; onRepair: () => void }) {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const shown = items.filter((i) => i.level !== 'ok' && !dismissed.includes(i.id));
  useGSAP(() => {
    gsap.matchMedia().add(MOTION_OK, () => { gsap.from('.banner', { y: -8, opacity: 0, duration: DUR.small, ease: EASE.out, stagger: 0.05 }); });
  }, { dependencies: [shown.map((i) => i.id).join()], scope: ref });
  if (shown.length === 0) return null;
  return (
    <div className="banner-stack" ref={ref} role="status">
      {shown.map((i) => (
        <div key={i.id} className={`banner ${i.level === 'error' ? 'banner--error' : ''}`}>
          <p>{i.message}</p>
          {i.id === 'links' && <button type="button" className="btn" onClick={onRepair}>Repair</button>}
          <button type="button" className="btn" onClick={() => setDismissed((d) => [...d, i.id])}>Dismiss</button>
        </div>
      ))}
    </div>
  );
}
