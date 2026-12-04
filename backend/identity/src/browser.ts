// The browser that asked for a code, as its email names it ("Chrome on Windows", D-419): a few
// plain words, never the User-Agent itself, so nothing a mail app would make a link reaches it.

const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/\bEdgA?\//, 'Edge'],
  [/\b(?:OPR|Opera)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\bFirefox\/|\bFxiOS\//, 'Firefox'],
  [/\bCriOS\/|\bChrome\//, 'Chrome'],
  [/\bVersion\/[\d.]+.*\bSafari\//, 'Safari'],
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
  const text = userAgent ?? '';
  const browser = nameOf(BROWSERS, text) ?? 'A browser';
  const system = nameOf(SYSTEMS, text);
  return system === undefined ? browser : `${browser} on ${system}`;
}
