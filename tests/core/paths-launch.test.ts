import { describe, expect, it } from 'vitest';
import { cmdCommand, codeSpawn, desktopSpawn, powershellCommand, quoteArg, shortcutFileName } from '../../src/core/launch';
import { detectInstall, findOnPath, isInside, pathKey, type Install } from '../../src/core/paths';

const LOCAL = 'C:\\Users\\HP\\AppData\\Local';
const env = { LOCALAPPDATA: LOCAL, APPDATA: 'C:\\Users\\HP\\AppData\\Roaming', USERPROFILE: 'C:\\Users\\HP' };
const existsOnly = (...paths: string[]) => (p: string) => paths.some((x) => pathKey(x) === pathKey(p));

describe('detectInstall', () => {
  it('MSIX via app execution alias, data in Claude-Data', () => {
    const i = detectInstall(env, existsOnly(`${LOCAL}\\Microsoft\\WindowsApps\\claude-desktop.exe`, `${LOCAL}\\Claude-Data\\claude_pzs8sxrjxfjjc`));
    expect(i).toMatchObject({ kind: 'msix', launcher: `${LOCAL}\\Microsoft\\WindowsApps\\claude-desktop.exe`, defaultDataDir: `${LOCAL}\\Claude-Data\\claude_pzs8sxrjxfjjc` });
  });
  it('older MSIX layout falls back to the package LocalCache', () => {
    const legacy = `${LOCAL}\\Packages\\Claude_pzs8sxrjxfjjc\\LocalCache\\Roaming\\Claude`;
    expect(detectInstall(env, existsOnly(`${LOCAL}\\Microsoft\\WindowsApps\\claude-desktop.exe`, legacy))?.defaultDataDir).toBe(legacy);
  });
  it('Store build', () => expect(detectInstall(env, existsOnly(`${LOCAL}\\Microsoft\\WindowsApps\\claude-desktop-msstore.exe`))?.kind).toBe('msstore'));
  it('classic installer', () => {
    const i = detectInstall(env, existsOnly(`${LOCAL}\\AnthropicClaude\\claude.exe`));
    expect(i).toMatchObject({ kind: 'classic', defaultDataDir: 'C:\\Users\\HP\\AppData\\Roaming\\Claude' });
  });
  it('Claude not installed → null', () => expect(detectInstall(env, () => false)).toBeNull());
  it('no LOCALAPPDATA → null', () => expect(detectInstall({}, () => true)).toBeNull());
});

describe('path guards', () => {
  it.each([
    ['C:\\p', 'C:\\p\\desktop\\a', true],
    ['C:\\p', 'C:\\p', false],
    ['C:\\p', 'C:\\p\\..\\q', false],
    ['C:\\p', 'C:\\pq\\x', false],
    ['C:\\p', 'D:\\p\\x', false],
  ])('isInside(%s, %s) = %s', (root, child, want) => expect(isInside(root, child)).toBe(want));
  it('findOnPath honours PATHEXT', () => {
    const e = { PATH: 'C:\\a;C:\\b', PATHEXT: '.EXE;.CMD' };
    expect(findOnPath('claude', e, existsOnly('C:\\b\\claude.cmd'))).toBe('C:\\b\\claude.cmd');
    expect(findOnPath('claude', e, () => false)).toBeNull();
  });
});

describe('launch specs', () => {
  const install: Install = { kind: 'msix', launcher: 'C:\\L\\claude-desktop.exe', defaultDataDir: 'C:\\D', iconPath: null };
  it('Default launches with no flags', () => expect(desktopSpawn(install, null)).toEqual({ file: 'C:\\L\\claude-desktop.exe', args: [] }));
  it('profile launches with its data dir', () => expect(desktopSpawn(install, 'C:\\P\\x').args).toEqual(['--user-data-dir=C:\\P\\x']));
  it('copyable commands escape quotes', () => {
    expect(powershellCommand("C:\\O'Brien\\x", null)).toBe("$env:CLAUDE_CONFIG_DIR='C:\\O''Brien\\x'; & claude");
    expect(cmdCommand('C:\\P\\x', 'C:\\bin\\claude.exe')).toBe('set "CLAUDE_CONFIG_DIR=C:\\P\\x" && "C:\\bin\\claude.exe"');
  });
  it('wt launch encodes the command so wt does not split on ;', () => {
    const s = codeSpawn('wt', 'Work; x', 'C:\\P\\x', null);
    expect(s.file).toBe('wt.exe');
    expect(s.args).toContain('Work, x');
    const encoded = s.args.at(-1)!;
    expect(Buffer.from(encoded, 'base64').toString('utf16le')).toBe("$env:CLAUDE_CONFIG_DIR='C:\\P\\x'; & claude");
  });
  it('powershell fallback', () => expect(codeSpawn('powershell', 't', 'C:\\x', null).file).toBe('powershell.exe'));
  it('shortcut names are filesystem-safe', () => expect(shortcutFileName('a/b:c')).toBe('Claude - a_b_c.lnk'));
  it.each([['plain', 'plain'], ['has space', '"has space"'], ['--x=C:\\a b\\', '"--x=C:\\a b\\\\"'], ['say "hi"', '"say \\"hi\\""']])('quoteArg(%j)', (a, q) => expect(quoteArg(a)).toBe(q));
});
