// The pictures of this post's 30-second video: five scenes, each a function of its own time in
// seconds (0 to 5). The text comes from video.md, and the closing scene is the same in every film.
// Made with the linkedin-video skill, which serves /kit/.
import { arrive, clamp, ease, mix, pulse } from '/kit/motion.js';
import {
  C,
  EYE,
  GLOW,
  ICON_NAMES,
  along,
  at,
  drawn,
  flag,
  ground,
  icon,
  jigsaw,
  solid,
  star,
} from '/kit/parts.js';
import { poly, ring, sheet, spin, view } from '/kit/solid.js';

/** 1: white blocks rise one after another into a staircase, and a rose flag opens at the top. */
function stairs(t) {
  const come = arrive(t, 0.1, 0.9);
  const see = view(EYE);
  const place = (point) => see(spin(point, 20));
  const [wide, step] = [122, 78];
  const grown = [0, 1, 2, 3, 4].map((i) => (i + 1) * step * ease(t, 0.35 + i * 0.48, 1.05));
  const blocks = grown.map((high, i) => {
    const middle = (i - 2) * (wide + 3);
    const top = sheet(wide, 200, 24, high).map(([x, y, z]) => [x + middle, y, z]);
    return high < 1 ? '' : solid(top, high, place, { side: 'url(#riser)' });
  });
  const base = solid(sheet(720, 280, 44), 24, place, { side: '#EAD8CD', face: '#FFFBF9' });
  const [x, y] = place([2 * (wide + 3), grown[4], 0]);
  const open = ease(t, 3.3, 1.05);
  const pole = arrive(t, 2.95, 0.7);
  return `<defs><linearGradient id="riser" x2="1" y2="0"><stop offset="0" stop-color="#E4CFC3"/><stop offset=".3" stop-color="#EEDDD3"/><stop offset=".42" stop-color="#FBF1EC"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient></defs>${GLOW}
<circle cx="640" cy="230" r="230" fill="url(#glow-gold)" opacity="${0.7 * ease(t, 3.4, 0.9)}"/>
${at(420, mix(740, 690, come), `${at(0, 30, ground(380, 0.4))}${base}${blocks.reverse().join('')}${at(x, y, flag(open, 6.283 * ease(t, 3.3, 1.2)), { scale: 1.08 * pole })}`, { opacity: clamp(come * 1.6) })}`;
}

const CELL = 106;
const CIRCLE = 296;
// The four corner pieces lie outside the circle, so 32 of the 36 are left.
const PIECES = jigsaw(6, 6, CELL)
  .map((piece) => ({ ...piece, x: (piece.column - 2.5) * CELL, y: (piece.row - 2.5) * CELL }))
  .filter(({ x, y }) => Math.hypot(Math.abs(x) - CELL / 2, Math.abs(y) - CELL / 2) < CIRCLE);

/** 2: small white puzzle pieces drift together into one large circle, which fills with rose. */
function idea(t) {
  const pieces = PIECES.map(({ x, y, shape }, i) => {
    const far = Math.hypot(x, y);
    const p = ease(t, 0.1 + ((i * 13) % 32) * 0.022, 1.95);
    const out = (120 + ((i * 37) % 70)) * (1 - p);
    const turn = (((i * 53) % 90) - 45) * (1 - p);
    const fill = ease(t, 2.75 + (far / CIRCLE) * 0.75, 0.75);
    const path = `<path d="${shape}" transform="translate(${-3 * CELL} ${-3 * CELL})"`;
    return `<g transform="translate(${(x / far) * out} ${(y / far) * out}) rotate(${turn} ${x} ${y})" opacity="${clamp(p * 4)}"><g clip-path="url(#round)">
${path} fill="#fff" stroke="#EBD6CB" stroke-width="3.5"/><g opacity="${fill}">${path} fill="url(#filled)" stroke="#F6B9CA" stroke-width="2.5"/></g></g></g>`;
  });
  const done = ease(t, 2.9, 1.3);
  return `<defs><clipPath id="round"><circle r="${CIRCLE}"/></clipPath><linearGradient id="filled" gradientUnits="userSpaceOnUse" x1="120" y1="120" x2="516" y2="516"><stop offset="0" stop-color="#E8608F"/><stop offset=".5" stop-color="#D6336C"/><stop offset="1" stop-color="#A2235F"/></linearGradient></defs>${GLOW}
<circle cx="420" cy="420" r="430" fill="url(#glow)" opacity="${0.8 * done}"/><g transform="translate(420 420) scale(${1 + 0.02 * pulse(t, 3.2, 1.2)})" filter="url(#card)">${pieces.join('')}</g>`;
}

