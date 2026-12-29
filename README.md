<div align="center">

# 🔀 Claude Desktop Switcher

**Keep several of your own Claude accounts side by side on Windows 11.**

Each Claude Desktop and Claude Code account gets its own isolated profile, one click away.

![Windows 11](https://img.shields.io/badge/Windows_11-0078D4?style=for-the-badge)
![Electron 45](https://img.shields.io/badge/Electron_45-47848F?style=for-the-badge&logo=electron&logoColor=white)
![React 19](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
[![Licence: MIT](https://img.shields.io/badge/Licence-MIT-22C55E?style=for-the-badge)](LICENSE)

[Features](#-features) · [Quick start](#-quick-start) · [How it works](#%EF%B8%8F-how-it-works) · [Privacy](#-privacy-and-safety) · [Caveats](#%EF%B8%8F-caveats) · [Development](#-development)

</div>

> [!IMPORTANT]
> **Unofficial.** Not affiliated with, endorsed by, or supported by Anthropic. It is meant for switching between
> accounts you own, within the terms of each account's plan. It never rotates accounts automatically.

## ✨ Features

| | Feature | What it does |
|:---:|---|---|
| 🖥️ | **Claude Desktop profiles** | Each account has its own data folder and window. Click a card to open it, or to bring it to the front if it's already running. |
| ⌨️ | **Claude Code profiles** | Each account has its own `CLAUDE_CONFIG_DIR`. Click to open a terminal already pointed at it, or copy the launch command. |
| 🟢 | **Live status** | See which Desktop accounts are running, whether each account is signed in, and when its sign-in expires. |
| 📊 | **Plan usage** | Optional readout on Desktop cards, taken from Claude's own local history file. |
| 🧩 | **Shared MCP and Cowork** | Managed Desktop profiles share one MCP server configuration and one Cowork VM. |
| 📌 | **Tray and shortcuts** | Launch any profile from the tray, or create a Desktop or Start menu shortcut for it. |
| 🩺 | **Health check** | Shows a banner when Claude's local layout no longer matches, and can repair shared links. |
| 🎨 | **Themes** | Dark, light or match Windows, with a colour palette per profile and reduced-motion support. |

Status values are read from local files only, and shown as "unknown" whenever they can't be read.

## 🚀 Quick start

There is no packaged installer yet, so run it from source. You need Windows 11, [Node.js](https://nodejs.org),
[Git](https://git-scm.com) and Claude Desktop, plus the Claude Code CLI if you want Code profiles.

```powershell
git clone https://github.com/iwhozaifa/claude-desktop-switcher.git C:\dev\claude-desktop-switcher
cd C:\dev\claude-desktop-switcher
npm install
npx install-electron      # npm 11 blocks Electron's download script by default
npm run build
npm start
```

### 👤 Adding a Desktop account

1. Choose **Add account**. This creates the profile and opens a fresh Claude window.
2. **Sign in with the emailed code in that window.**
3. The card turns **Active** as soon as the profile's sign-in appears.

> [!WARNING]
> Don't use Google or browser sign-in for a new profile. Those finish through a `claude://` link, and Windows always
> delivers that link to your Default Claude window, so the new profile would never receive it.

## ⚙️ How it works

| | 🖥️ Claude Desktop | ⌨️ Claude Code |
|---|---|---|
| **Isolation** | `--user-data-dir=%USERPROFILE%\ClaudeProfiles\desktop\<id>` | `CLAUDE_CONFIG_DIR=%USERPROFILE%\ClaudeProfiles\code\<id>` |
| **Launch** | Through Claude's app execution alias (`claude-desktop.exe`) | Windows Terminal (falls back to PowerShell) |
| **Running?** | Polls `claude.exe` command lines every 2 s | Not tracked |
| **Signed in?** | Claude's `config.json` contains an encrypted OAuth cache (presence only) | `.credentials.json` exists |
| **Expiry** | Session cookie `expires_utc`, read while the profile is stopped and shown "as of" that time | `refreshTokenExpiresAt` ("re-login in…"), plus the 8-hour access token as secondary detail |

### 🧩 What profiles share

- **Shared between managed Desktop profiles:** the MCP server configuration (copied in before launch and back after exit)
  and the Cowork VM (`vm_bundles`, via a directory junction to `ClaudeProfiles\_shared`).
- **Kept separate:** caches, because Chromium's cache is unsafe across processes running at the same time. The Default
  account keeps its own MCP configuration and VM. "Copy MCP servers from Default" in Settings makes a read-only copy
  out of it.
- **Connectors are per claude.ai account, not per profile folder.** Connectors (remote MCPs) are stored on Anthropic's
  side, on the account that added them. If you add one at claude.ai in a browser signed into your Default account, it
  lands on the Default, whichever profile you meant it for. Add connectors from inside the profile's own Claude window,
  or from a separate browser profile (Chrome/Edge) signed into that account.

## 🔒 Privacy and safety

- 🛡️ **Your existing account is untouched.** It appears as the read-only **Default** card and launches exactly as the
  Start menu does. Its folder (`%LOCALAPPDATA%\Claude-Data\…` on the Microsoft Store/MSIX build) is never written to.
- 🔑 **No tokens are handled.** The app never copies, decrypts, logs, stores or sends token or cookie *values*. Its own
  store (`%APPDATA%\ClaudeProfileSwitcher\store.json`) holds names, labels, folder paths, colours and timestamps.
- 📡 **No network calls and no telemetry.**

## ⚠️ Caveats

- **Not portable.** Claude Desktop sign-ins are encrypted with Windows DPAPI and bound to your Windows user on this
  machine. Copying a profile folder to another PC or Windows account will not carry the sign-in.
- **Claude updates can break this.** It relies on Claude honouring `--user-data-dir` and on Claude's local file layout.
- **`CLAUDE_CONFIG_DIR` is thinly documented.** Treat it as working but unsupported. **Hooks or scripts that hard-code
  `~/.claude` will silently cross accounts.**
- **Tray-resident profiles.** Closing a Claude window leaves Claude in the tray. A profile running only in the tray can't
  be focused from here; open it from its tray icon. The Default is relaunched the way the Start menu does it.
- **Install types.** The Microsoft Store/MSIX build is primary and tested. The classic installer is supported by path
  convention but **untested**.
- **Manual checks remain.** Some sign-in, Cowork and accessibility checks in [docs/MANUAL-QA.md](docs/MANUAL-QA.md) have
  not been ticked off yet.

## 🛠 Development

Electron cannot run from a `\\wsl.localhost` share, so work from a Windows path such as `C:\dev\claude-desktop-switcher`.

| Command | Purpose |
|---|---|
| `npm run dev` | Hot-reload dev mode |
| `npm test` | Vitest: headless core, malformed inputs, palette contrast |
| `npm run typecheck` | TypeScript strict |
| `npm run build` | Production bundle in `out/` |

```text
src/
├─ core/       Headless, tested domain logic with no Electron imports
├─ main/       Electron main process: koffi Win32 calls, IPC with zod validation, tray
├─ preload/    Typed contextBridge API
└─ renderer/   React, plain CSS and GSAP
tests/core/    Vitest suites
```

📚 Spike evidence is in [RESEARCH.md](RESEARCH.md), and the manual test script is in [docs/MANUAL-QA.md](docs/MANUAL-QA.md).

## 📄 Licence

MIT, see [LICENSE](LICENSE). Geist and Geist Mono fonts: [SIL Open Font License 1.1](src/renderer/fonts/OFL.txt).
