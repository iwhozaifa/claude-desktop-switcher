import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { computeStatus, readCodeCredentials, readCodeEmail, readCookieExpiry, readDesktopAuth, type OpenDb } from '../core/auth';
import { healthCheck } from '../core/health';
import { cmdCommand, codeSpawn, desktopSpawn, powershellCommand, quoteArg, shortcutFileName, type Spawn } from '../core/launch';
import type { Logger } from '../core/log';
import { detectInstall, findOnPath, isInside, pathKey, profilesRoot, sharedDir, type Install } from '../core/paths';
import { runningInstances } from '../core/processes';
import { createCode, createDesktop, findProfile, removeProfile, updateProfile, type Patch } from '../core/profiles';
import { ensureVmLink, mcpSyncBack, mcpSyncIn, seedMcpFromDefault, VM_DIR, vmLinkHealth } from '../core/shared';
import { loadStore, saveStore, type DesktopProfile, type Settings, type Store } from '../core/store';
import { readPlanUsage } from '../core/usage';
import type { CardVM, ProfilesVM, Result } from '../ipc-types';
import { focusProcessWindow, listClaudeProcesses } from './win32';

const openDb: OpenDb = (file) => new DatabaseSync(file, { readOnly: true }) as unknown as ReturnType<OpenDb>;
const err = (error: string): { ok: false; error: string } => ({ ok: false, error });

export interface Platform {
  writeShortcut(file: string, opts: { target: string; args: string; icon?: string; description: string }): boolean;
  writeClipboard(text: string): void;
  desktopDir: string;
  startMenuDir: string;
}

export class Controller {
  store: Store;
  readonly storeProblem: string | null;
  readonly install: Install | null;
  readonly root = profilesRoot(process.env);
  readonly pool = sharedDir(this.root);
  private running = new Map<string, number>();
  private defaultExpiry: { expiresAt: number; readAt: number } | null = null;
  private timer: NodeJS.Timeout | null = null;
  private listeners = new Set<() => void>();
  private iconPath: string | null = null;

