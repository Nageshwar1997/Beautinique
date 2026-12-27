// Pictures as SVG text, in the theme's colours. Every part is a pure function of its input, drawn
// around its own (0, 0): place it with `at`. Something two films could use belongs here.
import { clamp, mix } from './motion.js';
import { area, hull, poly, ring, spin, view } from './solid.js';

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

/** Fills: url(#rose), url(#plum), url(#gold), url(#blush); across a tube: url(#gold-tube),
 *  url(#plum-tube), url(#rose-tube), url(#blush-tube), url(#cream-tube). */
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
${gradient(
  'rose-tube',
  [
    [0, '#A2235F'],
    [0.3, '#EE7BA0'],
    [0.6, '#D6336C'],
    [1, '#8E1A4B'],
  ],
  'x2="1" y2="0"',
)}
${gradient(
  'blush-tube',
  [
    [0, '#F2BECB'],
    [0.28, '#FFF6F8'],
    [0.6, '#FFDCE4'],
    [1, '#EDAFBF'],
  ],
  'x2="1" y2="0"',
)}
${gradient(
  'cream-tube',
  [
    [0, '#EFDFD5'],
    [0.28, '#FFFFFF'],
    [0.65, '#FCF3EE'],
    [1, '#E6D1C5'],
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
<linearGradient id="folds"><stop offset=".05" stop-color="#fff" stop-opacity="0"/><stop offset=".28" stop-color="#fff" stop-opacity=".28"/><stop offset=".52" stop-color="#8E1A4B" stop-opacity=".1"/><stop offset=".72" stop-color="#8E1A4B" stop-opacity=".32"/><stop offset="1" stop-color="#fff" stop-opacity=".1"/></linearGradient>
${glow('glow', '#FFC9D6', 0.75)}
${glow('glow-gold', '#F6DDA4', 0.9)}
${glow('shade', '#792B5E', 1)}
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

/** Soft rose light behind a picture. */
export const GLOW = '<circle cx="420" cy="420" r="440" fill="url(#glow)" opacity=".7"/>';

/** A line of writing, or any plain bar with round ends, from (x, y) to the right. */
export const bar = (x, y, width, { p = 1, colour = C.line, thick = 11 } = {}) =>
  drawn(`M${n(x)} ${n(y)}h${n(width)}`, p, { colour, width: thick });

/** A shield's edge, 200 wide and 242 high; `shield` is the plum one with its gold edge. */
export const SHIELD =
  'M0 -120C30 -100 64 -90 100 -88V-12C100 56 58 98 0 122C-58 98 -100 56 -100 -12V-88C-64 -90 -30 -100 0 -120Z';
export const shield = ({ edge = 11, lift = 'card' } = {}) =>
  `<path d="${SHIELD}" fill="url(#plum)"${lift && ` filter="url(#${lift})"`}/><path d="M0 -120C30 -100 64 -90 100 -88V-12C100 56 58 98 0 122Z" fill="#45152F" opacity=".22"/>
<path d="${SHIELD}" fill="none" stroke="url(#gold)" stroke-width="${edge}" stroke-linejoin="round"/><path d="${SHIELD}" transform="scale(.86)" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="3"/>`;

/** Glossy rose heart, 156 wide. */
export const heart = () =>
  `<path d="M0 66C-52 30 -78 0 -78 -30A42 42 0 0 1 0 -46A42 42 0 0 1 78 -30C78 0 52 30 0 66Z" fill="url(#rose)" filter="url(#small)"/><path d="M-58 -30A24 24 0 0 1 -36 -52" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".6"/>`;

/** White phone; `screen` is drawn around the middle of its screen. */
export const phone = (w, h, screen = '', { lift = 'card' } = {}) =>
  `${card(w, h, { r: w * 0.17, border: '#EAD6CB', thick: 3, lift })}<rect x="${n(-w * 0.44)}" y="${n(-h / 2 + w * 0.06)}" width="${n(w * 0.88)}" height="${n(h - w * 0.12)}" rx="${n(w * 0.12)}" fill="${C.ivory}" stroke="${C.border}" stroke-width="2"/>
${screen}<rect x="${n(-w * 0.12)}" y="${n(-h / 2 + w * 0.11)}" width="${n(w * 0.24)}" height="${n(w * 0.05)}" rx="${n(w * 0.025)}" fill="#E3CFC5"/>`;

/** Calendar page 200 x 220 with two gold rings and one rose day. */
export const calendar = () =>
  `${card(200, 220, { r: 24, lift: 'small' })}<path d="M-100 -52V-86A24 24 0 0 1 -76 -110H76A24 24 0 0 1 100 -86V-52Z" fill="url(#rose)"/>
${[-46, 46].map((x) => `<rect x="${x - 6}" y="-128" width="12" height="38" rx="6" fill="url(#gold)"/>`).join('')}
${Array.from({ length: 12 }, (_, i) => {
  const [x, y] = [-63 + (i % 4) * 42, -20 + Math.floor(i / 4) * 42];
  return `<rect x="${x - 12}" y="${y - 12}" width="24" height="24" rx="8" fill="${i === 6 ? C.rose : '#F3E3DA'}"/>`;
}).join('')}`;

// Things that stand on (0, 0), all seen from EYE degrees above. Put them on a `solid` floor.
export const EYE = 18;
const LOW = Math.sin((EYE * Math.PI) / 180);

/** Soft shadow on the floor under a thing that stands on (0, 0). */
export const ground = (rx, strength = 0.4) =>
  `<ellipse cy="${n(rx * 0.06)}" rx="${n(rx * 1.25)}" ry="${n(rx * 0.4)}" fill="url(#shade)" opacity="${n(strength)}"/>`;

/** Upright round thing from `bottom` to `top` (y on the screen), `r` wide to each side. */
export const tube = (r, top, bottom, side, face = side) =>
  `<path d="M${-r} ${n(top)}V${n(bottom)}A${r} ${n(r * LOW)} 0 0 0 ${r} ${n(bottom)}V${n(top)}Z" fill="${side}"/><ellipse cy="${n(top)}" rx="${r}" ry="${n(r * LOW)}" fill="${face}"/>`;

/** Flat solid lying at (0, 0): `points` of its upper face (`ring`, `sheet`), `thick` downwards. */
export const solid = (points, thick, see, { side = '#F4E4DA', face = C.white } = {}) => {
  const upper = points.map(see);
  const lower = points.map(([x, y, z]) => see([x, y - thick, z]));
  return `<path d="${poly(hull([...upper, ...lower]))}" fill="${side}"/><path d="${poly(upper)}" fill="${face}" stroke="${C.border}" stroke-width="2"/>`;
};

/** Open rose lipstick, 300 high; `turn` is where the high side of its slanted end is, in degrees. */
export function lipstick(turn = 0) {
  const [r, high] = [33, 268];
  const end = ring(r).map(([x, , z]) => {
    const up =
      high +
      (30 * (x * Math.sin((turn * Math.PI) / 180) - z * Math.cos((turn * Math.PI) / 180))) / r;
    return [x, z * LOW - up];
  });
  const foot = ring(r).map(([x, , z]) => [x, z * LOW - 180]);
  return `${tube(50, -118, 0, 'url(#plum-tube)', '#571C43')}<path d="M-50 -14A50 ${n(50 * LOW)} 0 0 0 50 -14" fill="none" stroke="url(#gold)" stroke-width="5"/>
${tube(43, -186, -118, 'url(#gold-tube)', '#A87A28')}<path d="${poly(hull([...end, ...foot]))}" fill="url(#rose-tube)"/><path d="${poly(end)}" fill="#EF86A8"/>`;
}

/** A shape in one colour; its seam closes the gap to the next one and rounds the corners. */
export const plain = (points, fill, seam = 1.5) =>
  `<path d="${poly(points)}" fill="${fill}" stroke="${fill}" stroke-width="${seam}" stroke-linejoin="round"/>`;

const FACES = {
  back: '110 010 000 100',
  bottom: '001 101 100 000',
  left: '010 011 001 000',
  right: '111 110 100 101',
  front: '011 111 101 001',
  top: '010 110 111 011',
};
/** Box from corner [x, y, z] to the opposite one; `place` brings a point to the screen, and only
 *  the faces that then look at you are drawn. Fills: front, left, right, top and so on. */
export const box = (low, high, place, fills = {}, seam = 6) =>
  Object.entries(FACES)
    .map(([name, corners]) => {
      const points = corners
        .split(' ')
        .map((one) => place([...one].map((far, axis) => (far === '1' ? high : low)[axis])));
      return area(points) > 0 ? plain(points, fills[name] ?? PAPER[name] ?? PAPER.left, seam) : '';
    })
    .join('');
/** White faces of a `box`, lit from the front. */
export const PAPER = { top: '#FFFFFF', front: '#FDF5F1', left: '#EBD8CD', right: '#EBD8CD' };
const CARTON = { top: '#F8EBD7', front: '#EED7B4', left: '#DDBF8E', right: '#DDBF8E' };

/** A flat picture on a plane in space: its (0, 0) is at `middle`, `right` and `down` are 1 px of it. */
export function onto(place, middle, right, down, picture) {
  const [ox, oy] = place(middle);
  const [ax, ay] = place(middle.map((value, i) => value + right[i]));
  const [bx, by] = place(middle.map((value, i) => value + down[i]));
  return `<g transform="matrix(${[ax - ox, ay - oy, bx - ox, by - oy].map((value) => value.toFixed(4)).join(' ')} ${n(ox)} ${n(oy)})">${picture}</g>`;
}

/** Rose bow with a gold knot at (0, 0), 180 wide. */
export const bow = () =>
  `<path d="M0 2C-10 24 -24 40 -42 50L-22 53L-14 66C0 46 5 24 0 2ZM0 2C10 24 24 40 42 50L22 53L14 66C0 46 -5 24 0 2Z" fill="${C.berry}"/>
<path d="M0 0C-22 -46 -92 -50 -86 -6C-82 32 -26 24 0 0ZM0 0C22 -46 92 -50 86 -6C82 32 26 24 0 0Z" fill="url(#rose)" filter="url(#small)"/><path d="M-18 -8C-32 -24 -64 -28 -66 -8M18 -8C32 -24 64 -28 66 -8" fill="none" stroke="#8E1A4B" stroke-opacity=".45" stroke-width="5" stroke-linecap="round"/><rect x="-14" y="-17" width="28" height="34" rx="11" fill="url(#gold)"/>`;

/** Closed parcel, 230 wide and 150 high, turned by `turn` degrees; `tied` 0 to 1 is its rose band. */
export function parcel(turn = 24, { tied = 1, white = false, see = view(EYE) } = {}) {
  const place = (point) => see(spin(point, turn));
  const [w, h, d, band] = [115, 150, 80, 24];
  const [up, back] = [h * clamp(tied * 2), d - 2 * d * clamp(tied * 2 - 1)];
  const strip = (points, fill) => plain(points.map(place), fill, 5);
  const front = [
    [-band, 0, d],
    [band, 0, d],
    [band, up, d],
    [-band, up, d],
  ];
  const top = [
    [-band, h, d],
    [band, h, d],
    [band, h, back],
    [-band, h, back],
  ];
  return `${box([-w, 0, -d], [w, h, d], place, white ? PAPER : CARTON, 5)}${tied > 0 ? strip(front, C.rose) : ''}${tied > 0.5 ? strip(top, '#E8608F') : ''}`;
}

/** Rose padlock, 120 wide around its body; `shut` 0 to 1 brings the gold shackle down. */
export const lock = (shut = 1) =>
  `<path d="M-36 ${n(mix(-34, -10, shut))}V${n(mix(-104, -74, shut))}A36 36 0 0 1 36 ${n(mix(-104, -74, shut))}V${n(mix(-66, -10, shut))}" fill="none" stroke="url(#gold)" stroke-width="17" stroke-linecap="round"/>
<rect x="-60" y="-50" width="120" height="100" rx="24" fill="url(#rose)" filter="url(#small)"/><path d="M-42 -34H20" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".4"/>
<circle cy="-6" r="12" fill="#FFF3D6"/><rect x="-5" y="-4" width="10" height="28" rx="5" fill="#FFF3D6"/>`;

/** Gold key lying along x: the end of its teeth at (0, 0), its round handle 290 to the right. */
export const key = () =>
  `<path d="M8 -11H190V11H72V36H54V20H42V40H18V11H8A8 8 0 0 1 0 3V-3A8 8 0 0 1 8 -11Z" fill="url(#gold)"/><rect x="176" y="-19" width="16" height="38" rx="6" fill="url(#gold)"/>
<circle cx="238" r="41" fill="none" stroke="url(#gold)" stroke-width="22"/><path d="M212 -30A40 40 0 0 1 250 -39M20 -5H168" fill="none" stroke="#FFF3D6" stroke-width="4" stroke-linecap="round" opacity=".8"/>`;

/** Gold five-pointed star. */
export function star(r = 60) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const [reach, angle] = [i % 2 ? r * 0.46 : r * 0.92, (i * Math.PI) / 5];
    return [Math.sin(angle) * reach, -Math.cos(angle) * reach];
  });
  return `<path d="${poly(points)}" fill="url(#gold)" stroke="url(#gold)" stroke-width="${n(r * 0.2)}" stroke-linejoin="round" filter="url(#small)"/>${points.map((point, i) => `<path d="${poly([point, points[(i + 1) % 10], [0, 0]])}" fill="${i % 2 ? '#FFF3D6' : '#8F661F'}" opacity="${i % 2 ? 0.38 : 0.12}"/>`).join('')}`;
}

