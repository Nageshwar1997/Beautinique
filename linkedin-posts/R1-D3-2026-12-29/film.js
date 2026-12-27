// The pictures of this post's 30-second video: five scenes, each a function of its own time in
// seconds (0 to 5). The text comes from video.md, and the closing scene is the same in every film.
// Made with the linkedin-video skill, which serves /kit/.
import { arrive, clamp, ease, mix, pulse } from '/kit/motion.js';
import {
  C,
  EYE,
  GLOW,
  SHIELD,
  along,
  at,
  bar,
  bow,
  box,
  card,
  drawn,
  ground,
  lock,
  plain,
  shield,
} from '/kit/parts.js';
import { area, poly, spin, tip, view } from '/kit/solid.js';

/** A colour between two others. */
const blend = (from, to, p) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.round(
        mix(parseInt(from.slice(i, i + 2), 16), parseInt(to.slice(i, i + 2), 16), clamp(p)),
      )
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
/** 1: a plum shield moves in front of a white document, and light runs once along its edge. */
function trust(t) {
  const come = arrive(t, 0.1, 1.1);
  const move = ease(t, 0.75, 1.5);
  const run = ease(t, 2.35, 1.75);
  const lines = [-86, -34, 18, 70, 122, 174, 226]
    .map((y, i) => bar(-168, y, [336, 300, 336, 250, 336, 280, 190][i]))
    .join('');
  const paper = `${card(460, 620, { r: 38 })}${bar(-168, -236, 170, { colour: '#F3B9C9', thick: 20 })}${bar(-168, -178, 250, { thick: 13 })}<path d="M-168 -132H168" stroke="${C.border}" stroke-width="3"/>${lines}`;
  // The light is a short piece of the edge itself, soft outside and white inside.
  const shine = (width, colour, opacity, blur = '') =>
    `<path d="${SHIELD}" pathLength="1" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-dasharray=".13 2" stroke-dashoffset="${-mix(0.002, 0.868, run)}" opacity="${opacity * clamp(run * 14) * clamp((1 - run) * 14)}"${blur}/>`;
  const front = `${shield()}${shine(20, '#F6DDA4', 0.9, ' filter="url(#blur)"')}${shine(9, '#FFF9EC', 1)}`;
  return `${GLOW}${at(330, mix(500, 400, come), paper, { rotate: -4, opacity: clamp(come * 1.5) })}
<circle cx="586" cy="556" r="260" fill="url(#glow-gold)" opacity="${0.6 * pulse(t, 2.3, 2)}"/>
${at(mix(900, 586, move), mix(600, 556, move), front, { scale: 1.5, rotate: mix(12, 0, move), opacity: ease(t, 0.75, 0.5) })}`;
}

// The gift box and its lid come from one and the same edge, so the shield really closes the box.
const EDGE = Array.from({ length: 120 }, (_, i) => {
  const { x, y } = along(SHIELD, i / 120);
  return [x * 1.95, 0, y * 1.95];
});
const TIP = EDGE.reduce((best, point) => (point[2] > best[2] ? point : best));
const over = view(38);
/** The upright walls of a shape between two heights; `front` picks the ones that face you. */
function walls(points, high, low, place, light, dark, front = true) {
  return points
    .map((point, i) => {
      const next = points[(i + 1) % points.length];
      const [a, b] = [place(point, high), place(next, high)];
      const quad = [a, b, place(next, low), place(point, low)].map(over);
      if (area(quad) < 0 !== front) return '';
      const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
      return plain(quad, blend(light, dark, 0.42 + (0.55 * dz) / (Math.hypot(dx, dz) || 1)));
    })
    .join('');
}

