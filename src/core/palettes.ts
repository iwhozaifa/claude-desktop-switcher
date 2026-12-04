// Colour tokens only: no artwork. `text` doubles as the solid fill for buttons and the focus ring;
// `on` is the text colour placed on that fill. Values are checked by tests/core/contrast.test.ts.
export interface ThemeTokens { text: string; on: string }
export interface Palette { id: string; name: string; accent: string; alt?: string; dark: ThemeTokens; light: ThemeTokens }

const INK = '#16161d';
const WHITE = '#fbfaf7';

export const PALETTES: readonly Palette[] = [
  { id: 'asta', name: 'Asta', accent: '#E5333C', dark: { text: '#F58A90', on: INK }, light: { text: '#B11A23', on: WHITE } },
  { id: 'yuno', name: 'Yuno', accent: '#2E9BF0', alt: '#F2C14E', dark: { text: '#7CC0F7', on: INK }, light: { text: '#165F9C', on: WHITE } },
  { id: 'yami', name: 'Yami', accent: '#8B5CF6', dark: { text: '#B9A2FB', on: INK }, light: { text: '#6125D0', on: WHITE } },
  { id: 'megicula', name: 'Megicula', accent: '#E03FA0', dark: { text: '#F08CC8', on: INK }, light: { text: '#A1166B', on: WHITE } },
  { id: 'zenon', name: 'Zenon', accent: '#14B8A6', alt: '#EDE8DC', dark: { text: '#4FDCC9', on: INK }, light: { text: '#0B6A62', on: WHITE } },
  { id: 'luck', name: 'Luck', accent: '#FACC15', dark: { text: '#FAD34A', on: INK }, light: { text: '#7A5E00', on: WHITE } },
  { id: 'charmy', name: 'Charmy', accent: '#34D399', dark: { text: '#5EE0AE', on: INK }, light: { text: '#046C4E', on: WHITE } },
  { id: 'nacht', name: 'Nacht', accent: '#94A3B8', dark: { text: '#B4C0D0', on: INK }, light: { text: '#45526A', on: WHITE } },
  { id: 'vanica', name: 'Vanica', accent: '#FB7185', dark: { text: '#FD95A4', on: INK }, light: { text: '#B0123A', on: WHITE } },
  { id: 'mimosa', name: 'Mimosa', accent: '#F472B6', dark: { text: '#F79BCB', on: INK }, light: { text: '#B0175A', on: WHITE } },
];

export const PALETTE_IDS = PALETTES.map((p) => p.id);

export type Rgba = readonly [number, number, number, number];
export interface ThemeSurfaces { windowTint: Rgba; card: Rgba; text: string; muted: string }

/**
 * Glass layers: wallpaper → windowTint (over acrylic) → card. The tints are opaque enough that text
 * passes AA over a pure white or pure black wallpaper (worst cases; see contrast.test.ts).
 */
export const THEMES: Record<'dark' | 'light', ThemeSurfaces> = {
  dark: { windowTint: [15, 16, 22, 0.86], card: [255, 255, 255, 0.045], text: '#f1f0ec', muted: '#a9a8b3' },
  light: { windowTint: [246, 244, 239, 0.86], card: [255, 255, 255, 0.55], text: '#18171c', muted: '#55535d' },
};

export function paletteById(id: string): Palette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0]!;
}

/** First palette no profile uses yet, in spec order; cycles once all ten are taken. */
export function nextPaletteId(used: readonly string[]): string {
  const free = PALETTES.find((p) => !used.includes(p.id));
  return (free ?? PALETTES[used.length % PALETTES.length]!).id;
}
