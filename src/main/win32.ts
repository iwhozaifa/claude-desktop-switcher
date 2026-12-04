// Win32 calls via koffi (prebuilt FFI; chosen in spike S6b: ~12 ms per snapshot vs ~1.6 s per PowerShell call).
import koffi from 'koffi';
import type { RawProcess } from '../core/processes';

const k32 = koffi.load('kernel32.dll');
const ntdll = koffi.load('ntdll.dll');
const user32 = koffi.load('user32.dll');

const PROCESSENTRY32W = koffi.struct('PROCESSENTRY32W', {
  dwSize: 'uint32', cntUsage: 'uint32', th32ProcessID: 'uint32', th32DefaultHeapID: 'uintptr_t',
  th32ModuleID: 'uint32', cntThreads: 'uint32', th32ParentProcessID: 'uint32', pcPriClassBase: 'int32',
  dwFlags: 'uint32', szExeFile: koffi.array('char16_t', 260, 'String'),
});
const CreateToolhelp32Snapshot = k32.func('void* __stdcall CreateToolhelp32Snapshot(uint32, uint32)');
const Process32FirstW = k32.func('bool __stdcall Process32FirstW(void*, _Inout_ PROCESSENTRY32W*)');
const Process32NextW = k32.func('bool __stdcall Process32NextW(void*, _Inout_ PROCESSENTRY32W*)');
const CloseHandle = k32.func('bool __stdcall CloseHandle(void*)');
const OpenProcess = k32.func('void* __stdcall OpenProcess(uint32, bool, uint32)');
const NtQueryInformationProcess = ntdll.func('int32 __stdcall NtQueryInformationProcess(void*, int, _Out_ uint8_t*, uint32, _Out_ uint32*)');
const EnumWindowsProc = koffi.proto('bool __stdcall EnumWindowsProc(void* hwnd, intptr_t lParam)');
const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumWindowsProc* cb, intptr_t lParam)');
const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(void* hwnd, _Out_ uint32* pid)');
const GetWindowTextLengthW = user32.func('int __stdcall GetWindowTextLengthW(void* hwnd)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(void* hwnd)');
const IsIconic = user32.func('bool __stdcall IsIconic(void* hwnd)');
const ShowWindow = user32.func('bool __stdcall ShowWindow(void* hwnd, int cmd)');
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(void* hwnd)');

const TH32CS_SNAPPROCESS = 0x2;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const ProcessCommandLineInformation = 60;

function readCommandLine(pid: number): string | null {
  const h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
  if (!h) return null;
  try {
    const buf = Buffer.alloc(32_768 * 2 + 16);
    if (NtQueryInformationProcess(h, ProcessCommandLineInformation, buf, buf.length, [0]) !== 0) return null;
    // UNICODE_STRING header (Length, MaximumLength, pad, Buffer ptr = 16 bytes on x64), text follows.
    return buf.subarray(16, 16 + buf.readUInt16LE(0)).toString('utf16le');
  } finally {
    CloseHandle(h);
  }
}

const cache = new Map<number, string | null>();

/** All claude.exe processes. Command lines are read once per PID and cached until the PID disappears. */
export function listClaudeProcesses(): RawProcess[] {
  // An invalid snapshot handle just makes Process32FirstW return false.
  const snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  const out: RawProcess[] = [];
  try {
    const e = { dwSize: koffi.sizeof(PROCESSENTRY32W) } as Record<string, unknown>;
    if (Process32FirstW(snap, e)) {
      do {
        if (String(e['szExeFile']).toLowerCase() !== 'claude.exe') continue;
        const pid = Number(e['th32ProcessID']);
        if (!cache.has(pid)) cache.set(pid, readCommandLine(pid));
        out.push({ pid, ppid: Number(e['th32ParentProcessID']), cmd: cache.get(pid) ?? null });
      } while (Process32NextW(snap, e));
    }
  } finally {
    CloseHandle(snap);
  }
  const live = new Set(out.map((p) => p.pid));
  for (const pid of cache.keys()) if (!live.has(pid)) cache.delete(pid);
  return out;
}

/**
 * Brings a running Claude instance's window to the front. Re-launching a running profile is not an
 * option: Claude's second instance shows "failed to launch" instead of handing over (seen in testing).
 * Returns false when the instance has no titled window (e.g. it lives only in the tray).
 */
export function focusProcessWindow(pid: number): boolean {
  const titled: Array<{ hwnd: unknown; visible: boolean }> = [];
  const cb = koffi.register((hwnd: unknown) => {
    const owner = [0];
    GetWindowThreadProcessId(hwnd, owner);
    if (owner[0] === pid && GetWindowTextLengthW(hwnd) > 0) titled.push({ hwnd, visible: IsWindowVisible(hwnd) });
    return true;
  }, koffi.pointer(EnumWindowsProc));
  try { EnumWindows(cb, 0); } finally { koffi.unregister(cb); }
  const target = titled.find((w) => w.visible) ?? null;
  if (!target) return false;
  if (IsIconic(target.hwnd)) ShowWindow(target.hwnd, 9 /* SW_RESTORE */);
  return SetForegroundWindow(target.hwnd);
}
