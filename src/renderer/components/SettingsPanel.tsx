import { useEffect, useState } from 'react';
import type { HealthItem, Settings } from '../../ipc-types';
import { Modal } from './Dialogs';

export function SettingsPanel({ onClose, notify }: { onClose: () => void; notify: (msg: string) => void }) {
  const [s, setS] = useState<Settings | null>(null);
  const [health, setHealth] = useState<HealthItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cli, setCli] = useState('');

  useEffect(() => {
    void window.api.getSettings().then((v) => { setS(v); setCli(v.claudeCliPath ?? ''); });
    void window.api.health().then(setHealth);
  }, []);

  const save = async (patch: Partial<Settings>) => {
    const r = await window.api.updateSettings(patch);
    if (!r.ok) { setError(r.error); return; }
    setError(null);
    setS((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  if (!s) return null;
  return (
    <Modal title="Settings" onClose={onClose} className="sheet">
      <label className="field"><span>Theme</span>
        <select className="select" value={s.theme} onChange={(e) => void save({ theme: e.target.value as Settings['theme'] })}>
          <option value="system">Match Windows</option><option value="dark">Dark</option><option value="light">Light</option>
        </select>
      </label>
      <label className="field"><span>“Expiring soon” threshold (hours)</span>
        <input className="input" type="number" min={1} max={336} value={s.expiringSoonHours} onChange={(e) => { const v = Number(e.target.value); if (v >= 1 && v <= 336) void save({ expiringSoonHours: v }); }} />
      </label>
      <label className="field"><span>Check running profiles every</span>
        <select className="select" value={s.pollIntervalMs} onChange={(e) => void save({ pollIntervalMs: Number(e.target.value) })}>
          {[1000, 2000, 5000, 10000].map((ms) => <option key={ms} value={ms}>{ms / 1000} s</option>)}
        </select>
      </label>
      <label className="field"><span>Terminal for Claude Code</span>
        <select className="select" value={s.terminal} onChange={(e) => void save({ terminal: e.target.value as Settings['terminal'] })}>
          <option value="wt">Windows Terminal (falls back to PowerShell)</option><option value="powershell">PowerShell window</option>
        </select>
      </label>
      <label className="field"><span>Claude Code CLI path</span>
        <input className="input" value={cli} placeholder="Found on PATH" onChange={(e) => setCli(e.target.value)} onBlur={() => void save({ claudeCliPath: cli.trim() === '' ? null : cli.trim() })} />
        <small>Leave empty to use <code>claude</code> from PATH. Must be an absolute path.</small>
      </label>
      <label className="field"><span>New shortcuts go to</span>
        <select className="select" value={s.shortcutLocation} onChange={(e) => void save({ shortcutLocation: e.target.value as Settings['shortcutLocation'] })}>
          <option value="desktop">Desktop</option><option value="startMenu">Start menu</option><option value="both">Both</option>
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={s.usageEnabled} onChange={(e) => void save({ usageEnabled: e.target.checked })} />
        Show plan usage on Desktop cards (read from Claude's local history file; no network)
      </label>
      {error && <p className="error" role="alert">{error}</p>}

      <h2>Shared state</h2>
      <p>Managed profiles share one MCP configuration and one Cowork VM in <code>ClaudeProfiles\_shared</code>. Your Default account keeps its own.</p>
      <div className="btn-row" style={{ justifyContent: 'flex-start', marginTop: 0, marginBottom: 'var(--space-5)' }}>
        <button type="button" className="btn" onClick={async () => { const r = await window.api.seedMcpFromDefault(); notify(r.ok ? 'MCP servers copied from Default' : r.error); }}>Copy MCP servers from Default</button>
        <button type="button" className="btn" onClick={async () => { const r = await window.api.repairLinks(); notify(r.ok ? `Repaired ${r.repaired} link(s)` : r.error); void window.api.health().then(setHealth); }}>Repair links</button>
      </div>

      <h2>Health</h2>
      <ul className="health-list">{health.map((h) => <li key={h.id} data-level={h.level}>{h.message}</li>)}</ul>
      <div className="btn-row"><button type="button" className="btn btn--primary" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
