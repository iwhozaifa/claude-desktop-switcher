import { ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { z } from 'zod';
import { PALETTE_IDS } from '../core/palettes';
import { SettingsSchema } from '../core/store';
import type { AppInfo } from '../ipc-types';
import type { Controller } from './controller';

const id = z.string().regex(/^(default|[a-z0-9]{6,32})$/);
const name = z.string().min(1).max(40);

// Every payload is validated here; the renderer is untrusted (N4).
const schemas = {
  info: z.tuple([]),
  list: z.tuple([]),
  create: z.tuple([z.enum(['desktop', 'code']), name]),
  update: z.tuple([id, z.object({ name: name.optional(), label: z.string().max(120).optional(), paletteId: z.enum(PALETTE_IDS as [string, ...string[]]).optional() }).strict()]),
  remove: z.tuple([id, z.string().max(40)]),
  launch: z.tuple([id]),
  copyCommand: z.tuple([id, z.enum(['powershell', 'cmd'])]),
  createShortcut: z.tuple([id]),
  repairLinks: z.tuple([]),
  seedMcpFromDefault: z.tuple([]),
  getSettings: z.tuple([]),
  updateSettings: z.tuple([SettingsSchema.partial().strict()]),
  health: z.tuple([]),
} as const;

type Channel = keyof typeof schemas;

export function registerIpc(ctl: Controller, trusted: () => WebContents | null, info: () => AppInfo): void {
  const handlers: Record<Channel, (...args: never[]) => unknown> = {
    info,
    list: () => ctl.list(),
    create: (kind: 'desktop' | 'code', n: string) => ctl.create(kind, n),
    update: (i: string, patch: { name?: string; label?: string; paletteId?: string }) => ctl.update(i, patch),
    remove: (i: string, typed: string) => ctl.remove(i, typed),
    launch: (i: string) => ctl.launch(i),
    copyCommand: (i: string, shell: 'powershell' | 'cmd') => ctl.copyCommand(i, shell),
    createShortcut: (i: string) => ctl.createShortcut(i),
    repairLinks: () => ctl.repairLinks(),
    seedMcpFromDefault: () => ctl.seedMcp(),
    getSettings: () => ctl.settings,
    updateSettings: (patch: object) => ctl.updateSettings(patch),
    health: () => ctl.health(),
  };
  for (const channel of Object.keys(schemas) as Channel[]) {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      if (event.sender !== trusted()) throw new Error('IPC from an unexpected sender');
      const parsed = schemas[channel].safeParse(args);
      if (!parsed.success) return { ok: false, error: 'Invalid request.' };
      return (handlers[channel] as (...a: unknown[]) => unknown)(...parsed.data);
    });
  }
}
