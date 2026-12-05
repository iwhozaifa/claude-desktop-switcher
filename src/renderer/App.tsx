import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppInfo, CardVM, HealthItem, ProfilesVM } from '../ipc-types';
import { AddAccountWizard } from './components/AddAccountWizard';
import { CodeList } from './components/CodeList';
import { DeleteDialog, EditDialog, PaletteDialog } from './components/Dialogs';
import { HealthBanner } from './components/HealthBanner';
import type { MenuItem } from './components/OverflowMenu';
import { ProfileCard } from './components/ProfileCard';
import { SettingsPanel } from './components/SettingsPanel';
import { DUR, EASE, Flip, gsap, MOTION_OK, pauseWhenIdle, useGSAP } from './motion';

type Tab = 'desktop' | 'code';
type DialogState = null | { kind: 'edit' | 'palette' | 'delete'; card: CardVM } | { kind: 'add'; tab: Tab } | { kind: 'settings' };

const ids = (vm: ProfilesVM | null) => (vm ? [...vm.desktop, ...vm.code].map((c) => c.id).join() : '');

export function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [vm, setVm] = useState<ProfilesVM | null>(null);
  const [health, setHealth] = useState<HealthItem[]>([]);
  const [tab, setTab] = useState<Tab>('desktop');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [starting, setStarting] = useState<Record<string, number>>({});
  const main = useRef<HTMLElement>(null);
  const flipState = useRef<Flip.FlipState | null>(null);
  const vmRef = useRef<ProfilesVM | null>(null);

  const refresh = useCallback(async () => {
    const [next, h] = await Promise.all([window.api.list(), window.api.health()]);
    // Capture positions only when the set of profiles changes, so Flip can slide the grid into place.
    if (vmRef.current && ids(next) !== ids(vmRef.current) && main.current) flipState.current = Flip.getState(main.current.querySelectorAll('[data-flip-id]'));
    vmRef.current = next;
    setVm(next);
    setHealth(h);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    void window.api.info().then((i) => { setInfo(i); if (!i.material) document.documentElement.classList.add('no-material'); });
    void refresh();
    const off = window.api.onChanged(() => void refresh());
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    const poll = setInterval(() => void refresh(), 60_000);
    return () => { off(); window.removeEventListener('focus', onFocus); clearInterval(tick); clearInterval(poll); };
  }, [refresh]);

  // "Starting…" lasts until the monitor sees the process, or 20 s.
  useEffect(() => {
    if (!vm) return;
    setStarting((s) => Object.fromEntries(Object.entries(s).filter(([id, t]) => now - t < 20_000 && ![vm.default, ...vm.desktop].some((c) => c?.id === id && c.running))));
  }, [vm, now]);

  const notify = useCallback((msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2600); }, []);

  // ---- motion ----
  const loaded = vm !== null;
  useGSAP(() => {
    if (!loaded) return;
    gsap.matchMedia().add(MOTION_OK, () => {
      // opacity (not autoAlpha) keeps every card clickable and focusable from the first frame.
      gsap.from('.card, .add-tile, .code-row', { opacity: 0, y: 12, duration: DUR.medium, ease: EASE.out, stagger: 0.06, clearProps: 'transform,opacity' });
    });
  }, { dependencies: [loaded, tab], scope: main });

  useGSAP(() => {
    const state = flipState.current;
    flipState.current = null;
    if (!state) return;
    gsap.matchMedia().add(MOTION_OK, () => {
      Flip.from(state, {
        targets: main.current!.querySelectorAll('[data-flip-id]'), duration: DUR.medium, ease: EASE.out,
        onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: DUR.medium, ease: EASE.out }),
      });
    });
  }, { dependencies: [ids(vm)], scope: main });

  const runningKey = vm ? [vm.default, ...vm.desktop].filter((c) => c?.running).map((c) => c!.id).join() : '';
  useGSAP(() => {
    if (!runningKey) return;
    gsap.matchMedia().add(MOTION_OK, () => {
      return pauseWhenIdle(gsap.to('.dot--running', { opacity: 0.55, duration: 1.2, ease: 'sine.inOut', repeat: -1, yoyo: true }));
    });
  }, { dependencies: [runningKey, tab], scope: main, revertOnUpdate: true });

  // ---- actions ----
  const launch = async (c: CardVM) => {
    if (!c.running && c.kind !== 'code') setStarting((s) => ({ ...s, [c.id]: Date.now() }));
    const r = await window.api.launch(c.id);
    if (!r.ok) { notify(r.error); setStarting((s) => { const { [c.id]: _, ...rest } = s; return rest; }); }
  };
  const shortcut = async (c: CardVM) => {
    const r = await window.api.createShortcut(c.id);
    notify(r.ok ? `Shortcut created for ${c.name}` : r.error);
  };
  const copy = async (c: CardVM, shell: 'powershell' | 'cmd') => {
    const r = await window.api.copyCommand(c.id, shell);
    notify(r.ok ? `${shell === 'powershell' ? 'PowerShell' : 'cmd'} command copied` : r.error);
  };
  const menuFor = (c: CardVM): MenuItem[] => c.kind === 'default'
    ? [{ label: 'Create shortcut', onSelect: () => void shortcut(c) }]
    : [
      { label: 'Edit name and label…', onSelect: () => setDialog({ kind: 'edit', card: c }) },
      { label: 'Change colour…', onSelect: () => setDialog({ kind: 'palette', card: c }) },
      ...(c.kind === 'code' ? [
        { label: 'Copy launch command (PowerShell)', onSelect: () => void copy(c, 'powershell') },
        { label: 'Copy launch command (cmd)', onSelect: () => void copy(c, 'cmd') },
      ] : []),
      { label: 'Create shortcut', onSelect: () => void shortcut(c) },
      { label: 'Delete…', onSelect: () => setDialog({ kind: 'delete', card: c }), danger: true, separatorBefore: true },
    ];

  const bannerItems: HealthItem[] = [
    ...(info?.storeProblem ? [{ id: 'store', level: 'error' as const, message: info.storeProblem }] : []),
    ...health.filter((h) => h.id !== 'cli'),
  ];

  return (
    <div className="shell">
      <header className="topbar">
        <h1 className="topbar__title"><small className="label">Claude Profile Switcher</small>Accounts</h1>
        <div className="tabs" role="tablist" aria-label="Product">
          {(['desktop', 'code'] as const).map((t) => (
            <button key={t} type="button" role="tab" id={`tab-${t}`} aria-controls="panel" aria-selected={tab === t} className="tab" onClick={() => setTab(t)}>
              {t === 'desktop' ? 'Claude Desktop' : 'Claude Code'}
            </button>
          ))}
        </div>
        <span className="topbar__spacer" />
        <button type="button" className="icon-btn" aria-label="Settings" onClick={() => setDialog({ kind: 'settings' })}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
        </button>
      </header>

      <HealthBanner items={bannerItems} onRepair={async () => { const r = await window.api.repairLinks(); notify(r.ok ? `Repaired ${r.repaired} link(s)` : r.error); }} />

      <main ref={main} className="main" id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {!vm ? null : tab === 'desktop' ? (
          <>
            <p className="section-intro">Each account runs in its own Claude window, side by side. Click a card to open it, or to bring it to the front if it's already running.</p>
            <div className="grid">
              {vm.default && <ProfileCard card={vm.default} now={now} starting={!!starting['default']} onLaunch={() => void launch(vm.default!)} menu={menuFor(vm.default)} />}
              {vm.desktop.map((c) => <ProfileCard key={c.id} card={c} now={now} starting={!!starting[c.id]} onLaunch={() => void launch(c)} menu={menuFor(c)} />)}
              <button type="button" className="add-tile" onClick={() => setDialog({ kind: 'add', tab: 'desktop' })}>
                <span className="plus" aria-hidden="true">+</span><span>Add account</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="notice" role="note">
              <span aria-hidden="true">⚠</span>
              <div>
                <strong>Hooks can mix accounts.</strong> Each profile uses its own <code>CLAUDE_CONFIG_DIR</code>, but hooks or scripts that hard-code <code>~/.claude</code> will silently read and write your default account's folder.
                <br /><strong>Connectors follow the browser's account.</strong> Connectors added at claude.ai belong to whichever account that browser is signed into. Add them in a browser profile signed into this account, not one signed into your Default.
                {info && !info.cliFound && <><br /><strong>Claude Code CLI not found.</strong> Install it, or set its path in Settings.</>}
              </div>
            </div>
            <CodeList cards={vm.code} now={now} onOpen={(c) => void launch(c)} menuFor={menuFor} />
            <div className="btn-row" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className="btn" onClick={() => setDialog({ kind: 'add', tab: 'code' })}>+ Add Claude Code account</button>
            </div>
          </>
        )}
      </main>

      {dialog?.kind === 'add' && <AddAccountWizard kind={dialog.tab} onClose={() => { setDialog(null); void refresh(); }} />}
      {dialog?.kind === 'edit' && <EditDialog card={dialog.card} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'palette' && <PaletteDialog card={dialog.card} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete' && <DeleteDialog card={dialog.card} onClose={() => setDialog(null)} onDeleted={() => { setDialog(null); notify(`${dialog.card.name} deleted`); }} />}
      {dialog?.kind === 'settings' && <SettingsPanel onClose={() => setDialog(null)} notify={notify} />}
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}