/** 2: a white gift box turns slowly while a plum shield lowers onto it and becomes its lid. */
function lid(t) {
  const come = arrive(t, 0.1, 1.1);
  const turn = mix(-64, 12, ease(t, 0.1, 4.3));
  const high = 185;
  const boxed = ([x, , z], y) => spin([x, y, z], turn);
  const open = EDGE.map((point) => over(boxed(point, high)));
  const [bowX, bowY, bowZ] = boxed(TIP, 89);
  const flat = Math.cos((turn * Math.PI) / 180);
  const knot = `<g transform="scale(${flat} 1)">${bow()}</g>`;
  const gift = `${at(0, 24, ground(270, 0.5))}<clipPath id="open"><path d="${poly(open)}"/></clipPath>
<g clip-path="url(#open)">${plain(open, '#F7D3DB')}${walls(EDGE, high, 40, boxed, '#FFF1F4', '#F0BECA', false)}</g>
<g filter="url(#small)">${walls(EDGE, high, 0, boxed, '#FFFFFF', '#E2C8BC')}</g>${walls(
    EDGE.map(([x, y, z]) => [x * 1.004, y, z * 1.004]),
    112,
    66,
    boxed,
    '#EE7BA0',
    '#B11B54',
  )}<path d="${poly(open)}" fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round"/>${at(...over([bowX, bowY, bowZ]), knot)}`;

  // The shield first faces you, then lies down as it sinks, and turns with the box.
  const sink = ease(t, 1.15, 2.5);
  const lie = 90 * (1 - ease(t, 1.1, 1.9));
  const way = mix(14, turn, ease(t, 0.9, 1.9));
  const thick = 46;
  const lift = mix(400, high, sink);
  const place = ([x, , z], y) => {
    const [px, py, pz] = spin(tip([x * 1.05, y, z * 1.05], lie), way);
    return [px, py + lift, pz];
  };
  const face = (part) => EDGE.map(([x, y, z]) => over(place([x * part, y, z * part], thick)));
  const cover = `${walls(EDGE, thick, -8, place, '#8E4274', '#45152F')}<path d="${poly(face(1))}" fill="url(#plum)" stroke="#792B5E" stroke-width="1.5"/>
<path d="${poly(face(0.95))}" fill="none" stroke="url(#gold)" stroke-width="11" stroke-linejoin="round"/><path d="${poly(face(0.8))}" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="3" stroke-linejoin="round"/>`;
  return `${GLOW}${at(420, mix(640, 566, come), gift, { opacity: clamp(come * 1.6) })}
${at(420, 566, cover, { opacity: ease(t, 0.35, 0.7) })}<circle cx="420" cy="440" r="320" fill="url(#glow-gold)" opacity="${0.4 * pulse(t, 3.45, 1.05)}"/>`;
}

/** 3: small shields appear row by row, 11 x 8 = 88 of them, and each one gets a rose tick. */
function requirements(t) {
  const [columns, rows, wide, high] = [11, 8, 73, 92];
  const cells = Array.from({ length: columns * rows }, (_, i) => {
    const [column, row] = [i % columns, Math.floor(i / columns)];
    return {
      x: 420 + (column - (columns - 1) / 2) * wide,
      y: 420 + (row - (rows - 1) / 2) * high,
      come: arrive(t, 0.15 + row * 0.2 + column * 0.02, 0.7),
      mark: ease(t, 1.95 + row * 0.2 + column * 0.045, 0.55),
    };
  });
  const shields = cells.map(({ x, y, come }) =>
    at(x, mix(y + 26, y, come), shield({ edge: 15, lift: '' }), {
      scale: 0.275 * mix(0.7, 1, come),
      opacity: clamp(come * 1.5),
    }),
  );
  const ticks = cells.map(({ x, y, mark }) =>
    at(
      x + 15,
      y + 19,
      `<circle r="17" fill="#fff"/><circle r="14.5" fill="${C.rose}"/>${drawn('M-6.5 .5L-1.8 5.2L7 -4.8', clamp(mark * 1.8 - 0.8), { colour: C.white, width: 3.6 })}`,
      { scale: mix(0.4, 1, clamp(mark * 1.7)), opacity: clamp(mark * 3) },
    ),
  );
  return `${GLOW}<g filter="url(#small)">${shields.join('')}</g>${ticks.join('')}`;
}

// The hourglass: its sand always lies level and keeps its amount, however the glass is turned.
const SIDE = 'M7 0C7 34 60 46 60 118';
const BULB = (() => {
  const right = Array.from({ length: 41 }, (_, i) => {
    const { x, y } = along(SIDE, i / 40);
    return [Math.max(2, x - 6), Math.min(y, 112)];
  });
  return [...right, ...right.map(([x, y]) => [-x, y]).reverse()];
})();
/** The part of a shape that lies below the level `y`. */
const below = (points, y) =>
  points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length];
    const kept = a[1] >= y ? [a] : [];
    if (a[1] >= y === b[1] >= y) return kept;
    return [...kept, [mix(a[0], b[0], (y - a[1]) / (b[1] - a[1])), y]];
  });
