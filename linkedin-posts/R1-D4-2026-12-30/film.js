// The pictures of this post's 30-second video: five scenes, each a function of its own time in
// seconds (0 to 5). The text comes from video.md, and the closing scene is the same in every film.
// Made with the linkedin-video skill, which serves /kit/.
import { arrive, clamp, ease, mix, pulse } from '/kit/motion.js';
import {
  C,
  GLOW,
  ICON_NAMES,
  along,
  at,
  bar,
  card,
  drawn,
  ground,
  icon,
  phone,
} from '/kit/parts.js';
import { hull, poly, ring, spin, tip, view } from '/kit/solid.js';

/** The four colours of the palette: the light, the plain and the deep shade of each. */
const PANS = [
  ['#F08FAC', C.rose, C.berry],
  ['#A85B8D', C.plum, '#571C43'],
  ['#EBD3A0', '#C99B45', '#A87A28'],
  ['#FFFFFF', '#FBEDE3', '#EBD8CB'],
];
/** Their fills, url(#<scene>-0) to 3: a scene that is not on the screen lends no fills to another. */
const panFills = (scene) =>
  PANS.map(
    ([light, plain, deep], i) =>
      `<radialGradient id="${scene}-${i}" cx=".4" cy=".34" r=".8"><stop offset="0" stop-color="${light}"/><stop offset=".5" stop-color="${plain}"/><stop offset="1" stop-color="${deep}"/></radialGradient>`,
  ).join('');

/** 1: an open compact turns slowly while round swatches settle into it like a palette. */
function compact(t) {
  const come = arrive(t, 0.1, 1.1);
  const turn = mix(-46, 12, ease(t, 0.1, 4.3));
  const see = view(42);
  const [R, deep, well, away] = [232, 50, 80, 120];
  const shape = (points) => poly(points.map(see));
  const flat = (r, x = 0, y = 0, z = 0) => ring(r).map(([a, b, c]) => [a + x, b + y, c + z]);
  const paint = (points, attributes) => `<path d="${shape(points)}" ${attributes}/>`;
  const solid = (a, b, fill) => `<path d="${poly(hull([...a, ...b].map(see)))}" fill="${fill}"/>`;

  // The lid stands behind the base on its hinge and turns with it.
  const onLid = (r, out) =>
    flat(r, 0, 0, R).map(([x, , z]) => {
      const [px, py, pz] = tip([x, out, z], -104);
      return spin([px, py + 8, pz - R], turn);
    });
  const lidOut = onLid(R, 26);
  const lidIn = onLid(R, 0);
  const lid = `${solid(lidOut, lidIn, 'url(#rose-tube)')}${paint(lidIn, 'fill="url(#plum)" stroke="url(#gold)" stroke-width="6"')}${paint(onLid(R * 0.84, 0), 'fill="url(#mirror)" stroke="url(#gold)" stroke-width="5"')}
<clipPath id="glass">${paint(onLid(R * 0.83, 0), '')}</clipPath><g clip-path="url(#glass)" fill="#fff"><g transform="translate(${mix(-150, 60, ease(t, 0.3, 4))} -210) skewX(-24)"><rect x="-40" y="-260" width="70" height="520" opacity=".5"/><rect x="46" y="-260" width="18" height="520" opacity=".4"/></g></g>`;
  const [hingeX, hingeY] = see(spin([0, 4, -R], turn));
  const base = `${solid(flat(R), flat(R, 0, -deep), 'url(#plum-tube)')}${paint(flat(R), 'fill="url(#plum)" stroke="url(#gold)" stroke-width="6"')}
${at(hingeX, hingeY, '<rect x="-38" y="-11" width="76" height="20" rx="8" fill="url(#gold)"/>')}`;

  const swatches = [0, 1, 2, 3].map((i) => {
    const [x, , z] = spin([away, 0, 0], turn + 45 + [3, 0, 2, 1][i] * 90);
    const fall = ease(t, 1 + i * 0.5, 1.15);
    const high = mix(330, 0, fall);
    const hole = `${paint(flat(well + 5, x, 0, z), 'fill="#45152F"')}`;
    const pan = `${solid(flat(well, x, high + 5, z), flat(well, x, high - 9, z), PANS[i][2])}${paint(flat(well, x, high + 5, z), `fill="url(#compact-${i})" stroke="${PANS[i][0]}" stroke-width="2"`)}
${[0.7, 0.42].map((part) => paint(flat(well * part, x, high + 5, z), 'fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="3"')).join('')}`;
    return { z, hole, pan: `<g opacity="${ease(t, 0.95 + i * 0.5, 0.35)}">${pan}</g>` };
  });
  const front = [...swatches].sort((a, b) => a.z - b.z).map(({ pan }) => pan);
  return `<defs>${panFills('compact')}<linearGradient id="mirror" x2=".9" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#FBE6ED"/><stop offset="1" stop-color="#EBC9DA"/></linearGradient></defs>${GLOW}
${at(420, mix(650, 566, come), `${at(0, 62, ground(270, 0.5))}${lid}${base}${swatches.map(({ hole }) => hole).join('')}${front.join('')}`, { scale: 0.94, opacity: clamp(come * 1.6) })}`;
}

