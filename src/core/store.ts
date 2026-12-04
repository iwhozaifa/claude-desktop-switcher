import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { PALETTE_IDS } from './palettes';

const paletteId = z.enum(PALETTE_IDS as [string, ...string[]]);
const absPath = z.string().min(3).refine((p) => path.isAbsolute(p), 'must be an absolute path');

export const SettingsSchema = z.object({
  theme: z.enum(['system', 'dark', 'light']).default('system'),
  expiringSoonHours: z.number().min(1).max(24 * 14).default(24),
  pollIntervalMs: z.number().int().min(1000).max(60_000).default(2000),
  terminal: z.enum(['wt', 'powershell']).default('wt'),
  shortcutLocation: z.enum(['desktop', 'startMenu', 'both']).default('desktop'),
  usageEnabled: z.boolean().default(false),
  claudeCliPath: absPath.nullable().default(null),
});

const Expiry = z.object({ expiresAt: z.number().nullable(), readAt: z.number() });

export const DesktopProfileSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{6,32}$/),
  name: z.string().min(1).max(40),
  label: z.string().max(120).default(''),
  paletteId,
  paletteOverridden: z.boolean().default(false),
  dataDir: absPath,
  createdAt: z.number(),
  lastSignedInSeenAt: z.number().nullable().default(null),
  lastExpiry: Expiry.nullable().default(null),
});

export const CodeProfileSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{6,32}$/),
  name: z.string().min(1).max(40),
  label: z.string().max(120).default(''),
  labelSource: z.enum(['auto', 'manual']).default('auto'),
  paletteId,
  paletteOverridden: z.boolean().default(false),
  configDir: absPath,
  createdAt: z.number(),
});

export const StoreSchema = z.object({
  schemaVersion: z.literal(1),
  settings: SettingsSchema.default(SettingsSchema.parse({})),
  desktopProfiles: z.array(DesktopProfileSchema).default([]),
  codeProfiles: z.array(CodeProfileSchema).default([]),
  shared: z.object({ mcpLastSyncedAt: z.number().nullable().default(null) }).default({ mcpLastSyncedAt: null }),
});

export type Settings = z.infer<typeof SettingsSchema>;
export type DesktopProfile = z.infer<typeof DesktopProfileSchema>;
export type CodeProfile = z.infer<typeof CodeProfileSchema>;
export type Store = z.infer<typeof StoreSchema>;

export const emptyStore = (): Store => StoreSchema.parse({ schemaVersion: 1 });

export type LoadResult = { store: Store; problem: null | 'corrupt'; quarantinedTo?: string };

/** Missing file → empty store. Corrupt file → moved aside (never overwritten) and an empty store returned. */
export function loadStore(file: string, now: number = Date.now()): LoadResult {
  if (!existsSync(file)) return { store: emptyStore(), problem: null };
  try {
    return { store: StoreSchema.parse(JSON.parse(readFileSync(file, 'utf8'))), problem: null };
  } catch {
    const quarantinedTo = `${file}.corrupt-${now}`;
    renameSync(file, quarantinedTo);
    return { store: emptyStore(), problem: 'corrupt', quarantinedTo };
  }
}

export function saveStore(file: string, store: Store): void {
  atomicWrite(file, JSON.stringify(StoreSchema.parse(store), null, 2));
}

/** Write to a temp file in the same folder, flush, then rename over the target. */
export function atomicWrite(file: string, data: string | Buffer): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = openSync(tmp, 'w');
  try {
    writeSync(fd, typeof data === 'string' ? Buffer.from(data, 'utf8') : data);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, file);
}
