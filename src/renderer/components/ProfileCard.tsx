import { useRef, type CSSProperties } from 'react';
import { formatRemaining } from '../../core/format';
import type { CardVM } from '../../ipc-types';
import { DUR, EASE, gsap, MOTION_OK, useGSAP } from '../motion';
import { paletteVars } from '../theme';
import { OverflowMenu, type MenuItem } from './OverflowMenu';
import { StatusBadge } from './StatusBadge';

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const day = (t: number) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });

export function expiryText(c: CardVM, now: number): string {
  if (c.badge === 'never') return 'Not signed in';
  if (c.badge === 'unreadable') return 'Sign-in state could not be read';
  if (c.expiresAt === null) return 'Expiry unknown';
  if (c.expiresAt <= now) return 'Session expired';
  return `Expires in ${formatRemaining(c.expiresAt - now)}`;
}

interface Props { card: CardVM; now: number; starting: boolean; onLaunch: () => void; menu: MenuItem[] }

export function ProfileCard({ card, now, starting, onLaunch, menu }: Props) {
  const ref = useRef<HTMLElement>(null);
  const isDefault = card.kind === 'default';
  const meta = [
    card.expiryAsOf && card.expiresAt ? `as of ${new Date(card.expiryAsOf).toDateString() === new Date(now).toDateString() ? clock(card.expiryAsOf) : day(card.expiryAsOf)}` : null,
    card.usage ? `5h ${card.usage.fiveHourPct}% · 7d ${card.usage.sevenDayPct}%` : null,
  ].filter(Boolean).join(' · ');

  // Press feedback plus one accent sweep: answers "did my click register?".
  const { contextSafe } = useGSAP({ scope: ref });
  const launch = contextSafe(() => {
    onLaunch();
    gsap.matchMedia().add(MOTION_OK, () => {
      gsap.timeline({ defaults: { ease: EASE.out } })
        .fromTo(ref.current, { scale: 0.98 }, { scale: 1, duration: DUR.small, ease: EASE.pop, clearProps: 'transform' })
        .fromTo(ref.current!.querySelector('.sweep'), { '--sweep-x': '-120%' }, { '--sweep-x': '320%', duration: 0.6, ease: EASE.inOut }, 0);
    });
  });

  const state = card.running ? 'Running' : starting ? 'Starting…' : 'Stopped';
  return (
    <article
      ref={ref}
      data-flip-id={card.id}
      data-running={card.running ?? undefined}
      className={`card accent-scope ${isDefault ? 'card--default' : 'card--accent'}`}
      style={paletteVars(card.paletteId) as CSSProperties}
      aria-label={`${card.name} profile`}
    >
      <span className="sweep" aria-hidden="true" />
      <div className="card__head">
        <span className={`dot ${card.running ? 'dot--running' : ''}`} aria-hidden="true" />
        <span className="card__state" aria-live="polite">{state}</span>
        {isDefault && <span className="tag">Read-only</span>}
        <OverflowMenu label={`More actions for ${card.name}`} items={menu} />
      </div>
      <h3 className="card__name">{card.name}</h3>
      <p className="card__label">{card.label || (isDefault ? '' : 'Add an email or label from the menu')}</p>
      <div className="card__status">
        <StatusBadge badge={card.badge} />
        <span className="countdown mono">{expiryText(card, now)}</span>
      </div>
      <p className="card__meta mono">{meta}</p>
      <div className="card__foot">
        <button type="button" className="launch" onClick={launch}>
          {card.running ? `Focus ${card.name}` : `Launch ${card.name}`}
        </button>
      </div>
    </article>
  );
}
