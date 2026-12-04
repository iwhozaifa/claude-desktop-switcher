// Spike S6b: cost of listing claude.exe processes with command lines via koffi.
import koffi from 'koffi';

const k32 = koffi.load('kernel32.dll');
const ntdll = koffi.load('ntdll.dll');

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

function snapshot() {
  const h = CreateToolhelp32Snapshot(0x2, 0);
  const out = [];
  const e = { dwSize: koffi.sizeof(PROCESSENTRY32W) };
  if (Process32FirstW(h, e)) {
    do { if (e.szExeFile.toLowerCase() === 'claude.exe') out.push({ pid: e.th32ProcessID, ppid: e.th32ParentProcessID }); } while (Process32NextW(h, e));
  }
  CloseHandle(h);
  return out;
}

function commandLine(pid) {
  const h = OpenProcess(0x1000, false, pid);
  if (!h) return null;
  try {
    const buf = Buffer.alloc(65536); const len = [0];
    if (NtQueryInformationProcess(h, 60, buf, buf.length, len) !== 0) return null;
    const n = buf.readUInt16LE(0);
    return buf.subarray(16, 16 + n).toString('utf16le');
  } finally { CloseHandle(h); }
}

let t = performance.now(); let procs;
for (let i = 0; i < 20; i++) procs = snapshot();
console.log(`snapshot avg ms: ${((performance.now() - t) / 20).toFixed(2)}  claude.exe count: ${procs.length}`);
t = performance.now();
for (const p of procs) p.cl = commandLine(p.pid);
console.log(`cmdline for all ${procs.length} ms: ${(performance.now() - t).toFixed(2)}`);
for (const p of procs) console.log(p.pid, p.ppid, (p.cl ?? '<null>').replace(/--[a-z-]*token\S*/gi, '<redacted>').slice(0, 140));