/** Level sand in a bulb: `part` (0 to 1) of what the bulb holds, with the glass turned by `turn`. */
function sand(way, turn, part) {
  if (part <= 0) return '';
  const [s, c] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)];
  const bulb = BULB.map(([x, y]) => [x * c - way * y * s, x * s + way * y * c]);
  const wanted = part * Math.abs(area(bulb));
  let [top, bottom] = [Math.min(...bulb.map(([, y]) => y)), Math.max(...bulb.map(([, y]) => y))];
  for (let i = 0; i < 24; i++) {
    const middle = (top + bottom) / 2;
    if (Math.abs(area(below(bulb, middle))) > wanted) top = middle;
    else bottom = middle;
  }
  return `<path d="${poly(below(bulb, top))}" fill="#D9AE5F"/>`;
}
function hourglass(turn, run) {
  const glass = `${SIDE}H-60C-60 46 -7 34 -7 0C-7 -34 -60 -46 -60 -118H60C60 -46 7 -34 7 0Z`;
  const cap = (y) =>
    `<rect x="-88" y="${y - 15}" width="176" height="30" rx="12" fill="url(#plum-tube)"/><rect x="-80" y="${y - 3}" width="160" height="5" rx="2.5" fill="url(#gold)"/>`;
  const rods = [-74, 74]
    .map((x) => `<rect x="${x - 6}" y="-126" width="12" height="252" fill="url(#gold-tube)"/>`)
    .join('');
  const stream = `<path d="M0 0V104" stroke="#D9AE5F" stroke-width="4.5" stroke-linecap="round" opacity="${clamp(run * 8)}"/>`;
  return `<g transform="rotate(${turn})">${rods}<path d="${glass}" fill="#fff" opacity=".75"/></g>
${sand(1, turn, 0.6 - 0.12 * run)}${sand(-1, turn, 0.12 * run)}${run > 0 ? stream : ''}
<g transform="rotate(${turn})"><path d="${glass}" fill="${C.pink}" fill-opacity=".25" stroke="#E9C3CF" stroke-width="4" stroke-linejoin="round"/>
<path d="M-44 -100C-43 -72 -34 -56 -24 -46M44 100C43 72 34 56 24 46" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".9"/>${cap(-130)}${cap(130)}</g>`;
}

/** 4: a white box closes, a rose lock clicks shut on it, and an hourglass turns over once. */
function care(t) {
  const come = arrive(t, 0.1, 1);
  const see = view(EYE);
  const LOW = Math.sin((EYE * Math.PI) / 180);
  const turn = -20;
  const [w, h, d] = [180, 200, 116];
  const place = (point) => see(spin(point, turn));
  const swing = 82 * (1 - ease(t, 0.75, 1.25));
  const hinged = ([x, y, z]) => {
    const [px, py, pz] = tip([x, y, z], -swing);
    return place([px, py + h, pz - d]);
  };
  const fills = { front: '#FDF5F1', right: '#EBD8CD', left: '#EBD8CD', top: '#FFFFFF' };
  const mouth = [
    [-w, h, -d],
    [w, h, -d],
    [w, h, d],
    [-w, h, d],
  ].map(place);
  const inner = [
    [-w, h, -d],
    [w, h, -d],
    [w, 60, -d],
    [-w, 60, -d],
  ].map(place);
  const cover = box(
    [-w - 6, 0, 0],
    [w + 6, 52, 2 * d + 8],
    hinged,
    {
      ...fills,
      front: '#FFFAF7',
      right: '#F0DFD5',
      bottom: '#FFE5EA',
      back: '#F1E1D8',
    },
    7,
  );
  const chest = `${at(0, 6, ground(215, 0.5))}<g filter="url(#small)">${box([-w, 0, -d], [w, h, d], place, fills, 7)}</g><clipPath id="mouth"><path d="${poly(mouth)}"/></clipPath>
<g opacity="${clamp(swing / 6)}">${plain(mouth, '#F7D3DB', 1)}<g clip-path="url(#mouth)">${plain(inner, '#FFE5EA', 1)}</g></g><g filter="url(#small)">${cover}</g>`;

  const [lockX, lockY] = place([0, h - 34, d + 4]);
  const bring = ease(t, 1.75, 0.95);
  const shut = ease(t, 2.68, 0.28);
  const slope = `matrix(${Math.cos((turn * Math.PI) / 180)} ${-Math.sin((turn * Math.PI) / 180) * LOW} 0 1 0 0)`;
  const closed = `<g transform="${slope}">${lock(shut)}</g>`;
  const hasp = `<g transform="${slope}"><rect x="-13" y="-72" width="26" height="42" rx="9" fill="url(#gold)"/></g>`;
  const turned = 180 * ease(t, 2.95, 1.1);
  const raised = pulse(t, 2.95, 1.1);
  return `${GLOW}${at(264, mix(700, 620, come), `${chest}<g opacity="${ease(t, 1.75, 0.45)}">${at(lockX, lockY + 26, hasp)}</g>`, { opacity: clamp(come * 1.6) })}
<circle cx="${264 + lockX}" cy="${620 + lockY}" r="150" fill="url(#glow)" opacity="${pulse(t, 2.7, 0.9)}"/>
${at(264 + lockX, 620 + lockY + 26 - 130 * (1 - bring) + 3 * pulse(t, 2.68, 0.3), closed, { scale: 1.05, opacity: ease(t, 1.75, 0.45) })}
${at(672, mix(700, 620, come), ground(98, 0.5 - 0.18 * raised), { opacity: clamp(come * 1.6) })}
${at(672, mix(700, 620, come) - 152 - 40 * raised, hourglass(turned, ease(t, 3.95, 0.5)), { scale: 1.05, opacity: clamp(come * 1.6) })}`;
}