/** Rose flag on a gold pole that stands on (0, 0), 210 high; `open` 0 to 1 unrolls the cloth and
 *  `wave` (any number) moves it. */
export function flag(open = 1, wave = 0) {
  const [w, high] = [138 * open, 15 * Math.cos(wave) * open];
  const edge = (y, back) =>
    back
      ? `L${n(w)} ${y}C${n(w * 0.66)} ${n(y + high)} ${n(w * 0.34)} ${n(y - high)} 0 ${y}`
      : `M0 ${y}C${n(w * 0.34)} ${n(y - high)} ${n(w * 0.66)} ${n(y + high)} ${n(w)} ${y}`;
  const cloth = `${edge(-196)}${edge(-108, true)}Z`;
  return `${open > 0 ? `<path d="${cloth}" fill="url(#rose)" filter="url(#small)"/><path d="${cloth}" fill="url(#folds)"/>` : ''}
<rect x="-6" y="-206" width="12" height="206" rx="4" fill="url(#gold-tube)"/><circle cy="-210" r="11" fill="url(#gold)"/>`;
}

/** White laptop, `w` px wide at its lid; `screen` is drawn around the middle of the screen. */
export const laptop = (w, screen = '') => {
  const half = w * 0.31;
  return `<g filter="url(#card)"><rect x="${n(-w / 2)}" y="${n(-half)}" width="${w}" height="${n(2 * half + 8)}" rx="${n(w * 0.04)}" fill="#fff" stroke="#EAD6CB" stroke-width="3"/>
<path d="M${n(-w * 0.6)} ${n(half)}H${n(w * 0.6)}V${n(half + w * 0.018)}A${n(w * 0.035)} ${n(w * 0.035)} 0 0 1 ${n(w * 0.565)} ${n(half + w * 0.053)}H${n(-w * 0.565)}A${n(w * 0.035)} ${n(w * 0.035)} 0 0 1 ${n(-w * 0.6)} ${n(half + w * 0.018)}Z" fill="#F8ECE5" stroke="#EAD6CB" stroke-width="2"/></g>
<rect x="${n(-w * 0.1)}" y="${n(half)}" width="${n(w * 0.2)}" height="${n(w * 0.016)}" rx="${n(w * 0.008)}" fill="#E3CFC5"/><rect x="${n(-w * 0.47)}" y="${n(-half + w * 0.03)}" width="${n(w * 0.94)}" height="${n(2 * half - w * 0.05)}" rx="${n(w * 0.02)}" fill="${C.ivory}" stroke="${C.border}" stroke-width="2"/>${screen}`;
};