/** 2: eleven white phones rise into an arc, and one rose bar lights up on all of them together. */
function phones(t) {
  const lit = ease(t, 2.75, 0.75);
  const order = [0, 10, 1, 9, 2, 8, 3, 7, 4, 6, 5];
  const colours = [C.plum, C.gold, C.rose];
  const all = order.map((i, k) => {
    const off = i - 5;
    const rise = arrive(t, 0.15 + Math.abs(off) * 0.13, 1.35);
    // Only the outer strip of a side phone can be seen, so its picture sits there.
    const seen = Math.sign(off) * 38;
    const wide = off === 0 ? 116 : 34;
    const lines = [40, 68, 96]
      .map((y, row) => bar(seen - wide / 2, y, wide * (row === 2 ? 0.6 : 1), { thick: 9 }))
      .join('');
    const accent = (fill, opacity) =>
      `<rect x="-62" y="-122" width="124" height="34" rx="11" fill="${fill}" opacity="${opacity}"/>`;
    const screen = `${accent('#EFE0D7', 1)}${accent('url(#rose)', lit)}${at(seen, -28, icon(ICON_NAMES[(i * 7 + 1) % 11], off === 0 ? 66 : 36, colours[i % 3]))}${lines}`;
    return at(
      420 + off * 60,
      mix(700, 400 + off * off * 5.6, rise),
      phone(156, 330, screen, { lift: k < 10 ? 'small' : 'card' }),
      {
        rotate: off * 3.1 * rise,
        scale: mix(0.94, 1.08, 1 - Math.abs(off) / 9) + 0.012 * pulse(t, 2.8, 0.9),
        opacity: clamp(rise * 1.8),
      },
    );
  });
  return `${GLOW}<ellipse cx="420" cy="330" rx="430" ry="260" fill="url(#glow)" opacity="${0.9 * pulse(t, 2.7, 1.7)}"/>${all.join('')}`;
}

/** 3: a palette rests on a light card, and the other half of the card slowly turns dark. */
function tokens(t) {
  const come = arrive(t, 0.1, 1.1);
  const dark = ease(t, 1.5, 2.3);
  const [w, h] = [740, 700];
  const sun = `<circle r="21" fill="url(#gold)"/>${Array.from({ length: 8 }, (_, i) => `<path d="M0 -32V-42" transform="rotate(${i * 45})" stroke="#C99B45" stroke-width="6" stroke-linecap="round"/>`).join('')}`;
  const moon = '<path d="M10 -32A33 33 0 1 0 32 12A27 27 0 0 1 10 -32Z" fill="#E0BF89"/>';
  const words = (x, colour, button) =>
    `${bar(x, 196, 230, { colour, thick: 13 })}${bar(x, 236, 160, { colour, thick: 13 })}<rect x="${x - 6}" y="268" width="150" height="42" rx="21" fill="${button}"/>`;
  const light = `${card(w, h, { r: 48 })}${at(-292, -272, sun)}${words(-312, C.line, 'url(#rose)')}${words(70, C.line, 'url(#rose)')}`;
  const night = `<clipPath id="night"><rect y="${-h / 2}" width="${w / 2}" height="${h}"/></clipPath><g clip-path="url(#night)" opacity="${dark}"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="48" fill="#1C1619"/>${at(292, -272, moon, { opacity: ease(t, 2.9, 0.8) })}${words(70, '#524C47', '#FF789C')}</g>`;
  const pans = PANS.map((_, i) => {
    const x = -231 + i * 154;
    return at(
      x,
      0,
      `<circle r="66" fill="#45152F" opacity=".22"/><circle cy="2" r="62" fill="url(#tokens-${i})"/><circle r="65" fill="none" stroke="url(#gold)" stroke-width="5"/>${[44, 26].map((r) => `<circle cy="2" r="${r}" fill="none" stroke="#fff" stroke-opacity="${i === 3 ? 0.9 : 0.32}" stroke-width="3"/>`).join('')}`,
    );
  }).join('');
  const lay = ease(t, 0.35, 1);
  const palette = `${card(650, 206, { r: 62, fill: '#FFFDFC', border: '#DDBF8E', thick: 5 })}${pans}`;
  return `<defs>${panFills('tokens')}</defs>${GLOW}${at(420, mix(500, 420, come), `${light}${night}${at(0, -32, palette, { scale: mix(1.07, 1, lay) })}`, { opacity: clamp(come * 1.6) })}`;
}

