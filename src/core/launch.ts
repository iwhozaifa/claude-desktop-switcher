import type { Install } from './paths';

export interface Spawn { file: string; args: string[] }

/** Default gets zero arguments so Claude's own data-folder logic runs unchanged. */
export function desktopSpawn(install: Install, dataDir: string | null): Spawn {
  return { file: install.launcher, args: dataDir ? [`--user-data-dir=${dataDir}`] : [] };
}

const psQuote = (s: string): string => `'${s.replace(/'/g, "''")}'`;

export function powershellCommand(configDir: string, cli: string | null): string {
  return `$env:CLAUDE_CONFIG_DIR=${psQuote(configDir)}; & ${cli ? psQuote(cli) : 'claude'}`;
}

export function cmdCommand(configDir: string, cli: string | null): string {
  return `set "CLAUDE_CONFIG_DIR=${configDir}" && ${cli ? `"${cli}"` : 'claude'}`;
}

/** -EncodedCommand sidesteps wt.exe treating ';' as its own separator and every quoting layer in between. */
export function codeSpawn(terminal: 'wt' | 'powershell', title: string, configDir: string, cli: string | null): Spawn {
  const encoded = Buffer.from(powershellCommand(configDir, cli), 'utf16le').toString('base64');
  const ps = ['powershell.exe', '-NoLogo', '-NoExit', '-EncodedCommand', encoded];
  return terminal === 'wt'
    ? { file: 'wt.exe', args: ['-w', 'new', 'new-tab', '--title', title.replace(/;/g, ','), ...ps] }
    : { file: ps[0]!, args: ps.slice(1) };
}

/** Windows-safe .lnk file name. */
export function shortcutFileName(name: string): string {
  return `Claude - ${name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()}.lnk`;
}

/** Windows command-line quoting for a single argument (CommandLineToArgvW rules). */
export function quoteArg(arg: string): string {
  if (arg !== '' && !/[\s"]/.test(arg)) return arg;
  return `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
}
