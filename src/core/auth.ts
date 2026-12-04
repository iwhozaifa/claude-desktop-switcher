import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Every reader here parses a file that contains secrets and returns only booleans, numbers or an email.
// Raw contents never leave the function.

export type DesktopAuth = 'never' | 'signedIn' | 'unreadable';

/** Signed in ⇔ Claude's config.json holds an encrypted OAuth cache. Only key presence is checked. */
export function readDesktopAuth(dataDir: string): DesktopAuth {
  const file = path.join(dataDir, 'config.json');
  if (!existsSync(file)) return 'never';
  try {
    const json: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof json !== 'object' || json === null || Array.isArray(json)) return 'unreadable';
    return Object.keys(json).some((k) => k.startsWith('oauth:tokenCache')) ? 'signedIn' : 'never';
  } catch {
    return 'unreadable';
  }
}

export type CookieExpiry =
  | { kind: 'ok'; expiresAt: number }
  | { kind: 'absent' }
  | { kind: 'locked' }
  | { kind: 'unreadable' };

// shortcut: the session cookie name is assumed from claude.ai's web session; S3 could not confirm it while the Default was running. Health check flags it if no profile ever yields it.
export const SESSION_COOKIE = 'sessionKey';
const WEBKIT_EPOCH_OFFSET_MS = 11_644_473_600_000;

/** Chromium stores expiry as microseconds since 1601-01-01 UTC (beyond JS safe integers). 0 means a session cookie. */
export function webkitToUnixMs(value: bigint | number): number | null {
  const v = BigInt(value);
  if (v <= 0n) return null;
  return Number(v / 1000n) - WEBKIT_EPOCH_OFFSET_MS;
}

type SqliteRow = Record<string, unknown>;
export type OpenDb = (file: string) => { prepare(sql: string): { get(...args: unknown[]): SqliteRow | undefined }; close(): void };

/** Reads only expires_utc of the session cookie; never value or encrypted_value. Claude locks the file while running. */
export function readCookieExpiry(dataDir: string, openDb: OpenDb): CookieExpiry {
  const file = path.join(dataDir, 'Network', 'Cookies');
  if (!existsSync(file)) return { kind: 'absent' };
  let db: ReturnType<OpenDb> | null = null;
  try {
    db = openDb(file);
    const row = db.prepare(
      // Divided in SQL so only safe-integer milliseconds reach JS.
      "SELECT expires_utc / 1000 AS ms1601 FROM cookies WHERE name = ? AND host_key IN ('.claude.ai', 'claude.ai') ORDER BY expires_utc DESC LIMIT 1",
    ).get(SESSION_COOKIE);
    if (!row) return { kind: 'absent' };
    const raw = row['ms1601'];
    if (typeof raw !== 'number' && typeof raw !== 'bigint') return { kind: 'unreadable' };
    const expiresAt = webkitToUnixMs(BigInt(raw) * 1000n);
    return expiresAt === null ? { kind: 'absent' } : { kind: 'ok', expiresAt };
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    return /busy|locked|unable to open/i.test(msg) ? { kind: 'locked' } : { kind: 'unreadable' };
  } finally {
    db?.close();
  }
}

export type CodeCredentials =
  | { kind: 'ok'; accessExpiresAt: number; refreshExpiresAt: number | null }
  | { kind: 'absent' }
  | { kind: 'unreadable' };

/** Epoch ms expected; a 10-digit value is treated as seconds so a format change can't fake a 1970 expiry. */
function toMs(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null;
  return v < 1e11 ? v * 1000 : v;
}

export function readCodeCredentials(configDir: string): CodeCredentials {
  const file = path.join(configDir, '.credentials.json');
  if (!existsSync(file)) return { kind: 'absent' };
  try {
    const json = JSON.parse(readFileSync(file, 'utf8')) as { claudeAiOauth?: { expiresAt?: unknown; refreshTokenExpiresAt?: unknown } };
    const access = toMs(json.claudeAiOauth?.expiresAt);
    if (access === null) return { kind: 'unreadable' };
    return { kind: 'ok', accessExpiresAt: access, refreshExpiresAt: toMs(json.claudeAiOauth?.refreshTokenExpiresAt) };
  } catch {
    return { kind: 'unreadable' };
  }
}

/** With CLAUDE_CONFIG_DIR set, Claude Code keeps .claude.json inside the config dir. */
export function readCodeEmail(configDir: string): string | null {
  try {
    const json = JSON.parse(readFileSync(path.join(configDir, '.claude.json'), 'utf8')) as { oauthAccount?: { emailAddress?: unknown } };
    const email = json.oauthAccount?.emailAddress;
    return typeof email === 'string' && email.includes('@') && email.length <= 120 ? email : null;
  } catch {
    return null;
  }
}

export type Badge = 'never' | 'active' | 'soon' | 'expired' | 'unreadable';
export interface Status { badge: Badge; expiresAt: number | null; remainingMs: number | null }

/** Never estimates: an unknown expiry stays null and the UI says "Expiry unknown". */
export function computeStatus(input: { signedIn: boolean | 'unreadable'; expiresAt: number | null; now: number; soonMs: number }): Status {
  const { signedIn, expiresAt, now, soonMs } = input;
  if (signedIn === 'unreadable') return { badge: 'unreadable', expiresAt: null, remainingMs: null };
  if (expiresAt === null) return { badge: signedIn ? 'active' : 'never', expiresAt: null, remainingMs: null };
  const remainingMs = expiresAt - now;
  if (remainingMs <= 0) return { badge: 'expired', expiresAt, remainingMs: 0 };
  if (!signedIn) return { badge: 'never', expiresAt: null, remainingMs: null };
  return { badge: remainingMs <= soonMs ? 'soon' : 'active', expiresAt, remainingMs };
}

export function formatRemaining(ms: number): string {
  if (ms <= 0) return 'expired';
  const m = Math.floor(ms / 60_000);
  if (m < 1) return 'under 1m';
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  return h > 0 ? `${h}h ${mm}m` : `${mm}m`;
}