const FLOW =
  'M16 494C62 494 62 346 108 346S216 494 264 494S372 346 420 346S528 494 576 494S684 346 732 346S780 420 824 420';
/** The five cards of the flow: where the path meets them, and when it gets there (0 to 1). */
const STEPS = [108, 264, 420, 576, 732].map((x, i) => {
  const y = i % 2 ? 494 : 346;
  const off = Array.from({ length: 401 }, (_, k) => {
    const point = along(FLOW, k / 400);
    return Math.hypot(point.x - x, point.y - y);
  });
  return [x, y, off.indexOf(Math.min(...off)) / 400];
});

/** 4: a rose path moves forward through five cards, and each one lifts a little as it passes. */
function flows(t) {
  const p = ease(t, 0.95, 3.1);
  const names = ['lipstick', 'bag', 'box', 'truck', 'star'];
  const passes = (when) => Math.sin(Math.PI * clamp((p - when + 0.075) / 0.15)) ** 2;
  const cards = STEPS.map(([x, y, when], i) => {
    const come = arrive(t, 0.1 + i * 0.13, 1);
    const lift = passes(when);
    const on = clamp((p - when + 0.02) / 0.05);
    const [middle, top] = i % 2 ? [y + 70, 0] : [y - 70, -72];
    const face = `<g opacity="${lift}">${card(150, 250, { r: 32 })}</g>${card(150, 250, { r: 32, lift: 'small' })}<circle cy="${top}" r="38" fill="${C.blush}" opacity="${on}"/>
${at(0, top, `<g opacity="${1 - on}">${icon(names[i], 50, '#CDB5AC')}</g><g opacity="${on}">${icon(names[i], 50, i % 2 ? C.plum : C.rose)}</g>`)}
${bar(-42, top + 66, 84, { thick: 10 })}${bar(-42, top + 92, 52, { thick: 10 })}`;
    return at(x, mix(middle + 80, middle, come) - 20 * lift, face, {
      scale: 1 + 0.045 * lift,
      opacity: clamp(come * 1.5),
    });
  });
  const dots = STEPS.map(([x, y, when]) => {
    const on = clamp((p - when + 0.012) / 0.03);
    return at(
      x,
      y,
      `<circle r="19" fill="#fff" stroke="${C.rose}" stroke-width="7"/><circle r="8" fill="${C.rose}"/>`,
      { scale: mix(0.5, 1, on) + 0.12 * passes(when), opacity: on },
    );
  });
  return `${GLOW}${cards.join('')}<g filter="url(#small)">${drawn(FLOW, p, { colour: 'url(#rose-wide)', width: 16 })}</g>${dots.join('')}`;
}

