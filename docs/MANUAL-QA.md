# Manual QA script

Run in `C:\dev\claude-profile-switcher` with `npm run dev`. Tick each item. ✅ = verified during the build (2026-12-05);
☐ = needs a human (a sign-in, a mouse, or quitting the Default).

## Launching and detection
- ✅ The Default card is read-only and has no Delete; its menu offers only "Create shortcut".
- ✅ A profile launches into its own unauthenticated Claude window; its processes carry its `--user-data-dir`.
- ✅ Running/Stopped changes within one poll (2 s).
- ✅ Clicking a running profile focuses it and does **not** start a second Claude (re-launching makes Claude show "failed to launch").
- ✅ Delete is refused while running and when the typed name doesn't match; after stopping, it deletes the folder and the shared `vm_bundles` survives.
- ☐ Clicking the Default while it lives only in the tray brings its window back.
- ☐ A managed profile in the tray only: clicking shows "running in the background, open it from its tray icon".

## Sign-in and expiry
- ☐ Add account → sign in with the **emailed code** in the new window → the wizard shows the check, and the card turns **Active**.
- ☐ Quit that profile (tray › Quit) → the card shows "Expires in …" with "as of HH:MM". If it shows "Expiry unknown",
  confirm the session cookie name. With the profile quit:
  ```powershell
  $db = "$env:USERPROFILE\ClaudeProfiles\desktop\<id>\Network\Cookies"
  node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.argv[1],{readOnly:true});console.log(d.prepare('SELECT host_key,name,expires_utc/1000 AS ms FROM cookies WHERE host_key LIKE ?').all('%claude.ai'))" $db
  ```
  (This reads names and expiry only, never values.) Update `SESSION_COOKIE` in `src/core/auth.ts` if the name differs.
- ✅ Code profile reading the real `.credentials.json`: "Re-login in 19d 17h", with the access token renewing in about 2 h.
- ☐ Set the "expiring soon" threshold above the remaining time → the badge turns **Expiring soon**.

## Claude Code
- ☐ Add Claude Code account → Windows Terminal opens with `CLAUDE_CONFIG_DIR` set → log in → the row turns Active and the email fills in.
- ☐ Copy launch command (PowerShell / cmd) → paste into a new terminal → the same account opens.
- ☐ With Windows Terminal removed or `terminal = powershell`, a PowerShell window opens instead.

## Shared state
- ✅ Launching a managed profile creates a `vm_bundles` junction to `ClaudeProfiles\_shared\vm_bundles`.
- ☐ Start Cowork in a managed profile and confirm `CoworkVMService` accepts the junctioned VM (spike S7b).
- ☐ Replace a profile's `vm_bundles` junction with a real folder → health banner → **Repair** → the folder is moved to `vm_bundles.replaced-<time>` and the junction is restored.
- ☐ Settings › Copy MCP servers from Default → launch a managed profile → its MCP servers match.
- ☐ Spike S9: in a signed-in managed Desktop profile, Settings › Connectors › Connect one connector → finish the browser
  OAuth → note which window the `claude://` link opens (Default or profile) and which account lists the connector
  afterwards. Record the outcome only in RESEARCH.md S9, never the URL.

## Shortcuts and tray
- ☐ Create shortcut on the Default and on a profile → the `.lnk` on the Desktop launches it without the switcher.
- ☐ Tray menu lists every profile with ●/○ and its status; clicking launches. Closing the window keeps the switcher in the tray; "Quit switcher" exits.

## UI and accessibility
- ✅ Dark and light themes render; palette contrast is verified by `tests/core/contrast.test.ts` (worst case: white and black wallpaper).
- ☐ Keyboard only: Tab reaches every card, menu and button with a visible ring; Enter/Space activate; arrow keys move in menus; Esc closes menus and dialogs.
- ☐ Windows Settings › Accessibility › Animation effects **off** → nothing animates, and everything is still visible.
- ☐ Startup: the window is interactive in under 1 s (cards are clickable during the entrance stagger).

## Privacy
- ✅ `%APPDATA%\ClaudeProfileSwitcher\logs\app.jsonl` contains no `sk-ant-`, `eyJ…` or `v10…` strings.
- ☐ Resource Monitor › Network: the switcher makes no connections.