const PLAN = [
  // [path, start, length, width]
  ['M-266 -266H266V266H-266Z', 0.75, 1.3, 7],
  ['M0 -132A132 132 0 0 1 0 132A132 132 0 0 1 0 -132', 1.35, 1, 6],
  ['M0 -132V-266', 1.75, 0.5, 6],
  ['M132 0H266', 1.85, 0.5, 6],
  ['M0 132V266', 1.95, 0.5, 6],
  ['M-132 0H-266', 2.05, 0.5, 6],
  ['M-266 -304H266M-266 -314V-294M266 -314V-294', 1.5, 0.9, 3],
  ['M-304 -266V266M-314 -266H-294M-314 266H-294', 1.6, 0.9, 3],
  ['M-226 -226H-116V-156H-226ZM-226 -191H-116', 2.1, 0.7, 4],
  ['M190 -224A34 34 0 0 1 190 -156A34 34 0 0 1 190 -224M190 -206V-174M174 -190H206', 2.2, 0.7, 4],
  ['M-226 226V150M-200 226V150M-174 226V150M-148 226V150M-122 226V150', 2.3, 0.7, 4],
  ['M122 156H226V226H122ZM122 156L226 226M226 156L122 226', 2.4, 0.7, 4],
  ['M-266 -84H-210A56 56 0 0 1 -266 -28', 2.35, 0.6, 3.5],
  ['M266 84H210A56 56 0 0 1 266 28', 2.45, 0.6, 3.5],
];

/** 5: white lines draw a plan on a soft rose sheet, and a small shield is drawn into its centre. */
function blueprint(t) {
  const come = arrive(t, 0.1, 1);
  const grid = Array.from({ length: 16 }, (_, i) => -300 + i * 40)
    .map((k) => `M${k} -345V345M-345 ${k}H345`)
    .join('');
  const lines = PLAN.map(([path, start, length, width]) =>
    drawn(path, ease(t, start, length), { colour: C.white, width }),
  ).join('');
  const outline = ease(t, 2.85, 0.95);
  const fill = ease(t, 3.6, 0.75);
  const sheet = `<defs><linearGradient id="sheet" x2="1" y2="1"><stop offset="0" stop-color="#F08FAC"/><stop offset="1" stop-color="#DC5583"/></linearGradient><clipPath id="paper"><path d="M-316 -350H316A34 34 0 0 1 350 -316V262L262 350H-316A34 34 0 0 1 -350 316V-316A34 34 0 0 1 -316 -350Z"/></clipPath></defs>
<path d="M-316 -350H316A34 34 0 0 1 350 -316V262L262 350H-316A34 34 0 0 1 -350 316V-316A34 34 0 0 1 -316 -350Z" fill="url(#sheet)" filter="url(#card)"/><path d="${grid}" clip-path="url(#paper)" stroke="#fff" stroke-width="1.5" opacity=".2"/>
<path d="M350 262H284A22 22 0 0 0 262 284V350Z" fill="#FFDCE4" filter="url(#small)"/>`;
  const middle = `<circle r="110" fill="#fff" opacity="${0.94 * fill}"/>${at(0, 2, shield({ lift: '' }), { scale: 0.74, opacity: fill })}${at(0, 2, `<g opacity="${1 - fill}">${drawn(SHIELD, outline, { colour: C.white, width: 8 })}</g>`, { scale: 0.74 })}`;
  return `${GLOW}${at(420, mix(500, 420, come), `${sheet}${lines}${middle}`, { rotate: mix(-5, -2, come), opacity: clamp(come * 1.5) })}`;
}

export default [
  {
    art: trust,
    sounds: [
      ['glide', 0.1],
      ['glide', 0.8, 1.4],
      ['shine', 2.35, 1.7],
      ['chime', 3.95],
    ],
  },
  {
    art: lid,
    sounds: [
      ['glide', 0.4, 1.4],
      ['glide', 1.7, 1.7],
      ['tap', 3.5],
      ['chime', 3.6],
    ],
  },
  {
    art: requirements,
    sounds: [
      ...Array.from({ length: 8 }, (_, i) => ['tap', 0.4 + i * 0.2]),
      ['draw', 2, 2.2],
      ['chime', 4.1],
    ],
  },
  {
    art: care,
    sounds: [
      ['glide', 0.8, 1.1],
      ['tap', 1.92],
      ['tap', 2.86],
      ['glide', 2.95, 1.1],
      ['draw', 3.95, 0.7],
    ],
  },
  {
    art: blueprint,
    sounds: [
      ['draw', 0.8, 1.2],
      ['draw', 1.8, 1.2],
      ['draw', 2.9, 0.9],
      ['chime', 3.85],
    ],
  },
];
