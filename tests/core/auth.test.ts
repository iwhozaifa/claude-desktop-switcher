import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeStatus, readCodeCredentials, readCodeEmail, readCookieExpiry, readDesktopAuth, webkitToUnixMs, type OpenDb } from '../../src/core/auth';
import { formatRemaining } from '../../src/core/format';
import { put, tempDir } from './helpers';

const openDb: OpenDb = (file) => new DatabaseSync(file, { readOnly: true }) as unknown as ReturnType<OpenDb>;
const H = 3_600_000;

describe('readDesktopAuth', () => {
  it('missing directory → never signed in', () => expect(readDesktopAuth(path.join(tempDir(), 'nope'))).toBe('never'));
  it('config without oauth keys → never', () => {
    const d = tempDir(); put(d, 'config.json', JSON.stringify({ locale: 'en-US' }));
    expect(readDesktopAuth(d)).toBe('never');
  });
  it('oauth:tokenCacheV2 present → signedIn (value never inspected)', () => {
    const d = tempDir(); put(d, 'config.json', JSON.stringify({ 'oauth:tokenCacheV2': 'djEw...' }));
    expect(readDesktopAuth(d)).toBe('signedIn');
  });
  it('corrupt config.json → unreadable', () => {
    const d = tempDir(); put(d, 'config.json', '{"oauth:tokenCache": "abc');
    expect(readDesktopAuth(d)).toBe('unreadable');
  });
  it('JSON that is not an object → unreadable', () => {
    const d = tempDir(); put(d, 'config.json', '[1,2]');
    expect(readDesktopAuth(d)).toBe('unreadable');
  });
});

describe('readCookieExpiry', () => {
  function cookieDb(rows: Array<[string, string, bigint]>): string {
    const d = tempDir();
    put(d, 'Network/.keep', '');
    const db = new DatabaseSync(path.join(d, 'Network', 'Cookies'));
    db.exec('CREATE TABLE cookies (host_key TEXT, name TEXT, value TEXT, encrypted_value BLOB, expires_utc INTEGER)');
    const ins = db.prepare('INSERT INTO cookies (host_key, name, value, encrypted_value, expires_utc) VALUES (?, ?, ?, ?, ?)');
    for (const [h, n, e] of rows) ins.run(h, n, '', Buffer.from('v10secret'), e);
    db.close();
    return d;
  }
  const toWebkit = (ms: number) => BigInt(ms + 11_644_473_600_000) * 1000n;

  it('reads expires_utc of the session cookie', () => {
    const at = Date.UTC(2027, 0, 1);
    const d = cookieDb([['.claude.ai', 'sessionKey', toWebkit(at)], ['.claude.ai', 'other', toWebkit(at + H)]]);
    expect(readCookieExpiry(d, openDb)).toEqual({ kind: 'ok', expiresAt: at });
  });
  it('no session cookie → absent', () => expect(readCookieExpiry(cookieDb([['.claude.ai', 'x', 1n]]), openDb)).toEqual({ kind: 'absent' }));
  it('session cookie with expiry 0 (session-only) → absent', () => expect(readCookieExpiry(cookieDb([['.claude.ai', 'sessionKey', 0n]]), openDb)).toEqual({ kind: 'absent' }));
  it('no Cookies file → absent', () => expect(readCookieExpiry(tempDir(), openDb)).toEqual({ kind: 'absent' }));
  it('locked database (profile running) → locked', () => {
    const d = cookieDb([]);
    const busy: OpenDb = () => { throw new Error('database is locked'); };
    expect(readCookieExpiry(d, busy)).toEqual({ kind: 'locked' });
  });
  it('garbage file → unreadable', () => {
    const d = tempDir(); put(d, 'Network/Cookies', 'not a database at all, just text padding'.repeat(20));
    expect(readCookieExpiry(d, openDb).kind).toBe('unreadable');
  });
  it('webkit epoch conversion', () => expect(webkitToUnixMs(toWebkit(0))).toBe(0));
});