  constructor(private readonly storeFile: string, private readonly log: Logger, private readonly platform: Platform) {
    const loaded = loadStore(storeFile);
    this.store = loaded.store;
    this.storeProblem = loaded.problem && `Your profile list was unreadable and was set aside as ${loaded.quarantinedTo}. Profile folders were not touched.`;
    if (loaded.problem) log('error', 'store corrupt, quarantined', { file: loaded.quarantinedTo });
    this.install = detectInstall(process.env);
    log('info', 'install detected', { kind: this.install?.kind ?? null });
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  private emit(): void { for (const cb of this.listeners) cb(); }

  private save(store: Store): void {
    saveStore(this.storeFile, store);
    this.store = store;
    this.emit();
  }

  get settings(): Settings { return this.store.settings; }
  get cliPath(): string | null { return this.settings.claudeCliPath ?? findOnPath('claude', process.env); }

  // ---- process monitor (F9) ----

  start(): void {
    this.poll();
    this.timer = setInterval(() => this.poll(), this.settings.pollIntervalMs);
  }
  stop(): void { if (this.timer) clearInterval(this.timer); }

  isRunning(dir: string): boolean { return this.running.has(pathKey(dir)); }

  private poll(): void {
    let next: Map<string, number>;
    try {
      next = runningInstances(listClaudeProcesses(), this.install?.defaultDataDir ?? null);
    } catch (e) {
      this.log('error', 'process poll failed', { error: e });
      return;
    }
    const prev = this.running;
    this.running = next;
    const changed = prev.size !== next.size || [...next.keys()].some((k) => !prev.has(k));
    if (!changed) return;
    const stopped = [...prev.keys()].filter((k) => !next.has(k));
    for (const key of stopped) this.afterStop(key);
    this.emit();
  }

  /** A profile just exited: its cookie DB is unlocked now, and its MCP config may need pushing back. */
  private afterStop(key: string): void {
    if (this.install && key === pathKey(this.install.defaultDataDir)) {
      this.refreshDefaultExpiry();
      return;
    }
    const profile = this.store.desktopProfiles.find((p) => pathKey(p.dataDir) === key);
    if (!profile) return;
    let store = this.withCookieExpiry(this.store, profile);
    const sync = mcpSyncBack(profile.dataDir, this.pool, store.shared.mcpLastSyncedAt, profile.id);
    if (sync !== 'unchanged') {
      this.log('info', 'mcp sync-back', { profile: profile.id, result: sync });
      if (sync === 'pushed') store = { ...store, shared: { mcpLastSyncedAt: Date.now() } };
    }
    this.save(store);
  }

  private withCookieExpiry(store: Store, profile: DesktopProfile): Store {
    const r = readCookieExpiry(profile.dataDir, openDb);
    if (r.kind === 'locked') return store;
    const lastExpiry = { expiresAt: r.kind === 'ok' ? r.expiresAt : null, readAt: Date.now() };
    return { ...store, desktopProfiles: store.desktopProfiles.map((p) => (p.id === profile.id ? { ...p, lastExpiry } : p)) };
  }

  private refreshDefaultExpiry(): void {
    if (!this.install) return;
    const r = readCookieExpiry(this.install.defaultDataDir, openDb);
    if (r.kind === 'ok') this.defaultExpiry = { expiresAt: r.expiresAt, readAt: Date.now() };
  }

  /** On startup, stopped profiles' cookie DBs are readable; take one reading each. */
  primeExpiries(): void {
    if (this.install && !this.isRunning(this.install.defaultDataDir)) this.refreshDefaultExpiry();
    let store = this.store;
    for (const p of store.desktopProfiles) if (!this.isRunning(p.dataDir) && existsSync(p.dataDir)) store = this.withCookieExpiry(store, p);
    if (store !== this.store) this.save(store);
  }

  // ---- view model (F1, F2, F12–F14, F18, F23/F24) ----

  list(): ProfilesVM {
    const now = Date.now();
    const soonMs = this.settings.expiringSoonHours * 3_600_000;
    const usage = (dir: string) => (this.settings.usageEnabled ? readPlanUsage(dir) : null);
    let store = this.store;

    const def: CardVM | null = this.install && {
      id: 'default', kind: 'default', name: 'Default', label: 'Your existing Claude sign-in', paletteId: null,
      running: this.isRunning(this.install.defaultDataDir),
      ...this.desktopStatus(readDesktopAuth(this.install.defaultDataDir), this.defaultExpiry, now, soonMs),
      accessExpiresAt: null, usage: usage(this.install.defaultDataDir), vmLink: null,
    };

    const desktop = store.desktopProfiles.map((p): CardVM => {
      const auth = readDesktopAuth(p.dataDir);
      if (auth === 'signedIn' && p.lastSignedInSeenAt === null) {
        store = { ...store, desktopProfiles: store.desktopProfiles.map((q) => (q.id === p.id ? { ...q, lastSignedInSeenAt: now } : q)) };
      }
      return {
        id: p.id, kind: 'desktop', name: p.name, label: p.label, paletteId: p.paletteId, running: this.isRunning(p.dataDir),
        ...this.desktopStatus(auth, p.lastExpiry, now, soonMs), accessExpiresAt: null,
        usage: usage(p.dataDir), vmLink: existsSync(p.dataDir) ? vmLinkHealth(p.dataDir, this.pool) : null,
      };
    });

    const code = store.codeProfiles.map((p): CardVM => {
      const creds = readCodeCredentials(p.configDir);
      if (p.labelSource === 'auto' && !p.label) {
        const email = readCodeEmail(p.configDir);
        if (email) store = { ...store, codeProfiles: store.codeProfiles.map((q) => (q.id === p.id ? { ...q, label: email } : q)) };
      }
      const status = computeStatus({
        signedIn: creds.kind === 'unreadable' ? 'unreadable' : creds.kind === 'ok',
        expiresAt: creds.kind === 'ok' ? (creds.refreshExpiresAt ?? creds.accessExpiresAt) : null, now, soonMs,
      });
      return {
        id: p.id, kind: 'code', name: p.name, label: store.codeProfiles.find((q) => q.id === p.id)!.label, paletteId: p.paletteId,
        running: null, badge: status.badge, expiresAt: status.expiresAt, expiryAsOf: null,
        accessExpiresAt: creds.kind === 'ok' ? creds.accessExpiresAt : null, usage: null, vmLink: null,
      };
    });

    if (store !== this.store) { saveStore(this.storeFile, store); this.store = store; }
    return { default: def, desktop, code };
  }

  private desktopStatus(auth: ReturnType<typeof readDesktopAuth>, expiry: { expiresAt: number | null; readAt: number } | null, now: number, soonMs: number) {
    const status = computeStatus({ signedIn: auth === 'unreadable' ? 'unreadable' : auth === 'signedIn', expiresAt: expiry?.expiresAt ?? null, now, soonMs });
    return { badge: status.badge, expiresAt: status.expiresAt, expiryAsOf: status.expiresAt === null ? null : (expiry?.readAt ?? null) };
  }

  // ---- profile CRUD (F3–F6, F16) ----

  create(kind: 'desktop' | 'code', name: string): Result<{ id: string }> {
    const r = kind === 'desktop' ? createDesktop(this.store, name, this.root, Date.now()) : createCode(this.store, name, this.root, Date.now());
    if (!r.ok) return r;
    const dir = 'dataDir' in r.profile ? r.profile.dataDir : r.profile.configDir;
    mkdirSync(dir, { recursive: true });
    this.save(r.store);
    this.log('info', 'profile created', { kind, id: r.profile.id });
    return { ok: true, id: r.profile.id };
  }

  update(id: string, patch: Patch): Result {
    const r = updateProfile(this.store, id, patch);
    if (!r.ok) return r;
    this.save(r.store);
    return { ok: true };
  }

  /** F5: typed-name confirmation, never while running, never outside the profiles root, never the Default. */
  remove(id: string, typedName: string): Result {
    const found = findProfile(this.store, id);
    if (!found) return err('Profile not found. The Default account cannot be deleted.');
    if (typedName !== found.profile.name) return err('The typed name does not match.');
    const dir = found.kind === 'desktop' ? found.profile.dataDir : found.profile.configDir;
    if (found.kind === 'desktop' && this.isRunning(dir)) return err('This profile is running. Quit it in Claude (tray icon › Quit) first.');
    if (!isInside(this.root, dir) || (this.install && pathKey(dir) === pathKey(this.install.defaultDataDir))) return err('Refusing to delete a folder outside the profiles folder.');
    try {
      // Remove our junction first so the shared VM it points to can never be followed and deleted.
      const link = vmLinkHealth(dir, this.pool);
      if (link === 'ok' || link === 'wrong-target') rmdirSync(path.join(dir, VM_DIR));
      rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      this.log('error', 'delete failed', { id, error: e });
      return err('Could not delete the profile folder. Is a file in it still open?');
    }
    this.save(removeProfile(this.store, id));
    this.log('info', 'profile deleted', { id });
    return { ok: true };
  }

  // ---- launching (F7, F8, F17) ----

  launch(id: string): Result {
    if (id === 'default') {
      if (!this.install) return err('Claude Desktop was not found.');
      // Window first; if it only lives in the tray, a no-argument launch is what the Start menu does and Claude surfaces it.
      const pid = this.running.get(pathKey(this.install.defaultDataDir));
      if (pid !== undefined && focusProcessWindow(pid)) return { ok: true };
      return this.spawnDetached(desktopSpawn(this.install, null));
    }
    const found = findProfile(this.store, id);
    if (!found) return err('Profile not found.');
    if (found.kind === 'code') {
      const p = found.profile;
      const cli = this.cliPath;
      if (!cli) return err('Claude Code CLI not found. Install it or set its path in Settings.');
      mkdirSync(p.configDir, { recursive: true });
      const r = this.spawnDetached(codeSpawn(this.settings.terminal, p.name, p.configDir, cli));
      return r.ok || this.settings.terminal === 'powershell' ? r : this.spawnDetached(codeSpawn('powershell', p.name, p.configDir, cli));
    }
    if (!this.install) return err('Claude Desktop was not found.');
    const p = found.profile;
    // Never re-launch a running profile: Claude's second instance errors instead of handing over.
    const pid = this.running.get(pathKey(p.dataDir));
    if (pid !== undefined) {
      return focusProcessWindow(pid) ? { ok: true } : err(`${p.name} is running in the background. Open it from its Claude icon in the system tray.`);
    }
    mkdirSync(p.dataDir, { recursive: true });
    try {
      if (mcpSyncIn(this.pool, p.dataDir)) this.log('info', 'mcp sync-in', { profile: p.id });
      ensureVmLink(p.dataDir, this.pool);
    } catch (e) {
      this.log('warn', 'shared state prep failed; launching anyway', { profile: p.id, error: e });
    }
    return this.spawnDetached(desktopSpawn(this.install, p.dataDir));
  }

  private spawnDetached({ file, args }: Spawn): Result {
    try {
      const child = spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: false });
      child.on('error', (e) => this.log('error', 'spawn failed', { file, error: e }));
      child.unref();
      if (child.pid === undefined) return err(`Could not start ${path.basename(file)}.`);
      return { ok: true };
    } catch (e) {
      this.log('error', 'spawn threw', { file, error: e });
      return err(`Could not start ${path.basename(file)}.`);
    }
  }

  copyCommand(id: string, shell: 'powershell' | 'cmd'): Result {
    const found = findProfile(this.store, id);
    if (!found || found.kind !== 'code') return err('Not a Claude Code profile.');
    const cli = this.settings.claudeCliPath;
    this.platform.writeClipboard(shell === 'powershell' ? powershellCommand(found.profile.configDir, cli) : cmdCommand(found.profile.configDir, cli));
    return { ok: true };
  }

  // ---- shortcuts (F10) ----

  async createShortcut(id: string): Promise<Result<{ paths: string[] }>> {
    let name: string, target: string, args: string[], icon: string | undefined;
    if (id === 'default' || findProfile(this.store, id)?.kind === 'desktop') {
      if (!this.install) return err('Claude Desktop was not found.');
      const p = id === 'default' ? null : this.store.desktopProfiles.find((q) => q.id === id)!;
      name = p?.name ?? 'Default';
      ({ file: target, args } = desktopSpawn(this.install, p?.dataDir ?? null));
      icon = (await this.claudeIcon()) ?? undefined;
    } else {
      const found = findProfile(this.store, id);
      if (!found || found.kind !== 'code') return err('Profile not found.');
      const cli = this.cliPath;
      if (!cli) return err('Claude Code CLI not found.');
      name = `${found.profile.name} (Code)`;
      const s = codeSpawn(this.settings.terminal, found.profile.name, found.profile.configDir, cli);
      target = this.settings.terminal === 'wt' ? path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps', 'wt.exe') : 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
      args = s.args;
    }
    const where = this.settings.shortcutLocation;
    const dirs = [...(where !== 'startMenu' ? [this.platform.desktopDir] : []), ...(where !== 'desktop' ? [this.platform.startMenuDir] : [])];
    const written: string[] = [];
    for (const dir of dirs) {
      mkdirSync(dir, { recursive: true });
      const file = path.join(dir, shortcutFileName(name));
      const ok = this.platform.writeShortcut(file, { target, args: args.map(quoteArg).join(' '), ...(icon && { icon }), description: `Launch Claude profile "${name}"` });
      if (ok) written.push(file);
    }
    return written.length ? { ok: true, paths: written } : err('Windows refused to create the shortcut.');
  }

  /** The alias file has no icon resource; the packaged Claude.exe does. Looked up once, in the background. */
  private claudeIcon(): Promise<string | null> {
    if (this.iconPath || !this.install) return Promise.resolve(this.iconPath);
    if (this.install.kind === 'classic') return Promise.resolve(this.install.launcher);
    const name = this.install.kind === 'msix' ? 'Claude' : 'AnthropicPBC.Claude';
    return new Promise((resolve) => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-AppxPackage -Name ${name}).InstallLocation`], { windowsHide: true, timeout: 10_000 }, (e, out) => {
        const exe = e ? null : path.join(out.trim(), 'app', 'Claude.exe');
        this.iconPath = exe && existsSync(exe) ? exe : null;
        resolve(this.iconPath);
      });
    });
  }

  // ---- shared state (F21, F22) ----

  repairLinks(): Result<{ repaired: number }> {
    let repaired = 0;
    for (const p of this.store.desktopProfiles) {
      if (this.isRunning(p.dataDir) || !existsSync(p.dataDir)) continue;
      const h = vmLinkHealth(p.dataDir, this.pool);
      if (h === 'replaced' || h === 'wrong-target' || h === 'missing') { ensureVmLink(p.dataDir, this.pool); repaired++; }
    }
    this.log('info', 'links repaired', { repaired });
    this.emit();
    return { ok: true, repaired };
  }

  seedMcp(): Result {
    if (!this.install) return err('Claude Desktop was not found.');
    if (!seedMcpFromDefault(this.install.defaultDataDir, this.pool)) return err('The Default account has no MCP configuration to copy.');
    this.save({ ...this.store, shared: { mcpLastSyncedAt: Date.now() } });
    return { ok: true };
  }

  // ---- settings and health (F25, F26) ----

  updateSettings(patch: Partial<Settings>): Result {
    const settings = { ...this.settings, ...patch };
    this.save({ ...this.store, settings });
    if (patch.pollIntervalMs !== undefined && this.timer) { this.stop(); this.start(); }
    return { ok: true };
  }

  health() {
    return healthCheck({
      install: this.install, cliPath: this.cliPath, running: this.running,
      managedDirs: this.store.desktopProfiles.map((p) => p.dataDir),
      vmLinks: this.store.desktopProfiles.filter((p) => existsSync(p.dataDir)).map((p) => ({ name: p.name, health: vmLinkHealth(p.dataDir, this.pool) })),
    });
  }
}
