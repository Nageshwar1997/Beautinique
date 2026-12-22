// A browser in a few plain words ("Chrome on Windows"), as an email of a code (D-419), "My devices"
// and the alert devices (D-535) name it: never the User-Agent itself, so nothing that a mail app
// would make a link, and nothing the caller wrote, reaches them.

/** The name of a browser that the header does not tell. */
export const NO_BROWSER = 'A browser';

const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/\bEdgA?\//, 'Edge'],
  [/\b(?:OPR|Opera)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\bFirefox\/|\bFxiOS\//, 'Firefox'],
  [/\bCriOS\/|\bChrome\//, 'Chrome'],
  [/\bVersion\/\d.*\bSafari\//, 'Safari'],
];

const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/\bWindows\b/, 'Windows'],
  [/\bAndroid\b/, 'Android'],
  [/\biPhone\b|\biPad\b|\biPod\b/, 'iOS'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bMac OS X\b|\bMacintosh\b/, 'Mac'],
  [/\bLinux\b/, 'Linux'],
];

const nameOf = (table: typeof BROWSERS, text: string): string | undefined =>
  table.find(([pattern]) => pattern.test(text))?.[1];

/** "Chrome on Windows", "Safari on iOS", "A browser on Linux" or "A browser". */
export function browserOf(userAgent: string | null): string {
  // No header reads as "null", which names nothing.
  const text = String(userAgent);
  const browser = nameOf(BROWSERS, text) ?? NO_BROWSER;
  const system = nameOf(SYSTEMS, text);
  return system === undefined ? browser : `${browser} on ${system}`;
}
