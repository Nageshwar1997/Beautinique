// Pictures as SVG text, in the theme's colours. Every part is a pure function of its input, drawn
// around its own (0, 0): place it with `at`. Something two films could use belongs here.
import { clamp, mix } from './motion.js';

export const C = {
  white: '#FFFFFF',
  ivory: '#FDF8F5',
  border: '#F0E1D7',
  line: '#E9D8CF',
  blush: '#FFE5EA',
  pink: '#FFE4F3',
  rose: '#D6336C',
  berry: '#B11B54',
  plum: '#792B5E',
  gold: '#B88931',
};

const gradient = (id, stops, direction = 'x2="1" y2="1"') =>
  `<linearGradient id="${id}" ${direction}>${stops.map(([at, colour]) => `<stop offset="${at}" stop-color="${colour}"/>`).join('')}</linearGradient>`;
// Fades out like real light, so no edge shows where the glow ends.
const glow = (id, colour, strength) =>
  `<radialGradient id="${id}">${[1, 0.8, 0.5, 0.23, 0.07, 0].map((part, i) => `<stop offset="${i / 5}" stop-color="${colour}" stop-opacity="${part * strength}"/>`).join('')}</radialGradient>`;
const shadow = (id, ...layers) =>
  `<filter id="${id}" x="-40%" y="-40%" width="180%" height="200%">${layers.map(([y, blur, strength]) => `<feDropShadow dx="0" dy="${y}" stdDeviation="${blur}" flood-color="#792B5E" flood-opacity="${strength}"/>`).join('')}</filter>`;

/** Fills: url(#rose), url(#plum), url(#gold), url(#blush); across a tube: url(#gold-tube). */
export const DEFS = `<svg width="0" height="0"><defs>
${gradient('rose', [
  [0, '#E8608F'],
  [0.5, '#D6336C'],
  [1, '#B11B54'],
])}
${gradient(
  'rose-wide',
  [
    [0, '#E8608F'],
    [0.5, '#D6336C'],
    [1, '#A2235F'],
  ],
  'gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="840" y2="600"',
)}
${gradient('plum', [
  [0, '#9A4A7E'],
  [0.55, '#792B5E'],
  [1, '#571C43'],
])}
${gradient('gold', [
  [0, '#EBD3A0'],
  [0.45, '#C99B45'],
  [1, '#A87A28'],
])}
${gradient(
  'gold-tube',
  [
    [0, '#A87A28'],
    [0.28, '#F0DBAC'],
    [0.5, '#CFA24E'],
    [1, '#8F661F'],
  ],
  'x2="1" y2="0"',
)}
${gradient(
  'plum-tube',
  [
    [0, '#571C43'],
    [0.3, '#A85B8D'],
    [0.55, '#792B5E'],
    [1, '#45152F'],
  ],
  'x2="1" y2="0"',
)}
${gradient('blush', [
  [0, '#FFF1F4'],
  [1, '#FFDCE4'],
])}
${gradient(
  'page-left',
  [
    [0, '#FFFFFF'],
    [0.82, '#FFFDFB'],
    [1, '#F3E6DE'],
  ],
  'x2="1" y2="0"',
)}
${gradient(
  'page-right',
  [
    [0, '#F3E6DE'],
    [0.16, '#FFFDFB'],
    [1, '#FFFFFF'],
  ],
  'x2="1" y2="0"',
)}
${glow('glow', '#FFC9D6', 0.75)}
${glow('glow-gold', '#F6DDA4', 0.9)}
${shadow('card', [3, 3, 0.05], [20, 22, 0.12])}
${shadow('small', [2, 2, 0.08], [8, 9, 0.14])}
<filter id="blur" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="12"/></filter>
</defs></svg>`;

const n = (value) => Number(value.toFixed(3));

/** Puts a picture at (x, y); it turns and grows around its own (0, 0). */
export const at = (x, y, picture, { scale = 1, rotate = 0, opacity = 1 } = {}) =>
  opacity <= 0
    ? ''
    : `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rotate)}) scale(${n(scale)})" opacity="${n(opacity)}">${picture}</g>`;

