import { paletteById, THEMES, type Rgba } from '../core/palettes';

const rgba = ([r, g, b, a]: Rgba): string => `rgb(${r} ${g} ${b} / ${a})`;

/** THEMES is the single source the contrast test checks; CSS reads it through these variables. */
export function applyThemeVars(): void {
  const s = document.documentElement.style;
  for (const theme of ['dark', 'light'] as const) {
    const t = THEMES[theme];
    s.setProperty(`--tint-${theme}`, rgba(t.windowTint));
    s.setProperty(`--tint-solid-${theme}`, rgba([t.windowTint[0], t.windowTint[1], t.windowTint[2], 1]));
    s.setProperty(`--card-${theme}`, rgba(t.card));
    s.setProperty(`--fg-${theme}`, t.text);
    s.setProperty(`--muted-${theme}`, t.muted);
  }
}

/** Per-card accent variables; CSS picks the dark or light pair by colour scheme. */
export function paletteVars(paletteId: string | null): Record<string, string> {
  if (!paletteId) return {};
  const p = paletteById(paletteId);
  return {
    '--accent': p.accent,
    '--accent-alt': p.alt ?? p.accent,
    '--acc-text-dark': p.dark.text, '--acc-on-dark': p.dark.on,
    '--acc-text-light': p.light.text, '--acc-on-light': p.light.on,
  };
}
