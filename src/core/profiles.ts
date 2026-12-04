import { randomBytes } from 'node:crypto';
import { nextPaletteId } from './palettes';
import { codeDir, desktopDir } from './paths';
import type { CodeProfile, DesktopProfile, Store } from './store';

export type Kind = 'desktop' | 'code';
export type ProfileResult<T> = { ok: true; store: Store; profile: T } | { ok: false; error: string };

export const newId = (): string => randomBytes(8).toString('hex');

function usedPalettes(store: Store): string[] {
  return [...store.desktopProfiles, ...store.codeProfiles].map((p) => p.paletteId);
}

function nameError(store: Store, kind: Kind, name: string, exceptId?: string): string | null {
  const n = name.trim();
  if (n.length < 1 || n.length > 40) return 'Name must be 1–40 characters.';
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(n)) return 'Name cannot contain < > : " / \\ | ? *';
  if (n.toLowerCase() === 'default') return '"Default" is reserved for your existing account.';
  const list = kind === 'desktop' ? store.desktopProfiles : store.codeProfiles;
  if (list.some((p) => p.id !== exceptId && p.name.toLowerCase() === n.toLowerCase())) return 'A profile with that name already exists.';
  return null;
}

export function createDesktop(store: Store, name: string, root: string, now: number, id = newId()): ProfileResult<DesktopProfile> {
  const error = nameError(store, 'desktop', name);
  if (error) return { ok: false, error };
  const profile: DesktopProfile = {
    id, name: name.trim(), label: '', paletteId: nextPaletteId(usedPalettes(store)), paletteOverridden: false,
    dataDir: desktopDir(root, id), createdAt: now, lastSignedInSeenAt: null, lastExpiry: null,
  };
  return { ok: true, profile, store: { ...store, desktopProfiles: [...store.desktopProfiles, profile] } };
}

export function createCode(store: Store, name: string, root: string, now: number, id = newId()): ProfileResult<CodeProfile> {
  const error = nameError(store, 'code', name);
  if (error) return { ok: false, error };
  const profile: CodeProfile = {
    id, name: name.trim(), label: '', labelSource: 'auto', paletteId: nextPaletteId(usedPalettes(store)),
    paletteOverridden: false, configDir: codeDir(root, id), createdAt: now,
  };
  return { ok: true, profile, store: { ...store, codeProfiles: [...store.codeProfiles, profile] } };
}

export type Patch = { name?: string; label?: string; paletteId?: string };

export function updateProfile(store: Store, id: string, patch: Patch): { ok: true; store: Store } | { ok: false; error: string } {
  const kind: Kind | null = store.desktopProfiles.some((p) => p.id === id) ? 'desktop' : store.codeProfiles.some((p) => p.id === id) ? 'code' : null;
  if (!kind) return { ok: false, error: 'Profile not found.' };
  if (patch.name !== undefined) {
    const error = nameError(store, kind, patch.name, id);
    if (error) return { ok: false, error };
  }
  const apply = <T extends DesktopProfile | CodeProfile>(p: T): T => p.id !== id ? p : {
    ...p,
    ...(patch.name !== undefined && { name: patch.name.trim() }),
    ...(patch.label !== undefined && { label: patch.label.trim(), ...(kind === 'code' && { labelSource: 'manual' }) }),
    ...(patch.paletteId !== undefined && { paletteId: patch.paletteId, paletteOverridden: true }),
  };
  return { ok: true, store: { ...store, desktopProfiles: store.desktopProfiles.map(apply), codeProfiles: store.codeProfiles.map(apply) } };
}

export function removeProfile(store: Store, id: string): Store {
  return { ...store, desktopProfiles: store.desktopProfiles.filter((p) => p.id !== id), codeProfiles: store.codeProfiles.filter((p) => p.id !== id) };
}

export function findProfile(store: Store, id: string): { kind: 'desktop'; profile: DesktopProfile } | { kind: 'code'; profile: CodeProfile } | null {
  const d = store.desktopProfiles.find((p) => p.id === id);
  if (d) return { kind: 'desktop', profile: d };
  const c = store.codeProfiles.find((p) => p.id === id);
  return c ? { kind: 'code', profile: c } : null;
}
