// The one provider an app puts around its pages (D-498): motion's lazy features, the app family's
// motion preset (DS-4.11, D-473), reduced motion (DS-4.12) and the router's links for react-aria.
import {
  MOTION_PRESETS,
  REDUCED_MOTION,
  type MotionFamily,
  type MotionPreset,
} from '@beautinique/frontend-styles';
import { LazyMotion, MotionConfig } from 'motion/react';
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { RouterProvider } from 'react-aria-components';

import { loadMotion } from './motion-load.ts';

/** Motion's animation features, in a chunk of their own that loads with the first animation. */
const loadFeatures = () =>
  loadMotion(() => import('./motion-features.ts').then((module) => module.default));

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/** The media query, where the browser has one (a test's DOM may not). */
function reduceQuery(): MediaQueryList | undefined {
  return typeof window.matchMedia === 'function' ? window.matchMedia(REDUCE_QUERY) : undefined;
}

function subscribeReducedMotion(onChange: () => void): () => void {
  const media = reduceQuery();
  media?.addEventListener('change', onChange);
  // `<html data-motion="reduce">` is the same wish, from a switch on the page (D-475).
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-motion'],
  });
  return () => {
    media?.removeEventListener('change', onChange);
    observer.disconnect();
  };
}

function readReducedMotion(): boolean {
  return reduceQuery()?.matches === true || document.documentElement.dataset.motion === 'reduce';
}

/** Whether the person asked for less motion: their system, or `<html data-motion="reduce">`. */
export function useReducedMotionWish(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, readReducedMotion, () => false);
}

const PresetContext = createContext<MotionPreset>(MOTION_PRESETS.staff);

/**
 * The motion preset of the app's family, or the still one when the person asked for less motion.
 * Every animation of the components takes its timing from here.
 */
export function useMotionPreset(): MotionPreset {
  return useContext(PresetContext);
}

export interface UiProviderProps {
  /** The app's family (DESIGN §5): how much the components move. */
  motion: MotionFamily;
  /**
   * The router's `navigate`, so react-aria's links and menu items move inside the app. Left out, a
   * link loads its page.
   */
  navigate?: (path: string) => void;
  /** The router's `useHref`, for links under a base path. */
  useHref?: (href: string) => string;
  children: ReactNode;
}

/**
 * Put once around the app. Components animate with `motion`'s light `m` components, so the
 * provider loads the features once, in their own chunk (`strict`: a full `motion.div` would bring
 * them into the main bundle).
 */
export function UiProvider({ motion, navigate, useHref, children }: UiProviderProps) {
  const reduced = useReducedMotionWish();
  const preset = reduced ? REDUCED_MOTION : MOTION_PRESETS[motion];
  const content = (
    <PresetContext value={preset}>
      <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
        <LazyMotion features={loadFeatures} strict>
          {children}
        </LazyMotion>
      </MotionConfig>
    </PresetContext>
  );
  if (!navigate) return content;
  return (
    <RouterProvider navigate={navigate} {...(useHref ? { useHref } : {})}>
      {content}
    </RouterProvider>
  );
}
