import { pathKey } from './paths';

export interface RawProcess { pid: number; ppid: number; cmd: string | null }

const DESKTOP_EXE = [
  /\\WindowsApps\\(Claude_|AnthropicPBC\.Claude_)[^\\]*\\app\\Claude\.exe/i,
  /\\WindowsApps\\claude-desktop(-msstore)?\.exe/i,
  /\\AnthropicClaude\\(app-[\d.]+\\)?claude\.exe/i,
];

/** True for Claude Desktop processes; false for the Claude Code CLI and editor-bundled binaries. */
export function isDesktopProcess(cmd: string | null): cmd is string {
  return cmd !== null && DESKTOP_EXE.some((re) => re.test(cmd));
}

export function parseUserDataDir(cmd: string): string | null {
  const m = /--user-data-dir=(?:"([^"]+)"|(\S+))/.exec(cmd);
  return m ? (m[1] ?? m[2] ?? null) : null;
}

/**
 * Maps data-dir key → main PID of every running Claude Desktop instance.
 * The main process has no --type=. Launched without arguments (the Default) it carries no
 * --user-data-dir: Claude picks its own folder and only its children show it.
 */
export function runningInstances(procs: readonly RawProcess[], defaultDataDir: string | null): Map<string, number> {
  const desktop = procs.filter((p) => isDesktopProcess(p.cmd));
  const running = new Map<string, number>();
  for (const main of desktop) {
    if (/\s--type=/.test(main.cmd!)) continue;
    const own = parseUserDataDir(main.cmd!);
    const fromChild = desktop.filter((c) => c.ppid === main.pid).map((c) => parseUserDataDir(c.cmd!)).find((d) => d !== null);
    const dir = own ?? fromChild ?? defaultDataDir;
    if (dir) running.set(pathKey(dir), main.pid);
  }
  return running;
}