// 6 + 5 + 6 + 5 + 6 = 28 tiles, one for each module.
const SIDE = 74;
const TILES = [6, 5, 6, 5, 6].flatMap((count, row) =>
  Array.from({ length: count }, (_, k) => [
    (k - (count - 1) / 2) * SIDE * Math.sqrt(3),
    (row - 2) * SIDE * 1.5,
  ]),
);
const ROSE_TILES = [1, 9, 13, 20, 27];
const PLUM_TILES = [5, 16, 17, 24];
const HEXAGON = poly(
  Array.from({ length: 6 }, (_, i) => [
    Math.sin((i * Math.PI) / 3) * (SIDE - 15),
    Math.cos((i * Math.PI) / 3) * (SIDE - 15),
  ]),
);

/** 3: 28 white tiles lock into a honeycomb, and a few of them fill with rose and plum. */
function modules(t) {
  const filled = [...ROSE_TILES, ...PLUM_TILES];
  const tiles = TILES.map(([x, y], i) => {
    const p = ease(t, 0.1 + ((i * 11) % 28) * 0.058, 0.9);
    const order = filled.indexOf(i);
    const fill = order < 0 ? 0 : ease(t, 2.55 + ((order * 4) % 9) * 0.13, 0.75);
    const tint = order < ROSE_TILES.length ? 'rose' : 'plum';
    const hexagon = (paint, seam) =>
      `<path d="${HEXAGON}" fill="${paint}" stroke="${paint}" stroke-width="${seam}" stroke-linejoin="round"/>`;
    const face = `${hexagon(C.border, 22)}${hexagon(C.white, 18)}${fill > 0 ? `<g opacity="${fill}">${hexagon(`url(#${tint})`, 20)}${icon(ICON_NAMES[order], 54, C.white)}</g>` : ''}`;
    return at(420 + x * mix(1.32, 1, p), 420 + y * mix(1.32, 1, p) - 40 * (1 - p), face, {
      scale:
        mix(1.16, 1, p) +
        0.05 * pulse(t, 2.55 + ((order * 4) % 9) * 0.13, 0.8) * Number(order >= 0),
      rotate: (((i * 29) % 40) - 20) * (1 - p),
      opacity: clamp(p * 3),
    });
  });
  return `${GLOW}<g filter="url(#small)">${tiles.join('')}</g>`;
}

const RING = 'M420 168A252 252 0 0 1 420 672A252 252 0 0 1 420 168';
/** 4: a progress ring fills with rose, and a gold star appears as it passes the last mark. */
function progress(t) {
  const come = arrive(t, 0.1, 1);
  const p = ease(t, 0.6, 2.9);
  const marks = Array.from({ length: 12 }, (_, i) => {
    const passed = clamp((p - (i + 1) / 12) * 30 + 1);
    const last = i === 11;
    return `<g transform="rotate(${(i + 1) * 30} 420 420)"><rect x="${last ? 411 : 414}" y="${last ? 82 : 88}" width="${last ? 18 : 12}" height="${last ? 36 : 26}" rx="${last ? 9 : 6}" fill="#EAD6CB"/><rect x="${last ? 411 : 414}" y="${last ? 82 : 88}" width="${last ? 18 : 12}" height="${last ? 36 : 26}" rx="${last ? 9 : 6}" fill="${last ? '#C99B45' : C.rose}" opacity="${passed}"/></g>`;
  });
  const head = along(RING, p);
  const pop = arrive(t, 3.3, 0.75);
  const glow = ease(t, 3.3, 0.8);
  return `${GLOW}${at(
    420,
    mix(460, 420, come),
    at(
      -420,
      -420,
      `<circle cx="420" cy="420" r="300" fill="#fff" stroke="${C.border}" stroke-width="2" filter="url(#card)"/>
<path d="${RING}" fill="none" stroke="#F6E9E1" stroke-width="58"/>${drawn(RING, p, { colour: 'url(#rose-wide)', width: 58 })}
<circle cx="${head.x}" cy="${head.y}" r="13" fill="#fff" opacity="${clamp(p * 20)}"/>${marks.join('')}
<circle cx="420" cy="420" r="210" fill="url(#glow-gold)" opacity="${0.8 * glow}"/>${at(420, 428, star(104), { scale: mix(0.4, 1, pop) + 0.05 * pulse(t, 3.5, 0.7), rotate: mix(-40, 0, pop), opacity: ease(t, 3.3, 0.3) })}`,
    ),
    { opacity: clamp(come * 1.6) },
  )}`;
}

