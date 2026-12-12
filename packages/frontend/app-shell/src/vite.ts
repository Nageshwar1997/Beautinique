// The app's Vite build: `import { themeBoot } from '@beautinique/frontend-app-shell/vite'`.
import { THEME_BOOT_SCRIPT, THEME_BOOT_SCRIPT_HASH } from './theme-boot.ts';

export { THEME_BOOT_SCRIPT, THEME_BOOT_SCRIPT_HASH };

/** The part of a Vite plugin this one uses; Vite reads it as its own `Plugin`. */
export interface ThemeBootPlugin {
  name: string;
  transformIndexHtml: {
    order: 'pre';
    handler: () => { tag: 'script'; children: string; injectTo: 'head-prepend' }[];
  };
}

/**
 * Puts the theme script first in <head>, inline, so it runs before the CSS draws. The app's CSP
 * allows it with `THEME_BOOT_SCRIPT_HASH` (SR-005).
 */
export function themeBoot(): ThemeBootPlugin {
  return {
    name: 'beautinique-theme-boot',
    transformIndexHtml: {
      order: 'pre',
      handler: () => [{ tag: 'script', children: THEME_BOOT_SCRIPT, injectTo: 'head-prepend' }],
    },
  };
}
