import { lstatSync } from 'node:fs';
import path from 'node:path';

/** App execution aliases are reparse points that stat() cannot follow, so existence is checked with lstat. */
export const exists = (p: string): boolean => lstatSync(p, { throwIfNoEntry: false }) !== undefined;

export type InstallKind = 'msix' | 'msstore' | 'classic';

export interface Install {
  kind: InstallKind;
  /** What we spawn. For MSIX/Store this is the app execution alias, never the WindowsApps exe. */
  launcher: string;
  /** The Default account's data directory. Read-only to us. */
  defaultDataDir: string;
  /** An .exe with Claude's icon, for shortcuts. */
  iconPath: string | null;
}

export interface Env { LOCALAPPDATA?: string; APPDATA?: string; USERPROFILE?: string; PATH?: string; PATHEXT?: string }

const MSIX_FAMILY = 'Claude_pzs8sxrjxfjjc';
const STORE_FAMILY = 'AnthropicPBC.Claude_fnn82j28hfe8t';

/** Detects the installed Claude Desktop. MSIX first (primary), then Store, then classic Squirrel. */
export function detectInstall(env: Env, has: (p: string) => boolean = exists, packageExe: (family: string) => string | null = () => null): Install | null {
  const local = env.LOCALAPPDATA;
  if (!local) return null;
  const aliases = path.join(local, 'Microsoft', 'WindowsApps');
  const packaged: Array<[InstallKind, string, string]> = [
    ['msix', 'claude-desktop.exe', MSIX_FAMILY],
    // shortcut: Store alias and data-folder name are inferred from Claude's bundle, not seen on a real Store install; verify when one is available.
    ['msstore', 'claude-desktop-msstore.exe', STORE_FAMILY],
  ];
  for (const [kind, alias, family] of packaged) {
    const launcher = path.join(aliases, alias);
    if (!has(launcher)) continue;
    const modern = path.join(local, 'Claude-Data', family.toLowerCase());
    const legacy = path.join(local, 'Packages', family, 'LocalCache', 'Roaming', 'Claude');
    const defaultDataDir = has(modern) || !has(legacy) ? modern : legacy;
    return { kind, launcher, defaultDataDir, iconPath: packageExe(family) };
  }
  // shortcut: classic Squirrel layout is untested on this machine (MSIX only); paths follow Squirrel convention.
  const classic = path.join(local, 'AnthropicClaude', 'claude.exe');
  if (has(classic) && env.APPDATA) {
    return { kind: 'classic', launcher: classic, defaultDataDir: path.join(env.APPDATA, 'Claude'), iconPath: classic };
  }
  return null;
}

export function profilesRoot(env: Env): string {
  return path.join(env.USERPROFILE ?? '', 'ClaudeProfiles');
}

export const desktopDir = (root: string, id: string): string => path.join(root, 'desktop', id);
export const codeDir = (root: string, id: string): string => path.join(root, 'code', id);
export const sharedDir = (root: string): string => path.join(root, '_shared');

/** Case-insensitive, separator-normalised key for comparing Windows paths. */
export function pathKey(p: string): string {
  return path.resolve(p).replace(/[\\/]+$/, '').toLowerCase();
}

/** True only if `child` is strictly inside `root` (never root itself). Guards every delete. */
export function isInside(root: string, child: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(child));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** Finds `claude` on PATH the way a shell would. */
export function findOnPath(name: string, env: Env, has: (p: string) => boolean = exists): string | null {
  const exts = (env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';').filter(Boolean);
  for (const dir of (env.PATH ?? '').split(';').filter(Boolean)) {
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext.toLowerCase());
      if (has(candidate)) return candidate;
    }
  }
  return null;
}
