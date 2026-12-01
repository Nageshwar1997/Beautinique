// The credit of every icon set this package copies from (D-350, D-436, COMPLIANCE CL-125): shown
// by `IconCredits` on each app's Credits page (DESIGN DS-6.15) and written to
// THIRD_PARTY_NOTICES.md by the copy script. A test checks each one against the set's own
// `info.json` from Iconify.

/** The only licenses an icon may come under (D-350): no GPL, no non-commercial, none without one. */
export const ALLOWED_LICENSES = ['CC-BY-4.0', 'MIT', 'ISC', 'Apache-2.0', 'CC0-1.0'] as const;
export type AllowedLicense = (typeof ALLOWED_LICENSES)[number];

export interface IconSetCredit {
  /** The Iconify prefix, as in `solar:close-linear`. */
  prefix: string;
  name: string;
  author: { name: string; url: string };
  license: { title: string; spdx: AllowedLicense; url: string };
  /** What this package changed in the set's icons; CC BY 4.0 asks for it. */
  changes: string;
  /** The set's full license notice, word for word. */
  notice: string;
}

const SOLAR_NOTICE = `Solar icon set by 480 Design (https://www.figma.com/community/file/1166831539721848736).

Licensed under the Creative Commons Attribution 4.0 International License (CC BY 4.0): https://creativecommons.org/licenses/by/4.0/

The icons are provided as is, without warranties of any kind.`;

// The LICENSE file of github.com/lucide-icons/lucide (commit e715245, 2026-03-20), word for word.
const LUCIDE_NOTICE = `ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

export const ICON_SETS: readonly IconSetCredit[] = [
  {
    prefix: 'solar',
    name: 'Solar',
    author: { name: '480 Design', url: 'https://www.figma.com/community/file/1166831539721848736' },
    license: {
      title: 'CC BY 4.0',
      spdx: 'CC-BY-4.0',
      url: 'https://creativecommons.org/licenses/by/4.0/',
    },
    changes: 'Converted to React components that draw in the current text color.',
    notice: SOLAR_NOTICE,
  },
  {
    prefix: 'lucide',
    name: 'Lucide',
    author: { name: 'Lucide Contributors', url: 'https://github.com/lucide-icons/lucide' },
    license: {
      title: 'ISC',
      spdx: 'ISC',
      url: 'https://github.com/lucide-icons/lucide/blob/main/LICENSE',
    },
    changes:
      'Converted to React components that draw in the current text color, with a 1.5 px stroke instead of 2 px to match Solar.',
    notice: LUCIDE_NOTICE,
  },
];
