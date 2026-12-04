// The one contract between main, preload and renderer. Types only: no runtime code.
import type { Badge } from './core/auth';
import type { HealthItem } from './core/health';
import type { InstallKind } from './core/paths';
import type { LinkHealth } from './core/shared';
import type { Settings } from './core/store';
import type { Usage } from './core/usage';

export type { Badge, HealthItem, LinkHealth, Settings, Usage };

export type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface CardVM {
  id: string; // 'default' for the read-only Default card
  kind: 'default' | 'desktop' | 'code';
  name: string;
  label: string;
  paletteId: string | null; // null: Default (neutral)
  running: boolean | null; // null: not tracked (Code profiles)
  badge: Badge;
  expiresAt: number | null;
  /** When the cached Desktop cookie expiry was read (profile stopped at that time). */
  expiryAsOf: number | null;
  /** Code only: the 8-hour access token, refreshed by the CLI on its own. */
  accessExpiresAt: number | null;
  usage: Usage | null;
  vmLink: LinkHealth | null;
}

export interface ProfilesVM { default: CardVM | null; desktop: CardVM[]; code: CardVM[] }

export interface AppInfo { material: boolean; installKind: InstallKind | null; profilesRoot: string; cliFound: boolean; storeProblem: string | null }

export interface Api {
  info(): Promise<AppInfo>;
  list(): Promise<ProfilesVM>;
  create(kind: 'desktop' | 'code', name: string): Promise<Result<{ id: string }>>;
  update(id: string, patch: { name?: string; label?: string; paletteId?: string }): Promise<Result>;
  remove(id: string, typedName: string): Promise<Result>;
  launch(id: string): Promise<Result>;
  copyCommand(id: string, shell: 'powershell' | 'cmd'): Promise<Result>;
  createShortcut(id: string): Promise<Result<{ paths: string[] }>>;
  repairLinks(): Promise<Result<{ repaired: number }>>;
  seedMcpFromDefault(): Promise<Result>;
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<Result>;
  health(): Promise<HealthItem[]>;
  /** Fires whenever running state, expiry or the store changes. Returns an unsubscribe function. */
  onChanged(cb: () => void): () => void;
}
