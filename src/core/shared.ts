import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, rmdirSync, statSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { pathKey } from './paths';
import { atomicWrite } from './store';

export const MCP_FILE = 'claude_desktop_config.json';
export const VM_DIR = 'vm_bundles';

export type LinkHealth = 'ok' | 'missing' | 'replaced' | 'wrong-target';

/** Directory junctions need no elevation or Developer Mode, unlike symlinks. */
export function vmLinkHealth(profileDir: string, poolDir: string): LinkHealth {
  const link = path.join(profileDir, VM_DIR);
  let st;
  try { st = lstatSync(link); } catch { return 'missing'; }
  if (!st.isSymbolicLink()) return 'replaced';
  return pathKey(readlinkSync(link)) === pathKey(path.join(poolDir, VM_DIR)) ? 'ok' : 'wrong-target';
}

/** Creates or repairs the vm_bundles junction. A real folder Claude put there is moved aside, never deleted. */
export function ensureVmLink(profileDir: string, poolDir: string, now: number = Date.now()): LinkHealth {
  const health = vmLinkHealth(profileDir, poolDir);
  if (health === 'ok') return 'ok';
  const link = path.join(profileDir, VM_DIR);
  mkdirSync(path.join(poolDir, VM_DIR), { recursive: true });
  mkdirSync(profileDir, { recursive: true });
  if (health === 'replaced') {
    if (readdirSync(link).length === 0) rmdirSync(link);
    else renameSync(link, `${link}.replaced-${now}`);
  } else if (health === 'wrong-target') {
    rmdirSync(link); // removes the junction only, not its target
  }
  symlinkSync(path.join(poolDir, VM_DIR), link, 'junction');
  return health;
}

const sameBytes = (a: string, b: string): boolean => readFileSync(a).equals(readFileSync(b));

/** Before a launch: pool → profile. */
export function mcpSyncIn(poolDir: string, profileDir: string): boolean {
  const src = path.join(poolDir, MCP_FILE);
  const dst = path.join(profileDir, MCP_FILE);
  if (!existsSync(src) || (existsSync(dst) && sameBytes(src, dst))) return false;
  atomicWrite(dst, readFileSync(src));
  return true;
}

export type SyncBack = 'unchanged' | 'pushed' | 'conflict';

/**
 * After a profile exits: profile → pool, if the profile changed it since the last sync.
 * If the pool also changed in the meantime (another profile won), the pool is kept and this
 * profile's copy is saved beside it for the user to merge.
 */
export function mcpSyncBack(profileDir: string, poolDir: string, lastSyncedAt: number | null, profileId: string, now: number = Date.now()): SyncBack {
  const src = path.join(profileDir, MCP_FILE);
  const dst = path.join(poolDir, MCP_FILE);
  if (!existsSync(src)) return 'unchanged';
  if (existsSync(dst) && sameBytes(src, dst)) return 'unchanged';
  const poolChanged = existsSync(dst) && lastSyncedAt !== null && statSync(dst).mtimeMs > lastSyncedAt;
  if (poolChanged) {
    copyFileSync(src, path.join(poolDir, `claude_desktop_config.conflict-${profileId}-${now}.json`));
    return 'conflict';
  }
  atomicWrite(dst, readFileSync(src));
  return 'pushed';
}

/** Read-only copy out of the Default's folder into the pool. Never writes to the Default. */
export function seedMcpFromDefault(defaultDataDir: string, poolDir: string): boolean {
  const src = path.join(defaultDataDir, MCP_FILE);
  if (!existsSync(src)) return false;
  atomicWrite(path.join(poolDir, MCP_FILE), readFileSync(src));
  return true;
}