describe('readCodeCredentials', () => {
  it('reads both expiries in ms', () => {
    const d = tempDir(); put(d, '.credentials.json', JSON.stringify({ claudeAiOauth: { accessToken: 'sk-ant-oat01-x', expiresAt: 1796432110120, refreshTokenExpiresAt: 1798129725129 } }));
    expect(readCodeCredentials(d)).toEqual({ kind: 'ok', accessExpiresAt: 1796432110120, refreshExpiresAt: 1798129725129 });
  });
  it('seconds are normalised to ms', () => {
    const d = tempDir(); put(d, '.credentials.json', JSON.stringify({ claudeAiOauth: { expiresAt: 1796432110 } }));
    expect(readCodeCredentials(d)).toEqual({ kind: 'ok', accessExpiresAt: 1796432110000, refreshExpiresAt: null });
  });
  it('truncated file → unreadable', () => {
    const d = tempDir(); put(d, '.credentials.json', '{"claudeAiOauth":{"accessToken":"sk-ant-oat01-abc","expiresAt":17964');
    expect(readCodeCredentials(d)).toEqual({ kind: 'unreadable' });
  });
  it('missing expiresAt → unreadable', () => {
    const d = tempDir(); put(d, '.credentials.json', JSON.stringify({ claudeAiOauth: {} }));
    expect(readCodeCredentials(d)).toEqual({ kind: 'unreadable' });
  });
  it('never logged in → absent', () => expect(readCodeCredentials(tempDir())).toEqual({ kind: 'absent' }));
});

describe('readCodeEmail', () => {
  it('reads oauthAccount.emailAddress', () => {
    const d = tempDir(); put(d, '.claude.json', JSON.stringify({ oauthAccount: { emailAddress: 'me@example.com' } }));
    expect(readCodeEmail(d)).toBe('me@example.com');
  });
  it('malformed → null', () => {
    const d = tempDir(); put(d, '.claude.json', '{');
    expect(readCodeEmail(d)).toBeNull();
  });
});

describe('computeStatus', () => {
  const now = Date.UTC(2026, 11, 5);
  const soonMs = 24 * H;
  it('never signed in', () => expect(computeStatus({ signedIn: false, expiresAt: null, now, soonMs }).badge).toBe('never'));
  it('signed in, expiry unknown → active with no countdown (never estimated)', () =>
    expect(computeStatus({ signedIn: true, expiresAt: null, now, soonMs })).toEqual({ badge: 'active', expiresAt: null, remainingMs: null }));
  it('active', () => expect(computeStatus({ signedIn: true, expiresAt: now + 48 * H, now, soonMs }).badge).toBe('active'));
  it('expiring soon at threshold', () => expect(computeStatus({ signedIn: true, expiresAt: now + 24 * H, now, soonMs }).badge).toBe('soon'));
  it('already expired', () => expect(computeStatus({ signedIn: true, expiresAt: now - 1, now, soonMs })).toEqual({ badge: 'expired', expiresAt: now - 1, remainingMs: 0 }));
  it('clock skew: local clock ahead of the expiry → expired, not negative', () =>
    expect(computeStatus({ signedIn: true, expiresAt: now, now: now + 10 * 60_000, soonMs }).remainingMs).toBe(0));
  it('unreadable', () => expect(computeStatus({ signedIn: 'unreadable', expiresAt: now + H, now, soonMs }).badge).toBe('unreadable'));
});

describe('formatRemaining', () => {
  it.each([[6 * H + 12 * 60_000, '6h 12m'], [19 * 24 * H + 4 * H, '19d 4h'], [3 * 24 * H, '3d'], [5 * 60_000, '5m'], [30_000, 'under 1m'], [0, 'expired']])('%i → %s', (ms, s) =>
    expect(formatRemaining(ms)).toBe(s));
});
