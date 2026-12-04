import { describe, expect, it } from 'vitest';
import { PALETTES, THEMES, type Rgba } from '../../src/core/palettes';

type Rgb = [number, number, number];
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const over = (top: Rgba, under: Rgb): Rgb => [0, 1, 2].map((i) => top[i]! * top[3] + under[i]! * (1 - top[3])) as Rgb;
const lum = ([r, g, b]: Rgb): number => {
  const c = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
const ratio = (a: Rgb, b: Rgb): number => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number]; return (x + 0.05) / (y + 0.05); };

const WALLPAPERS: Rgb[] = [[255, 255, 255], [0, 0, 0]];

describe.each(['dark', 'light'] as const)('%s theme contrast on glass (worst-case wallpaper)', (theme) => {
  const t = THEMES[theme];
  const cards = WALLPAPERS.map((w) => over(t.card, over(t.windowTint, w)));

  it('body and muted text pass AA (4.5:1)', () => {
    for (const card of cards) {
      expect(ratio(hex(t.text), card)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(hex(t.muted), card)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(PALETTES.map((p) => [p.name, p] as const))('%s accent text passes AA and on-accent passes on its fill', (_n, p) => {
    const tokens = p[theme];
    for (const card of cards) expect(ratio(hex(tokens.text), card)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(hex(tokens.on), hex(tokens.text))).toBeGreaterThanOrEqual(4.5);
  });
});
