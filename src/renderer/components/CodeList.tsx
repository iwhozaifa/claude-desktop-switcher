import type { CSSProperties } from 'react';
import { formatRemaining } from '../../core/format';
import type { CardVM } from '../../ipc-types';
import { paletteVars } from '../theme';
import { OverflowMenu, type MenuItem } from './OverflowMenu';
import { StatusBadge } from './StatusBadge';

function reloginText(c: CardVM, now: number): string {
  if (c.badge === 'never') return 'Not logged in yet';
  if (c.badge === 'unreadable') return 'Credentials file unreadable';
  if (c.expiresAt === null) return 'Expiry unknown';
  return c.expiresAt <= now ? 'Login expired' : `Re-login in ${formatRemaining(c.expiresAt - now)}`;
}

function accessText(c: CardVM, now: number): string | null {
  if (c.accessExpiresAt === null) return null;
  return c.accessExpiresAt > now ? `access token renews in ${formatRemaining(c.accessExpiresAt - now)}` : 'access token refreshes on next use';
}

interface Props { cards: CardVM[]; now: number; onOpen: (c: CardVM) => void; menuFor: (c: CardVM) => MenuItem[] }

export function CodeList({ cards, now, onOpen, menuFor }: Props) {
  return (
    <ul className="code-list">
      {cards.map((c) => (
        <li key={c.id} className="code-row accent-scope" data-flip-id={c.id} style={paletteVars(c.paletteId) as CSSProperties}>
          <span className="code-row__bar" aria-hidden="true" />
          <div>
            <div className="code-row__name">{c.name}</div>
            <div className="code-row__label">{c.label || 'Email fills in after login'}</div>
          </div>
          <StatusBadge badge={c.badge} />
          <div className="code-row__expiry mono">
            {reloginText(c, now)}
            {accessText(c, now) && <small>{accessText(c, now)}</small>}
          </div>
          <div className="code-row__actions">
            <button type="button" className="btn btn--primary" onClick={() => onOpen(c)}>Open terminal</button>
            <OverflowMenu label={`More actions for ${c.name}`} items={menuFor(c)} />
          </div>
        </li>
      ))}
    </ul>
  );
}