/** White rounded card. Shadow: 'card' (large), 'small' or '' (none). */
export const card = (
  w,
  h,
  { r = 34, fill = C.white, border = C.border, thick = 2, lift = 'card' } = {},
) =>
  `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${border}" stroke-width="${thick}"${lift && ` filter="url(#${lift})"`}/>`;

/** A line that draws itself: `p` is how much of it is there, 0 to 1. No gradient on a straight line. */
export const drawn = (path, p, { colour = C.rose, width = 12 } = {}) =>
  p <= 0
    ? ''
    : `<path d="${path}" pathLength="1" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${n(clamp(p))} 2"/>`;

const ruler = document.createElementNS('http://www.w3.org/2000/svg', 'path');
/** The point at `p` (0 to 1) of a path: where a pen drawing it is. */
export function along(path, p) {
  ruler.setAttribute('d', path);
  return ruler.getPointAtLength(ruler.getTotalLength() * clamp(p));
}

/** Round rose tick; `p` 0 to 1 brings it in and draws the mark. */
export const tick = (p, r = 26) =>
  at(
    0,
    0,
    `<circle r="${r}" fill="url(#rose)" filter="url(#small)"/>${drawn(`M${-r * 0.42} ${r * 0.04}L${-r * 0.1} ${r * 0.36}L${r * 0.46} ${-r * 0.32}`, clamp(p * 1.8 - 0.8), { colour: C.white, width: r * 0.22 })}`,
    { scale: mix(0.5, 1, clamp(p * 1.6)), opacity: clamp(p * 2.5) },
  );

/** Gold pen, nib at (0, 0), body upwards; `height` is how far it is above the paper, 0 to 1. */
export function pen(height = 0) {
  const outline = 'M0 0L-13 -44Q-19 -58 -19 -74V-352Q-19 -372 0 -372T19 -352V-74Q19 -58 13 -44Z';
  return `<path d="${outline}" transform="translate(${mix(7, 46, height)} ${mix(8, 60, height)})" fill="${C.plum}" opacity="${mix(0.2, 0.1, height)}" filter="url(#blur)"/>
<path d="M0 0L-13 -44H13Z" fill="#F4E6C8"/><path d="M0 0L-13 -44H-2Z" fill="#E2C58B"/><path d="M0 -2V-30" stroke="#8F661F" stroke-width="1.6"/><circle cy="-31" r="2.8" fill="#8F661F"/>
<path d="M-13 -44Q-19 -58 -19 -74V-150H19V-74Q19 -58 13 -44Z" fill="url(#gold-tube)"/>
<rect x="-20" y="-160" width="40" height="13" rx="4" fill="url(#plum-tube)"/>
<path d="M-19 -160V-352Q-19 -372 0 -372T19 -352V-160Z" fill="url(#gold-tube)"/>
<rect x="-19" y="-344" width="38" height="7" fill="url(#plum-tube)"/><rect x="8" y="-338" width="9" height="112" rx="4.5" fill="#F3E0B5" stroke="#A87A28"/>`;
}

/** Magnifying glass around its lens; `inside` is drawn 1.45 times larger behind the glass. */
export const LENS = 112;
export const magnifier = (x, y, inside) =>
  `<clipPath id="lens"><circle cx="${n(x)}" cy="${n(y)}" r="${LENS}"/></clipPath>
<circle cx="${n(x + 10)}" cy="${n(y + 26)}" r="${LENS + 8}" fill="${C.plum}" opacity=".16" filter="url(#blur)"/>
<g clip-path="url(#lens)"><circle cx="${n(x)}" cy="${n(y)}" r="${LENS}" fill="#FFFDFC"/><g transform="translate(${n(x)} ${n(y)}) scale(1.45) translate(${n(-x)} ${n(-y)})">${inside}</g></g>
${at(
  x,
  y,
  `<g transform="rotate(-45)"><rect x="-13" y="${LENS + 4}" width="26" height="34" fill="url(#gold-tube)"/><rect x="-19" y="${LENS + 34}" width="38" height="168" rx="19" fill="url(#plum-tube)"/></g>