/** Pencil, its point at (0, 0) and its body upwards; `height` is how far it is above the paper. */
const pencil = (height = 0) =>
  `<path d="M0 0L-20 -52V-330H20V-52Z" transform="translate(${mix(8, 40, height)} ${mix(8, 50, height)})" fill="${C.plum}" opacity="${mix(0.2, 0.1, height)}" filter="url(#blur)"/>
<path d="M0 0L-20 -54H20Z" fill="#F4E6C8"/><path d="M0 0L-7 -19H7Z" fill="${C.berry}"/><path d="M0 0L-20 -54H-6Z" fill="#E2C58B" opacity=".6"/>
<path d="M-20 -52Q-13 -62 -7 -52Q0 -62 7 -52Q13 -62 20 -52V-286H-20Z" fill="url(#rose)"/><path d="M-20 -52Q-13 -62 -7 -52V-286H-20Z" fill="#EF86A8"/><path d="M7 -52Q13 -62 20 -52V-286H7Z" fill="#A2235F"/>
<rect x="-21" y="-312" width="42" height="30" rx="3" fill="url(#gold-tube)"/><path d="M-20 -312V-330A14 14 0 0 1 -6 -344H6A14 14 0 0 1 20 -330V-312Z" fill="#F7B4C6"/>`;

// One line: a flow that starts at the left, then bends round into the outline of a phone.
const WAY =
  'M52 560C96 560 100 452 150 452S206 612 262 612S330 520 420 520V194A56 56 0 0 1 476 138H704A56 56 0 0 1 760 194V646A56 56 0 0 1 704 702H476A56 56 0 0 1 420 646V520';

/** 5: a pencil draws one simple path, and the line bends round into the outline of a phone. */
function lesson(t) {
  const p = ease(t, 0.55, 2.75);
  const { x, y } = along(WAY, p);
  const away = ease(t, 3.3, 0.95);
  const shown = (start) => ease(t, start, 0.6);
  const screen = `<g opacity="${shown(3.2)}"><rect x="420" y="138" width="340" height="564" rx="56" fill="#fff" filter="url(#card)"/></g>
<g opacity="${shown(3.35)}"><rect x="556" y="164" width="68" height="13" rx="6.5" fill="#E3CFC5"/><rect x="456" y="212" width="268" height="176" rx="28" fill="url(#blush)"/>${at(590, 300, icon('lipstick', 96, C.rose))}</g>
<g opacity="${shown(3.55)}">${bar(464, 432, 200, { thick: 14 })}${bar(464, 472, 250)}${bar(464, 508, 170)}</g>
<g opacity="${shown(3.75)}"><rect x="456" y="586" width="268" height="66" rx="33" fill="url(#rose)"/>${bar(546, 619, 88, { colour: C.white, thick: 10 })}</g>`;
  const start = `<circle cx="52" cy="560" r="17" fill="#fff" stroke="${C.rose}" stroke-width="7"/>`;
  const resting = { x: 268, y: 330 };
  return `${GLOW}${screen}${drawn(WAY, p, { width: 13 })}${at(0, 0, start, { opacity: ease(t, 0.35, 0.4) })}
${at(mix(x, resting.x, away), mix(y, resting.y, away), pencil(mix(0, 0.35, away)), { scale: 0.86, rotate: mix(32 - 18 * clamp((x - 420) / 340), -34, away), opacity: ease(t, 0.25, 0.4) })}`;
}

export default [
  {
    art: compact,
    sounds: [
      ['glide', 0.2, 1.4],
      ...[0, 1, 2, 3].map((i) => ['tap', 1.95 + i * 0.5]),
      ['shine', 2.4, 1.8],
      ['chime', 3.6],
    ],
  },
  {
    art: phones,
    sounds: [
      ['glide', 0.2, 1.3],
      ['glide', 0.7, 1.3],
      ['chime', 2.95],
      ['shine', 2.8, 1.5],
    ],
  },
  {
    art: tokens,
    sounds: [
      ['tap', 1.15],
      ['glide', 1.6, 2.1],
      ['chime', 3.4],
    ],
  },
  {
    art: flows,
    sounds: [
      ['draw', 1, 1.7],
      ['draw', 2.3, 1.7],
      ...[1.86, 2.23, 2.54, 2.86, 3.27].map((at) => ['tap', at]),
    ],
  },
  {
    art: lesson,
    sounds: [
      ['draw', 0.6, 1.5],
      ['draw', 1.7, 1.6],
      ['glide', 3.3, 0.9],
      ['chime', 3.85],
    ],
  },
];
