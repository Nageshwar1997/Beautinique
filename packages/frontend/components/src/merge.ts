// Joining and merging Tailwind classes (D-498, Q-445): tailwind-variants' lite entry for the variants
// and slots, tailwind-merge for the conflicts, one engine. The merge knows the design system's own
// names from the tokens of `frontend-styles` (DS-4.10), so `z-dropdown` against `z-modal` or
// `duration-fast` against `duration-slow` keeps the later one, as `px-2` against `px-4` does.
import {
  CONTAINERS,
  DURATIONS,
  EASINGS,
  LAYERS,
  SEMANTIC_TOKENS,
} from '@beautinique/frontend-styles';
import { extendTailwindMerge } from 'tailwind-merge';
import { createCN, createTV } from 'tailwind-variants/lite';

/**
 * The color names of the themes, and the keywords Tailwind always has. A few tokens are no color
 * utility (`shadow-color`, the gradient stops); as names here they match nothing and change nothing.
 */
const COLORS = [...SEMANTIC_TOKENS, 'transparent', 'current', 'inherit'];

/**
 * tailwind-merge's knowledge of the tokens. Sizes named like t-shirts (`text-xs` to `text-7xl`,
 * `rounded-xs` to `rounded-2xl`, `shadow-xs` to `shadow-xl`) it knows already.
 */
export const MERGE_CONFIG = {
  override: {
    theme: { color: COLORS },
  },
  extend: {
    theme: {
      container: Object.keys(CONTAINERS),
      ease: Object.keys(EASINGS),
      animate: ['shimmer'],
      shadow: ['focus'],
      'inset-shadow': ['highlight'],
    },
    classGroups: {
      z: [{ z: Object.keys(LAYERS) }],
      duration: [{ duration: Object.keys(DURATIONS) }],
      px: [{ px: ['gutter'] }],
      py: [{ py: ['section'] }],
      // The styles package's own utilities: each sets more than one property, so each is a group.
      'focus-ring': ['focus-ring', 'focus-ring-inverse'],
      'bg-brand-gradient': ['bg-brand-gradient'],
      'text-brand-gradient': ['text-brand-gradient'],
      'bg-sheen': ['bg-sheen'],
    },
    conflictingClassGroups: {
      'focus-ring': ['outline-style', 'outline-w', 'outline-color', 'outline-offset'],
      'outline-style': ['focus-ring'],
      'outline-w': ['focus-ring'],
      'outline-color': ['focus-ring'],
      'text-brand-gradient': ['text-color'],
      'text-color': ['text-brand-gradient'],
    },
  },
} as const;

const twMerge = extendTailwindMerge<
  'focus-ring' | 'bg-brand-gradient' | 'text-brand-gradient' | 'bg-sheen'
>(MERGE_CONFIG);

/**
 * Joins class names and resolves their conflicts: the later class of a conflict wins, every other
 * class stays (RULES CR-31). Falsy values are skipped.
 */
export const cn = createCN({ twMerge });

/** `tv` with the same merge: variants, slots and compound variants of a component. */
export const tv = createTV({ twMerge });