<circle r="${LENS}" fill="${C.pink}" opacity=".22"/><circle r="${LENS + 5}" fill="none" stroke="url(#gold)" stroke-width="16"/><circle r="${LENS - 4}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2"/>
<path d="M-74 -34A82 82 0 0 1 -28 -77" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round" opacity=".9"/>`,
)}`;

/** Gold seal with a soft scalloped edge and a tick. */
export function seal(r = 74) {
  const points = 14;
  const edge = Array.from({ length: 141 }, (_, i) => {
    const angle = (i / 140) * Math.PI * 2;
    const reach = r * (1 + 0.045 * Math.cos(angle * points));
    return `${n(Math.cos(angle) * reach)} ${n(Math.sin(angle) * reach)}`;
  });
  return `<path d="M${edge.join('L')}Z" fill="url(#gold)" filter="url(#small)"/><circle r="${r * 0.76}" fill="none" stroke="#8F661F" stroke-opacity=".45" stroke-width="3"/><circle cy="1.5" r="${r * 0.76}" fill="none" stroke="#FFF3D6" stroke-opacity=".8" stroke-width="1.5"/>
<path d="M${-r * 0.3} ${r * 0.03}L${-r * 0.07} ${r * 0.26}L${r * 0.33} ${-r * 0.23}" fill="none" stroke="#FFF7E6" stroke-width="${r * 0.13}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/** Hanging ribbon with a notched end: from (0, 0) down to `length`; `sway` bends its middle. */
export const ribbon = (length, { width = 30, sway = 0 } = {}) =>
  length <= 1
    ? ''
    : `<path d="M${-width / 2} 0Q${n(-width / 2 + sway)} ${n(length / 2)} ${-width / 2} ${n(length)}L0 ${n(length - width * 0.6)}L${width / 2} ${n(length)}Q${n(width / 2 + sway)} ${n(length / 2)} ${width / 2} 0Z" fill="url(#rose)" filter="url(#small)"/>`;

const APP_ICONS = {
  bag: 'M5 8h14l1 12H4zM9 8V6a3 3 0 0 1 6 0v2',
  heart: 'M12 20C5 15 3 11.5 3 8.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 9 1.5C21 11.5 19 15 12 20z',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  calendar: 'M5 6h14v14H5zM5 10.5h14M9 4v4M15 4v4',
  chat: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  chart: 'M5 20V12M10 20V5M15 20v-6M20 20V8',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  tag: 'M4 12V4h8l8 8-8 8zM8.5 8.5h.01',
  truck:
    'M7 17.5H3V7h10v10.5h-2M13 10h4l4 4v3.5h-2M13 17.5h2M7 17.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M15 17.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  store: 'M5 11v9h14v-9M3 10l2-6h14l2 6zM10 20v-5h4v5',
  star: 'M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6L12 17l-5.3 3 1.1-6L3.4 9.8l6-.8z',
};
/** The eleven icons that stand for the eleven apps. */
export const ICON_NAMES = Object.keys(APP_ICONS);
const ICONS = {
  ...APP_ICONS,
  lipstick: 'M7.5 21h9v-7.5h-9zM9 13.5V10h6v3.5M9.8 10V6.2L14.2 3v7',
  door: 'M6 21V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21M3.5 21h17M14.8 12.5h.01M9 6.5h6v3H9z',
};
/** Simple line icon (one of the apps', `lipstick` or `door`), `size` px wide, around (0, 0). */
export const icon = (name, size = 72, colour = C.rose) =>
  `<g transform="scale(${n(size / 24)}) translate(-12 -12)"><path d="${ICONS[name]}" fill="none" stroke="${colour}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></g>`;
