// What every app shares about where it lives (D-480, D-481, D-505): no React here, so the Vite
// config of an app and the repository's Vercel template read it too.

/** Live's gateway on Render (`bq-live`, whose name never changes, D-481): `/wake` and `/api`. */
export const LIVE_GATEWAY_ORIGIN = 'https://bq-live.onrender.com';

/** The laptop's gateway (`GATEWAY_PORT` of DEVELOPMENT and TEST). */
export const LAPTOP_GATEWAY_ORIGIN = 'http://127.0.0.1:8000';

/** Where a security problem is reported: `security.txt`'s `Contact` and the Help page (D-505). */
export const SECURITY_REPORT_URL =
  'https://github.com/Nageshwar1997/Beautinique/security/advisories/new';

/** The file every app serves (RFC 9116, SR-103), as a path of the app. */
export const SECURITY_TXT_PATH = '/.well-known/security.txt';
