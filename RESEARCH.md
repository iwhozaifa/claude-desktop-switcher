# Research findings (Phase 0)

Machine: Windows 11 Pro 10.0.26300, x64. Claude Desktop MSIX `Claude_18.19841.1.0_x64__pzs8sxrjxfjjc`.
Date: 2026-12-05. No token, cookie value or credential was printed, logged or written at any point. Only
key names, value types, lengths and leading envelope bytes were inspected.

## S1: Install and data directory

- **No classic (Squirrel) install exists on this machine.** `%APPDATA%\Claude`, `%LOCALAPPDATA%\AnthropicClaude`
  and an Uninstall registry entry are all absent.
- Installed: MSIX package `Claude_pzs8sxrjxfjjc`, at `C:\Program Files\WindowsApps\…\app\Claude.exe`.
  Manifest capabilities: `runFullTrust, localSystemServices, packagedServices, unvirtualizedResources, internetClient`.
- **App execution alias: `claude-desktop.exe`.** Other aliases: `claude-make-data-folder.exe`, `claude-ssh-askpass.exe`
  and `claude-ssh-proxy.exe`. The bundle also names a Microsoft Store identity `AnthropicPBC.Claude_fnn82j28hfe8t`
  with alias `claude-desktop-msstore.exe`, and a `-nest` variant.
- **Default data directory: `%LOCALAPPDATA%\Claude-Data\claude_pzs8sxrjxfjjc`.** It is not `%APPDATA%\Claude`, and
  not the package's redirected `LocalCache\Roaming\Claude`, which holds only a `.user-data-left` marker.
  `%LOCALAPPDATA%\Claude-3p` exists for Claude's third-party-provider mode.
- Claude registers a `windows.startupTask`, plus a system service `CoworkVMService` (Automatic, Running).

## S2: config.json

- The OAuth cache lives under the keys `oauth:tokenCacheV2` (2500 chars) and `oauth:tokenCache` (1784 chars). Both are
  base64 strings that decode to a **`v10`** prefix, which is Electron safeStorage: AES-256-GCM with a key wrapped by
  DPAPI in `Local State › os_crypt.encrypted_key`.
- It is not a JWT, so **expiry cannot be read without decrypting**, and decrypting is out of bounds. Decision: use key
  *presence* as the "signed in" signal and the cookie expiry (S3) as the countdown.
- Plaintext metadata includes `lastKnownAccountUuid`. **No email is stored**, so the Desktop label stays manual.

## S3: Cookies

- `Network\Cookies` (SQLite, standard Chromium schema with `expires_utc` in µs since 1601-01-01 UTC) is **held
  exclusively while that profile runs**. Even a raw file read returns `EBUSY`. Expiry is therefore read
  only while the profile is stopped and cached with an "as of" time.
- `expires_utc` exceeds JS safe integers; the reader divides in SQL.
- The session cookie name is assumed to be `sessionKey` on `.claude.ai`. **Not confirmed**: the Default never left the
  tray during the session. Fallback: "Expiry unknown". The assumption is marked `shortcut:` in `src/core/auth.ts`.
  To confirm: quit the Default from the tray and run the metadata query in `docs/MANUAL-QA.md`.

## S4: `--user-data-dir` (go/no-go): **PASS**

Static evidence: Claude's main bundle moves userData to `Claude-Data\<pfn>` only when `process.argv.length === 1`,
and its diagnostics record a non-default `--user-data-dir` as `chosen`. A separate env var
`CLAUDE_USER_DATA_DIR` is ignored by signed builds (it is not our mechanism).

Empirical, by launching `claude-desktop.exe --user-data-dir="%USERPROFILE%\ClaudeProfiles\_spike\s4"` while the
Default was running:
- (a) A second, visible, **unauthenticated** "Claude" window appeared (main PID 19088). Its `config.json` had no `oauth:*` key.
- (b) The spike directory populated: `config.json`, `Local State`, `lockfile`, `Network\`, `claude_desktop_config.json`, …
- (c) The main process and all 7 children carried `--user-data-dir=…\_spike\s4`.
- (d) A before/after comparison of the Default directory's top-level entries showed **no changes**.

**Found during M3 (contradicts the plan's assumption):** launching a profile that is *already running* does not hand over
to the first instance. The second process shows **"Claude Desktop failed to launch"** and lingers. The switcher therefore
never re-launches a running profile. It focuses the instance's window with `EnumWindows` + `SetForegroundWindow` (koffi),
and a profile that lives only in the tray is reported as such. The Default, launched with no arguments the way the Start
menu does, is assumed to surface normally. That has not been exercised, to avoid disturbing the real Default account.

## S5: Claude Code credentials

- `%USERPROFILE%\.claude\.credentials.json` is plaintext JSON, holding
  `claudeAiOauth.{accessToken (sk-ant-oat…), refreshToken (sk-ant-ort…), expiresAt, refreshTokenExpiresAt, scopes, subscriptionType, rateLimitTier, accountUuid, organizationUuid}`.
- `expiresAt` and `refreshTokenExpiresAt` are **epoch milliseconds, UTC** (13 digits). The access token lasts about 8 h
  and the refresh token about 20 days. The CLI refreshes the access token silently, so the **refresh** expiry drives
  the badge.
- `.claude.json › oauthAccount.emailAddress` is plaintext, so the label is auto-filled for Code profiles.
- No standalone `claude` on PATH. The VS Code extension and Claude Desktop bundle their own copies.

## S6: Reading process command lines

- **The main process launched without arguments (the Default) carries no `--user-data-dir`.** Only its children do.
  Detection groups by parent PID.
- WMIC is removed on this build. A cold `powershell.exe` + `Get-CimInstance` takes about 1.6 s per call, which is unusable at 2 s.
- **koffi (chosen):** a `CreateToolhelp32Snapshot` system snapshot averages **11.8 ms**, and
  `NtQueryInformationProcess(ProcessCommandLineInformation)` for 18 processes takes **1.8 ms**. Command lines are cached per PID.
- Node's `node:sqlite` is present in Electron 45 (Node 24.23), so no SQLite dependency is needed.

## S7: Sharing

- The spike profile wrote its **own** `claude_desktop_config.json` inside its data dir, not under `%LOCALAPPDATA%`.
- Claude writes JSON through an atomic temp-and-rename helper, so a file link would be broken on the first
  write. File symlinks also need Developer Mode (off). → **MCP config uses sync-on-launch / sync-on-exit**.
- `vm_bundles` is 10.7 GB, managed by `CoworkVMService`. It is shared via a **directory junction** to
  `ClaudeProfiles\_shared\vm_bundles` (no elevation needed). **Not yet verified with Cowork running in two
  profiles at once**: that needs a signed-in managed profile. Health check plus repair cover a replaced junction, and a real folder found in
  its place is moved aside, never deleted.
- Caches are not shared: Chromium's disk cache is not multi-process safe.

## S8: Usage

- `plan-usage-history.json` (per data dir) holds `{version: 2, samples: [{t: epoch ms, org, u: {fh: 5-hour %, sd: 7-day %}}]}`,
  written by Claude. The usage readout reads only this. **No network call is made at all.** Code profiles have no
  local source, so their usage element is hidden.

## Credits

- No community profile-switcher code or README was used. Everything here came from inspecting the local installation.
- Engineering constraints follow the *Ponytail* rules (MIT, github.com/DietrichGebert/ponytail).
- Motion follows GreenSock's *gsap-skills* guidance (MIT).
- Fonts: Geist and Geist Mono (SIL OFL 1.1, Vercel).
