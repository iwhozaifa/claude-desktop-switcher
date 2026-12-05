# Claude Profile Switcher (Windows 11)

An unofficial desktop app that keeps several of **your own** Claude accounts side by side:

- **Claude Desktop:** each account gets its own data folder and its own window. Click a card to open it, or to bring it
  to the front if it's already running.
- **Claude Code:** each account gets its own `CLAUDE_CONFIG_DIR`. Click to open a terminal already pointed at it.

Each card shows whether the account is running, whether it's signed in, and when its sign-in expires. Those values are
read from local files only, and shown as "unknown" whenever they can't be read.

> **Unofficial.** Not affiliated with, endorsed by, or supported by Anthropic. It is meant for switching between
> accounts you own, within the terms of each account's plan. It never rotates accounts automatically.

## How it works

| | Claude Desktop | Claude Code |
|---|---|---|
| Isolation | `--user-data-dir=%USERPROFILE%\ClaudeProfiles\desktop\<id>` | `CLAUDE_CONFIG_DIR=%USERPROFILE%\ClaudeProfiles\code\<id>` |
| Launch | Through Claude's app execution alias (`claude-desktop.exe`) | Windows Terminal (falls back to PowerShell) |
| Running? | Polls `claude.exe` command lines every 2 s | Not tracked |
| Signed in? | Claude's `config.json` contains an encrypted OAuth cache (presence only) | `.credentials.json` exists |
| Expiry | Session cookie `expires_utc`, read while the profile is stopped and shown "as of" that time | `refreshTokenExpiresAt` ("re-login in…"), plus the 8-hour access token as secondary detail |

- **Your existing account is untouched.** It appears as the read-only **Default** card and launches exactly as the Start
  menu does. Its folder (`%LOCALAPPDATA%\Claude-Data\…` on the Microsoft Store/MSIX build) is never written to.
- **No tokens are handled.** The app never reads, copies, decrypts, stores or sends token or cookie *values*. Its own store
  (`%APPDATA%\ClaudeProfileSwitcher\store.json`) holds names, labels, folder paths, colours and timestamps.
- **No network.** The optional usage readout comes from Claude's own local `plan-usage-history.json`.
- **Shared between managed profiles:** the MCP server configuration (copied in before launch and back after exit) and the
  Cowork VM (`vm_bundles`, via a directory junction to `ClaudeProfiles\_shared`). Caches are **not** shared: Chromium's
  cache is unsafe across processes running at the same time. The Default keeps its own of both. "Copy MCP servers from
  Default" in Settings makes a read-only copy out of it.
- **Connectors are per claude.ai account, not per profile folder.** Connectors (remote MCPs) are stored on Anthropic's
  side, on the account that added them. If you add one at claude.ai in a browser signed into your Default account, it
  lands on the Default, whichever profile you meant it for. Add connectors from inside the profile's own Claude window,
  or from a separate browser profile (Chrome/Edge) signed into that account.

## Adding a Desktop account

**Add account** creates the profile and opens a fresh Claude window. **Sign in with the emailed code in that window.**
Google and browser sign-in finish through a `claude://` link, and Windows always delivers that link to your Default Claude
window, so a new profile would never receive it. The card turns **Active** as soon as the profile's sign-in appears.

## Caveats

- **Not portable.** Claude Desktop sign-ins are encrypted with Windows DPAPI and bound to your Windows user on this
  machine. Copying a profile folder to another PC or Windows account will not carry the sign-in.
- **Claude updates can break this.** It relies on Claude honouring `--user-data-dir` and on Claude's local file layout. A
  startup health check shows a banner, rather than failing silently, when the layout no longer matches.
- **`CLAUDE_CONFIG_DIR` is thinly documented.** Treat it as working but unsupported. **Hooks or scripts that hard-code
  `~/.claude` will silently cross accounts.**
- **Tray-resident profiles.** Closing a Claude window leaves Claude in the tray. A profile running only in the tray can't
  be focused from here; open it from its tray icon. The Default is relaunched the way the Start menu does it.
- **Install types.** The Microsoft Store/MSIX build is primary and tested. The classic installer is supported by path
  convention but **untested**.
- **Future packaging.** An unsigned build will trigger Windows SmartScreen ("Windows protected your PC") until it is
  code-signed or gains reputation.

## Development

Electron cannot run from a `\\wsl.localhost` share, so work from a Windows path (e.g. `C:\dev\claude-profile-switcher`).

```powershell
npm install
npx install-electron      # npm 11 blocks Electron's download script by default
npm run dev               # hot-reload dev mode
npm test                  # Vitest: headless core, malformed inputs, palette contrast
npm run typecheck         # TypeScript strict
```

Layout: `src/core` holds headless, tested domain logic with no Electron imports. `src/main` is the Electron main process
(koffi Win32 calls, IPC with zod validation, tray). `src/preload` is the typed `contextBridge` API. `src/renderer` is
React, plain CSS and GSAP. Spike evidence is in [RESEARCH.md](RESEARCH.md); the manual test script is in
[docs/MANUAL-QA.md](docs/MANUAL-QA.md).

## Licence

MIT, see [LICENSE](LICENSE). Geist and Geist Mono fonts: SIL Open Font License 1.1 (`src/renderer/fonts/OFL.txt`).
