import type { CSSProperties } from 'react';

/**
 * Named tones for categories, accounts and avatars. Stored data keeps the *name*; the actual
 * color comes from here so themes can evolve without migrating data.
 */
export const TONES: Record<string, string> = {
  slate: 'oklch(0.6 0.03 260)',
  red: 'oklch(0.63 0.21 25)',
  orange: 'oklch(0.7 0.18 50)',
  amber: 'oklch(0.76 0.16 75)',
  lime: 'oklch(0.75 0.18 130)',
  green: 'oklch(0.68 0.17 150)',
  emerald: 'oklch(0.66 0.15 163)',
  teal: 'oklch(0.67 0.12 185)',
  cyan: 'oklch(0.7 0.13 210)',
  sky: 'oklch(0.66 0.14 235)',
  blue: 'oklch(0.6 0.18 255)',
  indigo: 'oklch(0.56 0.2 277)',
  violet: 'oklch(0.58 0.22 295)',
  purple: 'oklch(0.6 0.22 310)',
  fuchsia: 'oklch(0.64 0.24 325)',
  pink: 'oklch(0.66 0.2 350)',
  rose: 'oklch(0.63 0.2 12)',
};

export const TONE_NAMES = Object.keys(TONES);

export function toneColor(name: string | null | undefined): string {
  return (name && TONES[name]) || TONES.slate || 'gray';
}

/** Style object for the `.tone` / `.tone-solid` utilities. */
export function toneStyle(name: string | null | undefined): CSSProperties {
  return { '--tone': toneColor(name) } as CSSProperties;
}
