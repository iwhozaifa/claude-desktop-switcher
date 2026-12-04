import { describe, expect, it } from 'vitest';
import { pathKey } from '../../src/core/paths';
import { isDesktopProcess, parseUserDataDir, runningInstances, type RawProcess } from '../../src/core/processes';

const PKG = '"C:\\Program Files\\WindowsApps\\Claude_18.19841.1.0_x64__pzs8sxrjxfjjc\\app\\Claude.exe"';
const ALIAS = '"C:\\Users\\HP\\AppData\\Local\\Microsoft\\WindowsApps\\claude-desktop.exe"';
const DEFAULT_DIR = 'C:\\Users\\HP\\AppData\\Local\\Claude-Data\\claude_pzs8sxrjxfjjc';
const PROFILE_DIR = 'C:\\Users\\HP\\ClaudeProfiles\\desktop\\abc123';

// Shapes copied from real command lines observed in spike S6.
const procs: RawProcess[] = [
  { pid: 4548, ppid: 8684, cmd: `${PKG} ` },
  { pid: 13440, ppid: 4548, cmd: `${PKG} --type=crashpad-handler --user-data-dir=${DEFAULT_DIR} /prefetch:4` },
  { pid: 17208, ppid: 4548, cmd: `${PKG} --type=gpu-process --user-data-dir="${DEFAULT_DIR}"` },
  { pid: 19088, ppid: 15208, cmd: `${ALIAS} --user-data-dir="${PROFILE_DIR}" ` },
  { pid: 3696, ppid: 19088, cmd: `${PKG} --type=gpu-process --user-data-dir="${PROFILE_DIR}"` },
  { pid: 22516, ppid: 20572, cmd: 'c:\\Users\\HP\\.vscode\\extensions\\anthropic.claude-code-2.1.336-win32-x64\\resources\\native-binary\\claude.exe --output-format stream-json' },
  { pid: 999, ppid: 1, cmd: null },
];

describe('process grouping', () => {
  it('excludes the Claude Code CLI and unreadable processes', () => {
    expect(isDesktopProcess(procs[5]!.cmd)).toBe(false);
    expect(isDesktopProcess(null)).toBe(false);
    expect(isDesktopProcess(procs[0]!.cmd)).toBe(true);
  });
  it('parses quoted and unquoted --user-data-dir', () => {
    expect(parseUserDataDir(procs[1]!.cmd!)).toBe(DEFAULT_DIR);
    expect(parseUserDataDir(procs[3]!.cmd!)).toBe(PROFILE_DIR);
    expect(parseUserDataDir('claude.exe')).toBeNull();
  });
  it('maps the Default (no args on main) via its children, and a profile via its own flag', () => {
    const running = runningInstances(procs, DEFAULT_DIR);
    expect(running.get(pathKey(DEFAULT_DIR))).toBe(4548);
    expect(running.get(pathKey(PROFILE_DIR))).toBe(19088);
    expect(running.size).toBe(2);
  });
  it('a main process that has not spawned children yet falls back to the Default dir', () => {
    expect(runningInstances([{ pid: 1, ppid: 0, cmd: PKG }], DEFAULT_DIR).get(pathKey(DEFAULT_DIR))).toBe(1);
  });
  it('Claude not running → empty', () => expect(runningInstances([], DEFAULT_DIR).size).toBe(0));
  it('paths with spaces in quotes', () => {
    const dir = 'C:\\Users\\Jane Doe\\ClaudeProfiles\\desktop\\x1';
    expect(parseUserDataDir(`${ALIAS} --user-data-dir="${dir}"`)).toBe(dir);
  });
});
