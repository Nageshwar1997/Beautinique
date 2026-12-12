// The theme before the first paint (D-503): a saved pick goes on <html> before the CSS draws, so
// a dark pick never flashes light. With no pick there is no attribute, and the CSS follows the
// system, as `ThemeToggle` of `frontend-components` does. Same key: `bq-theme`.

/**
 * The script, inline in the page's <head>. Static hosting cannot make a nonce, so the CSP allows it
 * by its hash alone (SR-005). Change it and the hash changes: a test keeps them together.
 */
export const THEME_BOOT_SCRIPT =
  "(function(){try{var t=localStorage.getItem('bq-theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t)}catch(e){}})()";

/** For the app's CSP: `script-src 'self' '<hash>'`. */
export const THEME_BOOT_SCRIPT_HASH = 'sha256-sbgM4phXHk5wojLrOUA5BeS2R99z+ehEmt/QaQdleVk=';