// One side of a jigsaw piece with its knob, 1 long: the points of six joined curves.
const KNOB = [
  [0, 0],
  [0.25, 0],
  [0.42, 0.05],
  [0.4, -0.05],
  [0.385, -0.1],
  [0.34, -0.12],
  [0.34, -0.17],
  [0.34, -0.255],
  [0.42, -0.28],
  [0.5, -0.28],
  [0.58, -0.28],
  [0.66, -0.255],
  [0.66, -0.17],
  [0.66, -0.12],
  [0.615, -0.1],
  [0.6, -0.05],
  [0.58, 0.05],
  [0.75, 0],
  [1, 0],
];
/** The pieces of a jigsaw as { column, row, shape }, from (0, 0); neighbours share one edge. */
export function jigsaw(columns, rows, cell) {
  // The edge from corner (column, row) to the next one; its knob is on the side `way`, 0 for none.
  const edge = (column, row, down, way) =>
    KNOB.map(([far, out]) => {
      const [a, b] = [far * cell, out * way * cell];
      return down ? [column * cell + b, row * cell + a] : [column * cell + a, row * cell + b];
    });
  const across = (column, row) =>
    edge(column, row, false, row % rows === 0 ? 0 : (column + row) % 2 ? 1 : -1);
  const downwards = (column, row) =>
    edge(column, row, true, column % columns === 0 ? 0 : (column + row) % 2 ? -1 : 1);
  return Array.from({ length: columns * rows }, (_, i) => {
    const [column, row] = [i % columns, Math.floor(i / columns)];
    const sides = [
      across(column, row),
      downwards(column + 1, row),
      across(column, row + 1).reverse(),
      downwards(column, row).reverse(),
    ];
    const curves = sides.map(
      (points) =>
        `C${points
          .slice(1)
          .map(([x, y]) => `${n(x)} ${n(y)}`)
          .join(' ')}`,
    );
    return { column, row, shape: `M${sides[0][0].join(' ')}${curves.join('')}Z` };
  });
}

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
  plus: 'M12 5v14M5 12h14',
  hammer:
    'M14.2 12.2L7 19.4a1.9 1.9 0 0 1-2.7-2.7L11.5 9.5M8.8 6.8L13 2.9C15.5 3 17.5 4 19 5.5L21.3 7.8L17 12.1L15.6 10.7L14.2 12.2L11.5 9.5L12.9 8.1L11.4 6.6Z',
  tick: 'M4.5 12.5l5 5L19.5 7',
  lipstick: 'M7.5 21h9v-7.5h-9zM9 13.5V10h6v3.5M9.8 10V6.2L14.2 3v7',
  door: 'M6 21V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21M3.5 21h17M14.8 12.5h.01M9 6.5h6v3H9z',
};
/** Simple line icon (one of the apps', or one more from ICONS), `size` px wide, around (0, 0). */
export const icon = (name, size = 72, colour = C.rose) =>
  `<g transform="scale(${n(size / 24)}) translate(-12 -12)"><path d="${ICONS[name]}" fill="none" stroke="${colour}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></g>`;
