import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Install } from './paths';
import { pathKey } from './paths';
import type { LinkHealth } from './shared';

export interface HealthItem { id: string; level: 'ok' | 'warn' | 'error'; message: string }

const EXPECTED_DEFAULT_FILES = ['config.json', 'Local State', 'Network'];

export interface HealthInput {
  install: Install | null;
  cliPath: string | null;
  /** data-dir keys of running instances, from the process monitor */
  running: ReadonlyMap<string, number>;
  managedDirs: readonly string[];
  vmLinks: ReadonlyArray<{ name: string; health: LinkHealth }>;
  exists?: (p: string) => boolean;
}

/** Each check degrades to a warning banner; nothing here blocks the UI. */
export function healthCheck(input: HealthInput): HealthItem[] {
  const exists = input.exists ?? existsSync;
  const items: HealthItem[] = [];
  const { install } = input;
  if (!install) {
    items.push({ id: 'install', level: 'error', message: 'Claude Desktop was not found. Install it, or check that the claude-desktop app execution alias is enabled in Windows Settings › Apps › Advanced app settings.' });
  } else {
    items.push({ id: 'install', level: 'ok', message: `Claude Desktop found (${install.kind}).` });
    const missing = EXPECTED_DEFAULT_FILES.filter((f) => !exists(path.join(install.defaultDataDir, f)));
    items.push(missing.length === 0
      ? { id: 'layout', level: 'ok', message: 'Default data folder layout looks as expected.' }
      : { id: 'layout', level: 'warn', message: `Claude's data folder layout has changed (missing: ${missing.join(', ')}). A Claude update may have broken compatibility; sign-in status may be wrong.` });
  }
  const managedRunning = input.managedDirs.filter((d) => input.running.has(pathKey(d)));
  if (managedRunning.length > 0) {
    items.push({ id: 'userDataDir', level: 'ok', message: `--user-data-dir honoured by ${managedRunning.length} running profile(s).` });
  }
  items.push(input.cliPath
    ? { id: 'cli', level: 'ok', message: 'Claude Code CLI found.' }
    : { id: 'cli', level: 'warn', message: 'Claude Code CLI not found on PATH. Install it or set its path in Settings to use Code profiles.' });
  const broken = input.vmLinks.filter((l) => l.health !== 'ok' && l.health !== 'missing');
  if (broken.length > 0) {
    items.push({ id: 'links', level: 'warn', message: `Shared Cowork VM link broken for: ${broken.map((b) => b.name).join(', ')}. Use Repair.` });
  }
  return items;
}
