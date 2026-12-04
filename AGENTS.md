# Working rules for this repo

Windows-only Electron app. Develop from `C:\dev\claude-profile-switcher` (Electron cannot run from a `\\wsl.localhost` share).
Commands: `npm run dev`, `npm test`, `npm run typecheck`, `npm run build`.

## Hard constraints (from the brief)
- Never write to, move or delete the Default Claude data dir (`%LOCALAPPDATA%\Claude-Data\…`). Reading is allowed.
- Never read, copy, decrypt, log or store token, cookie or credential *values*. Readers in `src/core/auth.ts` return
  booleans, numbers or an email only.
- No network calls. No telemetry. No automatic account rotation. No autostart.
- `src/core` stays headless: no Electron imports and no `any` (enforced by `tests/core/architecture.test.ts`).
- Every file write is atomic (`atomicWrite`). Every delete is checked with `isInside(profilesRoot, …)` and confirmed.

## How we write code (summary of the Ponytail rules)
- Smallest complete change: skip what nobody asked for → reuse what's here → platform/stdlib → installed dependency →
  one line → minimal new code. No dependency for a few lines, no "for later" abstractions or options.
- Finish every caller, test and fixture a change touches. New non-trivial logic gets one focused test.
- Known limits are marked `// shortcut: <limit>, <when to upgrade>`. Comments explain *why*, not what.
- Never cut: validation at trust boundaries (IPC, parsed files), data-loss prevention, security, accessibility.
- Close each piece of work with a review: correct → safe → load → tested → fast → lean.

## UI
- GSAP only (`useGSAP` with a `scope`; transform and opacity only; `gsap.matchMedia` reduced-motion path).
- Colours come from `src/core/palettes.ts`. `tests/core/contrast.test.ts` must stay green.
