import { contextBridge, ipcRenderer } from 'electron';
import type { Api } from '../ipc-types';

const call = (channel: string) => (...args: unknown[]) => ipcRenderer.invoke(channel, ...args);

const api: Api = {
  info: call('info') as Api['info'],
  list: call('list') as Api['list'],
  create: call('create') as Api['create'],
  update: call('update') as Api['update'],
  remove: call('remove') as Api['remove'],
  launch: call('launch') as Api['launch'],
  copyCommand: call('copyCommand') as Api['copyCommand'],
  createShortcut: call('createShortcut') as Api['createShortcut'],
  repairLinks: call('repairLinks') as Api['repairLinks'],
  seedMcpFromDefault: call('seedMcpFromDefault') as Api['seedMcpFromDefault'],
  getSettings: call('getSettings') as Api['getSettings'],
  updateSettings: call('updateSettings') as Api['updateSettings'],
  health: call('health') as Api['health'],
  onChanged: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('state:changed', listener);
    return () => { ipcRenderer.removeListener('state:changed', listener); };
  },
};

contextBridge.exposeInMainWorld('api', api);