const STONES = [
  [-225, 345, 64],
  [-42, 288, 63],
  [135, 205, 62],
  [195, 20, 62],
  [35, -45, 62],
  [-135, -118, 62],
  [62, -272, 92],
];
/** 5: stepping stones appear one by one across a calm surface and lead to a rose flag. */
function steps(t) {
  const come = arrive(t, 0.05, 0.9);
  const see = view(34, 3000);
  const stones = STONES.map(([x, z, r], i) => {
    const p = arrive(t, 0.4 + i * 0.36, 0.75);
    const move = ([a, b, c]) => see([a + x, b, c + z]);
    const round = (size, y) =>
      ring(1).map(([a, , c], k) => {
        const reach = size * (1 + 0.04 * Math.cos((k / 72) * Math.PI * 6 + i * 2));
        return [a * reach * 1.08, y, c * reach];
      });
    const wave = clamp((t - 0.5 - i * 0.36) / 1.3);
    const ripple =
      wave > 0 && wave < 1
        ? `<path d="${poly(round(r * mix(1, 1.75, wave), 0).map(move))}" fill="none" stroke="#E7BFCB" stroke-width="3" opacity="${0.8 * (1 - wave)}"/>`
        : '';
    const [gx, gy] = move([0, 0, 0]);
    return `${ripple}<g opacity="${clamp(p * 1.6)}">${at(gx, gy + 12, ground(r * 1.2, 0.4))}${solid(round(r * mix(0.75, 1, p), 30 * p), 30, move, { side: 'url(#stone)', face: i === 6 ? '#FFF1F4' : '#FFFFFF' })}</g>`;
  });
  const [fx, fy] = see([STONES[6][0], 30, STONES[6][1]]);
  const pole = arrive(t, 2.85, 0.7);
  const open = ease(t, 3.25, 1);
  const surface = solid(sheet(690, 880, 140), 26, see, { side: '#EFE0D7', face: 'url(#calm)' });
  return `<defs><linearGradient id="stone" x2="1" y2="0"><stop offset="0" stop-color="#F3E5DC"/><stop offset=".4" stop-color="#EBD9CE"/><stop offset="1" stop-color="#D9C1B4"/></linearGradient><linearGradient id="calm" x2="0" y2="1"><stop offset="0" stop-color="#FFFCFA"/><stop offset="1" stop-color="#F9EDE5"/></linearGradient></defs>${GLOW}
${at(420, mix(540, 480, come), `${at(0, 60, ground(400, 0.3))}${surface}<g transform="translate(${fx} ${fy - 110})"><circle r="220" fill="url(#glow-gold)" opacity="${0.6 * ease(t, 3.3, 0.9)}"/></g>${[...stones].reverse().join('')}${at(fx, fy, flag(open, 6.283 * ease(t, 3.25, 1.2)), { scale: 1.12 * pole })}`, { opacity: clamp(come * 1.6) })}`;
}

export default [
  {
    art: stairs,
    sounds: [
      ...[0, 1, 2, 3, 4].map((i) => ['tap', 1.15 + i * 0.48]),
      ['glide', 0.4, 2.4],
      ['glide', 3.3, 1],
      ['chime', 3.8],
    ],
  },
  {
    art: idea,
    sounds: [
      ['glide', 0.2, 1.4],
      ['glide', 1, 1.4],
      ['tap', 2.35],
      ['shine', 2.8, 1.4],
      ['chime', 3.6],
    ],
  },
  {
    art: modules,
    sounds: [
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => ['tap', 0.75 + i * 0.25]),
      ['shine', 2.6, 1.4],
      ['chime', 3.5],
    ],
  },
  {
    art: progress,
    sounds: [
      ['draw', 0.7, 1.6],
      ['draw', 1.8, 1.5],
      ['chime', 3.4],
    ],
  },
  {
    art: steps,
    sounds: [
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => ['tap', 0.6 + i * 0.36]),
      ['glide', 3.2, 1],
      ['chime', 3.75],
    ],
  },
];
