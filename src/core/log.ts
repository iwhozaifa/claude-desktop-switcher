import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';

const SECRET_KEY = /token|cookie|secret|credential|password|auth|key|session/i;
const SECRET_TEXT: Array<[RegExp, string]> = [
  [/sk-ant-[A-Za-z0-9_-]+/g, 'sk-ant-[redacted]'],
  [/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[jwt-redacted]'],
  [/\bv1[01][A-Za-z0-9+/=]{16,}/g, '[v10-redacted]'],
  [/[A-Za-z0-9+/_-]{40,}={0,2}/g, '[blob-redacted]'],
];

/** Applied to every log record. Secret-looking keys are dropped; secret-looking strings are masked. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[depth]';
  if (typeof value === 'string') return SECRET_TEXT.reduce((s, [re, sub]) => s.replace(re, sub), value);
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value instanceof Error) return { name: value.name, message: redact(value.message, depth + 1) };
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_KEY.test(k) ? '[redacted]' : redact(v, depth + 1)]));
  }
  return value;
}

export type Level = 'debug' | 'info' | 'warn' | 'error';
export type Logger = (level: Level, msg: string, fields?: Record<string, unknown>) => void;

const MAX_BYTES = 1_000_000;

export function createLogger(file: string, now: () => number = Date.now): Logger {
  mkdirSync(path.dirname(file), { recursive: true });
  return (level, msg, fields = {}) => {
    try {
      if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_BYTES) renameSync(file, `${file}.1`);
      const line = JSON.stringify({ t: new Date(now()).toISOString(), level, msg: redact(msg), ...(redact(fields) as object) });
      appendFileSync(file, line + '\n');
    } catch {
      // Logging must never take the app down.
    }
  };
}
