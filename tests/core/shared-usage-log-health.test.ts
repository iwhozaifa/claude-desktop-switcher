import { lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, utimesSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { healthCheck } from '../../src/core/health';
import { createLogger, redact } from '../../src/core/log';
import { pathKey } from '../../src/core/paths';
import { ensureVmLink, mcpSyncBack, mcpSyncIn, seedMcpFromDefault, vmLinkHealth } from '../../src/core/shared';
import { readPlanUsage } from '../../src/core/usage';
import { put, tempDir } from './helpers';

describe('vm_bundles junction', () => {
  it('creates, reports ok, and repairs a folder Claude put back without deleting it', () => {
    const root = tempDir(); const pool = path.join(root, '_shared'); const prof = path.join(root, 'p1');
    expect(vmLinkHealth(prof, pool)).toBe('missing');
    ensureVmLink(prof, pool);
    expect(vmLinkHealth(prof, pool)).toBe('ok');
    expect(lstatSync(path.join(prof, 'vm_bundles')).isSymbolicLink()).toBe(true);

    // Simulate an update replacing the junction with a real, non-empty folder.
    rmdirSync(path.join(prof, 'vm_bundles'));
    put(prof, 'vm_bundles/claudevm.bundle/x', 'data');
    expect(vmLinkHealth(prof, pool)).toBe('replaced');
    expect(ensureVmLink(prof, pool, 7)).toBe('replaced');
    expect(vmLinkHealth(prof, pool)).toBe('ok');
    expect(readFileSync(path.join(prof, 'vm_bundles.replaced-7', 'claudevm.bundle', 'x'), 'utf8')).toBe('data');
  });
  it('empty replaced folder is simply relinked', () => {
    const root = tempDir(); const pool = path.join(root, '_shared'); const prof = path.join(root, 'p1');
    mkdirSync(path.join(prof, 'vm_bundles'), { recursive: true });
    ensureVmLink(prof, pool);
    expect(readdirSync(prof)).toEqual(['vm_bundles']);
  });
});

describe('MCP config sync', () => {
  const MCP = 'claude_desktop_config.json';
  it('sync-in copies pool → profile, and is a no-op when equal', () => {
    const pool = tempDir(); const prof = tempDir();
    put(pool, MCP, '{"mcpServers":{}}');
    expect(mcpSyncIn(pool, prof)).toBe(true);
    expect(mcpSyncIn(pool, prof)).toBe(false);
    expect(mcpSyncIn(tempDir(), prof)).toBe(false);
  });
  it('sync-back pushes a profile change', () => {
    const pool = tempDir(); const prof = tempDir();
    put(pool, MCP, 'A'); const lastSync = Date.now() + 10_000;
    utimesSync(path.join(pool, MCP), new Date(1000), new Date(1000));
    put(prof, MCP, 'B');
    expect(mcpSyncBack(prof, pool, lastSync, 'p1')).toBe('pushed');
    expect(readFileSync(path.join(pool, MCP), 'utf8')).toBe('B');
  });
  it('sync-back keeps the pool and saves a conflict copy when both changed', () => {
    const pool = tempDir(); const prof = tempDir();
    put(pool, MCP, 'pool-new'); put(prof, MCP, 'profile-new');
    expect(mcpSyncBack(prof, pool, 1, 'p1', 99)).toBe('conflict');
    expect(readFileSync(path.join(pool, MCP), 'utf8')).toBe('pool-new');
    expect(readFileSync(path.join(pool, 'claude_desktop_config.conflict-p1-99.json'), 'utf8')).toBe('profile-new');
  });
  it('seeding reads the Default and writes only the pool', () => {
    const def = tempDir(); const pool = tempDir();
    put(def, MCP, 'D');
    const before = readdirSync(def);
    expect(seedMcpFromDefault(def, pool)).toBe(true);
    expect(readdirSync(def)).toEqual(before);
    expect(readFileSync(path.join(pool, MCP), 'utf8')).toBe('D');
    expect(seedMcpFromDefault(tempDir(), pool)).toBe(false);
  });
});

describe('usage', () => {
  it('reads the latest sample', () => {
    const d = tempDir(); put(d, 'plan-usage-history.json', JSON.stringify({ version: 2, samples: [{ t: 1, org: 'o', u: { fh: 1, sd: 2 } }, { t: 5, org: 'o', u: { fh: 3, sd: 64 } }] }));
    expect(readPlanUsage(d)).toEqual({ fiveHourPct: 3, sevenDayPct: 64, at: 5 });
  });
  it.each([['missing', null], ['corrupt', '{'], ['wrong version', JSON.stringify({ version: 3, samples: [] })], ['empty', JSON.stringify({ version: 2, samples: [] })], ['bad numbers', JSON.stringify({ version: 2, samples: [{ t: 1, u: { fh: 'x', sd: 1 } }] })]])('%s → null', (_n, content) => {
    const d = tempDir(); if (content) put(d, 'plan-usage-history.json', content);
    expect(readPlanUsage(d)).toBeNull();
  });
});

describe('redaction (F27)', () => {
  it('drops secret keys and masks secret-looking strings anywhere', () => {
    const out = JSON.stringify(redact({
      accessToken: 'sk-ant-oat01-AAAA', nested: { cookies: ['a'], note: 'got sk-ant-ort01-BBBB_cc and eyJhbGciOi.eyJzdWIi.sig' },
      blob: 'djEwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', dir: 'C:\\Users\\HP\\ClaudeProfiles\\desktop\\abc',
    }));
    expect(out).not.toMatch(/sk-ant-o[ar]t01-[AB]/);
    expect(out).not.toContain('eyJhbGciOi');
    expect(out).not.toContain('djEwAAAA');
    expect(out).toContain('ClaudeProfiles');
  });
  it('logger writes redacted JSONL', () => {
    const file = path.join(tempDir(), 'logs', 'app.jsonl');
    const log = createLogger(file, () => 0);
    log('info', 'read', { token: 'secret', path: 'C:\\x' });
    const line = JSON.parse(readFileSync(file, 'utf8').trim()) as Record<string, unknown>;
    expect(line).toMatchObject({ level: 'info', msg: 'read', token: '[redacted]', path: 'C:\\x' });
  });
});

describe('health', () => {
  const install = { kind: 'msix' as const, launcher: 'C:\\L\\claude-desktop.exe', defaultDataDir: 'C:\\D', iconPath: null };
  it('Claude not installed → error, CLI missing → warn', () => {
    const items = healthCheck({ install: null, cliPath: null, running: new Map(), managedDirs: [], vmLinks: [] });
    expect(items.find((i) => i.id === 'install')?.level).toBe('error');
    expect(items.find((i) => i.id === 'cli')?.level).toBe('warn');
  });
  it('layout change → warn banner naming what is missing', () => {
    const items = healthCheck({ install, cliPath: 'C:\\c.exe', running: new Map(), managedDirs: [], vmLinks: [], exists: (p) => !p.endsWith('Network') });
    expect(items.find((i) => i.id === 'layout')).toMatchObject({ level: 'warn' });
    expect(items.find((i) => i.id === 'layout')?.message).toContain('Network');
  });
  it('running managed profile is evidence --user-data-dir works; broken links warn', () => {
    const items = healthCheck({ install, cliPath: null, running: new Map([[pathKey('C:\\P\\a'), 1]]), managedDirs: ['C:\\P\\a'], vmLinks: [{ name: 'Work', health: 'replaced' }], exists: () => true });
    expect(items.find((i) => i.id === 'userDataDir')?.level).toBe('ok');
    expect(items.find((i) => i.id === 'links')?.message).toContain('Work');
  });
});
