import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { nextPaletteId, PALETTES } from '../../src/core/palettes';
import { createCode, createDesktop, findProfile, removeProfile, updateProfile } from '../../src/core/profiles';
import { atomicWrite, emptyStore, loadStore, saveStore } from '../../src/core/store';
import { put, tempDir } from './helpers';

const ROOT = 'C:\\Users\\HP\\ClaudeProfiles';

describe('store', () => {
  it('missing file → empty store with defaults', () => {
    const r = loadStore(path.join(tempDir(), 'store.json'));
    expect(r.problem).toBeNull();
    expect(r.store.settings).toMatchObject({ theme: 'system', expiringSoonHours: 24, pollIntervalMs: 2000, usageEnabled: false });
  });
  it('round-trips through an atomic save, leaving no temp file', () => {
    const dir = tempDir(); const file = path.join(dir, 'store.json');
    const created = createDesktop(emptyStore(), 'Work', ROOT, 1, 'aaaaaa');
    if (!created.ok) throw new Error(created.error);
    saveStore(file, created.store);
    expect(loadStore(file).store.desktopProfiles[0]!.name).toBe('Work');
    expect(readdirSync(dir)).toEqual(['store.json']);
  });
  it('corrupt store is quarantined, not overwritten', () => {
    const dir = tempDir(); const file = put(dir, 'store.json', '{"schemaVersion":1,"desktopProf');
    const r = loadStore(file, 42);
    expect(r.problem).toBe('corrupt');
    expect(existsSync(file)).toBe(false);
    expect(readFileSync(path.join(dir, 'store.json.corrupt-42'), 'utf8')).toContain('desktopProf');
  });
  it('schema-invalid store (relative path) is treated as corrupt', () => {
    const file = put(tempDir(), 'store.json', JSON.stringify({ schemaVersion: 1, desktopProfiles: [{ id: 'aaaaaa', name: 'x', paletteId: 'asta', dataDir: 'relative', createdAt: 1 }] }));
    expect(loadStore(file).problem).toBe('corrupt');
  });
  it('rejects writing a store that holds anything unexpected', () => {
    const bad = { ...emptyStore(), settings: { ...emptyStore().settings, pollIntervalMs: 5 } };
    expect(() => saveStore(path.join(tempDir(), 's.json'), bad)).toThrow();
  });
  it('atomicWrite replaces content', () => {
    const file = put(tempDir(), 'f.txt', 'old');
    atomicWrite(file, 'new');
    expect(readFileSync(file, 'utf8')).toBe('new');
  });
});

describe('profiles', () => {
  it('auto-assigns palettes in spec order, then cycles', () => {
    expect(nextPaletteId([])).toBe('asta');
    expect(nextPaletteId(['asta'])).toBe('yuno');
    expect(nextPaletteId(PALETTES.map((p) => p.id))).toBe('asta');
    let s = emptyStore();
    for (const n of ['a', 'b', 'c']) { const r = createDesktop(s, n, ROOT, 1); if (r.ok) s = r.store; }
    const r = createCode(s, 'cli', ROOT, 1);
    expect(r.ok && r.profile.paletteId).toBe('megicula');
  });
  it('places data dirs under the profiles root', () => {
    const r = createDesktop(emptyStore(), 'Work', ROOT, 1, 'abc123');
    expect(r.ok && r.profile.dataDir).toBe('C:\\Users\\HP\\ClaudeProfiles\\desktop\\abc123');
  });
  it.each(['', '   ', 'a'.repeat(41), 'bad/name', 'Default', 'DEFAULT'])('rejects name %j', (n) => expect(createDesktop(emptyStore(), n, ROOT, 1).ok).toBe(false));
  it('rejects duplicate names per kind, case-insensitively', () => {
    const a = createDesktop(emptyStore(), 'Work', ROOT, 1);
    if (!a.ok) throw new Error();
    expect(createDesktop(a.store, 'work', ROOT, 1).ok).toBe(false);
    expect(createCode(a.store, 'work', ROOT, 1).ok).toBe(true);
  });
  it('rename, label and manual palette override', () => {
    const a = createCode(emptyStore(), 'Work', ROOT, 1, 'abcdef');
    if (!a.ok) throw new Error();
    const u = updateProfile(a.store, 'abcdef', { name: 'Personal', label: 'me@x.com', paletteId: 'zenon' });
    if (!u.ok) throw new Error(u.error);
    expect(findProfile(u.store, 'abcdef')?.profile).toMatchObject({ name: 'Personal', label: 'me@x.com', labelSource: 'manual', paletteId: 'zenon', paletteOverridden: true });
  });
  it('update of unknown id fails; remove deletes only the target', () => {
    expect(updateProfile(emptyStore(), 'zzzzzz', { name: 'x' }).ok).toBe(false);
    const a = createDesktop(emptyStore(), 'A', ROOT, 1, 'aaaaaa');
    if (!a.ok) throw new Error();
    const b = createDesktop(a.store, 'B', ROOT, 1, 'bbbbbb');
    if (!b.ok) throw new Error();
    expect(removeProfile(b.store, 'aaaaaa').desktopProfiles.map((p) => p.id)).toEqual(['bbbbbb']);
  });
});
