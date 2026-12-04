import type { Api } from '../ipc-types';

declare global {
  interface Window { api: Api }
}

