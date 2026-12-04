import { useEffect, useRef, useState, type FormEvent } from 'react';
import { DUR, EASE, gsap, MOTION_OK, useGSAP } from '../motion';
import { Modal } from './Dialogs';

type Step = 'name' | 'signin' | 'done';

/** F11/F16: create → launch → guide → detect sign-in. */
export function AddAccountWizard({ kind, onClose }: { kind: 'desktop' | 'code'; onClose: () => void }) {
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [id, setId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    gsap.matchMedia().add(MOTION_OK, () => {
      const tl = gsap.timeline({ defaults: { duration: DUR.medium, ease: EASE.inOut } });
      tl.from(body.current, { opacity: 0, x: 12 });
      if (step === 'done') {
        tl.from('.success__ring', { scale: 0.6, opacity: 0, duration: DUR.medium, ease: EASE.out }, '<0.1')
          .from('.success__ring svg', { scale: 0, duration: DUR.small, ease: EASE.pop }, '>-0.1');
      }
    });
  }, { dependencies: [step], scope: body });

  // Sign-in detection: the profile's own files are re-read every 2 s while waiting.
  useEffect(() => {
    if (step !== 'signin' || !id) return;
    const check = async () => {
      const vm = await window.api.list();
      const card = (kind === 'desktop' ? vm.desktop : vm.code).find((c) => c.id === id);
      if (card && card.badge !== 'never') setStep('done');
    };
    const t = setInterval(check, 2000);
    return () => clearInterval(t);
  }, [step, id, kind]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const r = await window.api.create(kind, name);
    if (!r.ok) { setError(r.error); return; }
    setId(r.id);
    const l = await window.api.launch(r.id);
    if (!l.ok) setError(l.error);
    setStep('signin');
  };

  const title = kind === 'desktop' ? 'Add a Claude Desktop account' : 'Add a Claude Code account';
  return (
    <Modal title={title} onClose={onClose}>
      <div ref={body}>
        {step === 'name' && (
          <form onSubmit={create}>
            <p>{kind === 'desktop'
              ? 'Creates a separate Claude data folder and opens a fresh Claude window for it. Your Default account is not touched.'
              : 'Creates a separate Claude Code configuration folder and opens a terminal with CLAUDE_CONFIG_DIR pointing at it.'}</p>
            <label className="field"><span>Profile name</span><input className="input" value={name} maxLength={40} required autoFocus placeholder="Work" onChange={(e) => setName(e.target.value)} /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="btn-row"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn--primary">{kind === 'desktop' ? 'Create and open Claude' : 'Create and open terminal'}</button></div>
          </form>
        )}
        {step === 'signin' && kind === 'desktop' && (
          <>
            <p>A new Claude window for <strong>{name}</strong> has opened. Sign in <strong>there</strong> with the emailed code:</p>
            <ol>
              <li>Enter the account's email address and choose <strong>Continue with email</strong>.</li>
              <li>Open the email from Anthropic and copy the login code.</li>
              <li>Paste the code into the {name} window.</li>
            </ol>
            <p><strong>Don't use “Continue with Google” or browser sign-in here.</strong> Those finish through a <code>claude://</code> link, and Windows always hands that link to your Default Claude window, so this profile would never receive it.</p>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="wizard-wait" aria-live="polite"><span className="spinner" aria-hidden="true" />Waiting for sign-in to appear in this profile…</div>
            <div className="btn-row"><button type="button" className="btn" onClick={() => id && void window.api.launch(id)}>Reopen its window</button><button type="button" className="btn" onClick={onClose}>Finish later</button></div>
          </>
        )}
        {step === 'signin' && kind === 'code' && (
          <>
            <p>A terminal opened with <code>CLAUDE_CONFIG_DIR</code> set for <strong>{name}</strong> and started <code>claude</code>. Follow its login prompt (or run <code>/login</code>). Browser sign-in works normally here.</p>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="wizard-wait" aria-live="polite"><span className="spinner" aria-hidden="true" />Waiting for credentials to appear in this profile…</div>
            <div className="btn-row"><button type="button" className="btn" onClick={() => id && void window.api.launch(id)}>Open another terminal</button><button type="button" className="btn" onClick={onClose}>Finish later</button></div>
          </>
        )}
        {step === 'done' && (
          <div className="success">
            <div className="success__ring"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
            <p aria-live="polite"><strong>{name}</strong> is signed in.</p>
            <div className="btn-row"><button type="button" className="btn btn--primary" autoFocus onClick={onClose}>Done</button></div>
          </div>
        )}
      </div>
    </Modal>
  );
}
