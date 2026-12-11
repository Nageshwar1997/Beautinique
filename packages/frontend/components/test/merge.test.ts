import {
  CONTAINERS,
  DURATIONS,
  EASINGS,
  LAYERS,
  SEMANTIC_TOKENS,
} from '@beautinique/frontend-styles';
import { describe, expect, it } from 'vitest';

import { cn, tv } from '../src/merge.ts';

/** Every pair of a scale's names: the later one must win. */
function expectLaterWins(prefix: string, names: readonly string[]) {
  for (const first of names) {
    for (const second of names) {
      if (first === second) continue;
      expect(cn(`${prefix}-${first}`, `${prefix}-${second}`)).toBe(`${prefix}-${second}`);
    }
  }
}

describe('cn: the tokens of frontend-styles (D-498, Q-445)', () => {
  it('keeps the later of two layers, durations, easings and containers', () => {
    expectLaterWins('z', Object.keys(LAYERS));
    expectLaterWins('duration', Object.keys(DURATIONS));
    expectLaterWins('ease', Object.keys(EASINGS));
    expectLaterWins('max-w', Object.keys(CONTAINERS));
  });

  it('knows every theme color for text, background, border and outline', () => {
    for (const token of SEMANTIC_TOKENS) {
      expect(cn('text-foreground', `text-${token}`)).toBe(`text-${token}`);
      expect(cn(`bg-${token}`, 'bg-surface')).toBe('bg-surface');
      expect(cn(`border-${token}`, 'border-border')).toBe('border-border');
      expect(cn(`outline-${token}`, 'outline-focus-ring')).toBe('outline-focus-ring');
    }
    // An opacity step is still the same color utility.
    expect(cn('bg-brand/12', 'bg-surface')).toBe('bg-surface');
  });

  it('tells a text color from a text size, and a color from an image', () => {
    expect(cn('text-foreground', 'text-sm')).toBe('text-foreground text-sm');
    expect(cn('text-sm', 'text-lg')).toBe('text-lg');
    expect(cn('bg-surface', 'bg-brand-gradient')).toBe('bg-surface bg-brand-gradient');
    expect(cn('shadow-lg', 'shadow-brand')).toBe('shadow-lg shadow-brand');
  });

  it('knows the gutter, the section space, the focus shadow and the shimmer', () => {
    expect(cn('px-4', 'px-gutter')).toBe('px-gutter');
    expect(cn('px-gutter', 'px-4')).toBe('px-4');
    expect(cn('py-2', 'py-section')).toBe('py-section');
    expect(cn('shadow-sm', 'shadow-focus')).toBe('shadow-focus');
    expect(cn('animate-spin', 'animate-shimmer')).toBe('animate-shimmer');
  });

  it('lets the focus ring and an outline replace each other (CR-32)', () => {
    expect(cn('outline-none', 'focus-ring')).toBe('focus-ring');
    expect(cn('focus-ring', 'outline-none')).toBe('outline-none');
    expect(cn('focus-ring', 'focus-ring-inverse')).toBe('focus-ring-inverse');
    expect(cn('data-focus-visible:focus-ring', 'focus-ring')).toBe(
      'data-focus-visible:focus-ring focus-ring',
    );
  });

  it('lets the brand gradient text and a text color replace each other', () => {
    expect(cn('text-foreground', 'text-brand-gradient')).toBe('text-brand-gradient');
    expect(cn('text-brand-gradient', 'text-foreground')).toBe('text-foreground');
  });

  it('skips empty values', () => {
    expect(cn('px-4', false, undefined, null, '', 'py-2')).toBe('px-4 py-2');
  });
});

describe('tv', () => {
  it('merges an outside class over a variant, keeping the rest (CR-31)', () => {
    const box = tv({
      base: 'rounded-md px-4 text-foreground',
      variants: { tone: { brand: 'bg-brand', muted: 'bg-surface-muted' } },
    });
    expect(box({ tone: 'brand', className: 'bg-surface z-modal' })).toBe(
      'rounded-md px-4 text-foreground bg-surface z-modal',
    );
  });
});
