import { Menu, nativeImage, Tray, type MenuItemConstructorOptions } from 'electron';
import type { Controller } from './controller';

/** 32×32 accent-violet ring drawn in code, so the repo ships no image assets. */
function trayIcon(): Electron.NativeImage {
  const size = 32, buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot(x - 15.5, y - 15.5);
    const a = Math.max(0, Math.min(1, 1 - Math.abs(d - 11) / 3.2));
    const i = (y * size + x) * 4; // BGRA
    buf[i] = 0xf6; buf[i + 1] = 0x5c; buf[i + 2] = 0x8b; buf[i + 3] = Math.round(a * 255);
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

const BADGE_TEXT = { never: 'not signed in', active: 'active', soon: 'expiring soon', expired: 'expired', unreadable: 'unreadable' } as const;

export function createTray(ctl: Controller, showWindow: () => void, quit: () => void): Tray {
  const tray = new Tray(trayIcon());
  tray.setToolTip('Claude Profile Switcher');
  const rebuild = () => {
    const vm = ctl.list();
    const item = (c: NonNullable<typeof vm.default>): MenuItemConstructorOptions => ({
      label: `${c.running ? '●' : '○'}  ${c.name} — ${BADGE_TEXT[c.badge]}`,
      click: () => { ctl.launch(c.id); },
    });
    const menu: MenuItemConstructorOptions[] = [
      { label: 'Claude Desktop', enabled: false },
      ...(vm.default ? [item(vm.default)] : []),
      ...vm.desktop.map(item),
      ...(vm.code.length ? [{ type: 'separator' as const }, { label: 'Claude Code', enabled: false }, ...vm.code.map((c) => ({ label: `›_  ${c.name} — ${BADGE_TEXT[c.badge]}`, click: () => { ctl.launch(c.id); } }))] : []),
      { type: 'separator' },
      { label: 'Open switcher', click: showWindow },
      { label: 'Quit switcher', click: quit },
    ];
    tray.setContextMenu(Menu.buildFromTemplate(menu));
  };
  rebuild();
  ctl.onChange(rebuild);
  tray.on('click', showWindow);
  return tray;
}
