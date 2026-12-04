import { readFileSync } from 'node:fs';
import path from 'node:path';

export interface Usage { fiveHourPct: number; sevenDayPct: number; at: number }

const pct = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000;

/** Claude writes plan-usage-history.json itself; the latest sample is the readout. Null hides the element. */
export function readPlanUsage(dataDir: string): Usage | null {
  try {
    const json = JSON.parse(readFileSync(path.join(dataDir, 'plan-usage-history.json'), 'utf8')) as { version?: unknown; samples?: unknown };
    if (json.version !== 2 || !Array.isArray(json.samples)) return null;
    const last = json.samples.at(-1) as { t?: unknown; u?: { fh?: unknown; sd?: unknown } } | undefined;
    if (!last || typeof last.t !== 'number' || !pct(last.u?.fh) || !pct(last.u?.sd)) return null;
    return { fiveHourPct: last.u.fh, sevenDayPct: last.u.sd, at: last.t };
  } catch {
    return null;
  }
}
