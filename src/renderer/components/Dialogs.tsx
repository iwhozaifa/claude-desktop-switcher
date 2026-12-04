import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { PALETTES } from '../../core/palettes';
import type { CardVM, Result } from '../../ipc-types';
import { DUR, EASE, gsap, MOTION_OK, useGSAP } from '../motion';

/** Native <dialog>: focus trap, Esc and inert background come from the platform. */
export function Modal({ title, onClose, children, className }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useGSAP(() => {
    gsap.matchMedia().add(MOTION_OK, () => { gsap.from(ref.current, { opacity: 0, y: 8, duration: DUR.small, ease: EASE.out }); });
  }, { scope: ref });
  return (
    <dialog ref={ref} className={className} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}

export function useSubmit(action: () => Promise<Result>, onDone: () => void) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    const r = await action();
    setBusy(false);
    if (r.ok) onDone(); else setError(r.error);
  };
  return { error, busy, submit };
}

export function EditDialog({ card, onClose }: { card: CardVM; onClose: () => void }) {
  const [name, setName] = useState(card.name);
  const [label, setLabel] = useState(card.label);
  const { error, busy, submit } = useSubmit(() => window.api.update(card.id, { name, label }), onClose);
  return (
    <Modal title={`Edit ${card.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <label className="field"><span>Name</span><input className="input" value={name} maxLength={40} required autoFocus onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">
          <span>Email or label</span>
          <input className="input" value={label} maxLength={120} placeholder="you@example.com" onChange={(e) => setLabel(e.target.value)} />
          <small>{card.kind === 'code' ? 'Filled in automatically after login; editing it keeps your text.' : 'Claude Desktop does not expose the signed-in email, so this is yours to write.'}</small>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="btn-row"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn--primary" disabled={busy}>Save</button></div>
      </form>
    </Modal>
  );
}

export function PaletteDialog({ card, onClose }: { card: CardVM; onClose: () => void }) {
  const [paletteId, setPaletteId] = useState(card.paletteId ?? PALETTES[0]!.id);
  const { error, busy, submit } = useSubmit(() => window.api.update(card.id, { paletteId }), onClose);
  return (
    <Modal title={`Colour for ${card.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <fieldset className="swatches">
          <legend className="sr-only">Palette</legend>
          {PALETTES.map((p) => (
            <label key={p.id} className="swatch" style={{ '--accent': p.accent } as CSSProperties}>
              <input type="radio" name="palette" value={p.id} checked={paletteId === p.id} onChange={() => setPaletteId(p.id)} />
              <i aria-hidden="true" />{p.name}
            </label>
          ))}
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="btn-row"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn--primary" disabled={busy}>Use colour</button></div>
      </form>
    </Modal>
  );
}

export function DeleteDialog({ card, onClose, onDeleted }: { card: CardVM; onClose: () => void; onDeleted: () => void }) {
  const [typed, setTyped] = useState('');
  const { error, busy, submit } = useSubmit(() => window.api.remove(card.id, typed), onDeleted);
  const what = card.kind === 'code' ? 'Claude Code configuration folder' : 'Claude data folder';
  return (
    <Modal title={`Delete ${card.name}?`} onClose={onClose}>
      <form onSubmit={submit}>
        <p>This permanently deletes the profile's {what}, <strong>including this account's local session data</strong>: its sign-in, settings and local caches. Your Claude account itself is not affected; you can sign in again later in a new profile.</p>
        <p>The shared Cowork VM and MCP configuration are kept.</p>
        <label className="field"><span>Type <strong>{card.name}</strong> to confirm</span><input className="input" value={typed} autoFocus onChange={(e) => setTyped(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="btn-row"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn--danger" disabled={busy || typed !== card.name}>Delete profile</button></div>
      </form>
    </Modal>
  );
}
