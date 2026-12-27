// The pictures of this post's 30-second video: five scenes, each a function of its own time in
// seconds (0 to 5). The text comes from video.md, and the closing scene is the same in every film.
// Made with the linkedin-video skill, which serves /kit/.
import { arrive, clamp, ease, mix, pulse } from '/kit/motion.js';
import { C, ICON_NAMES, along, at, card, drawn, icon } from '/kit/parts.js';

const GLOW = '<circle cx="420" cy="420" r="440" fill="url(#glow)" opacity=".7"/>';
const bar = (x, y, width, thick = 11) =>
  drawn(`M${x} ${y}h${width}`, 1, { colour: C.line, width: thick });

// The compact is a real round box seen from a little above: every circle of radius r that lies flat
// is an ellipse r * SIN(TILT) high, and the lid turns around the hinge at the back.
const R = 196;
const TILT = (27 * Math.PI) / 180;
const FLAT = R * Math.sin(TILT);
const oval = (y, rx, ry, paint) =>
  `<ellipse cy="${y}" rx="${rx}" ry="${Math.max(0, ry)}" ${paint}/>`;
/** A round slab: the two ovals of its faces and what is between them. */
const slab = (top, bottom, ry, paint) =>
  `${oval(top, R, ry, paint)}<rect x="${-R}" y="${Math.min(top, bottom)}" width="${2 * R}" height="${Math.abs(bottom - top)}" ${paint}/>${oval(bottom, R, ry, paint)}`;
/** Soft light that passes over a round face; `p` 0 to 1. */
const light = (id, y, rx, ry, p) =>
  p <= 0 || p >= 1
    ? ''
    : `<clipPath id="${id}"><ellipse cy="${y}" rx="${rx}" ry="${ry}"/></clipPath><g clip-path="url(#${id})"><g transform="translate(${mix(-330, 330, p)} ${y}) skewX(-24)" fill="#fff"><rect x="-46" y="-260" width="92" height="520" opacity=".34"/><rect x="62" y="-260" width="22" height="520" opacity=".26"/></g></g>`;

/** 1: a closed compact glides in on its card, then opens while light moves across it. */
function compact(t) {
  const come = arrive(t, 0.1, 1.2);
  const angle = (ease(t, 1.5, 2.3) * 107 * Math.PI) / 180;
  const side = Math.sin(TILT - angle);
  const [thick, deep] = [30, 50];
  // Middle of the lid's inner face, and how far its outer face is from it on the screen.
  const inner = -FLAT + R * side;
  const outer = inner - thick * Math.cos(TILT - angle);
  const ry = R * Math.abs(side);
  const ring = (y, part, width, colour = 'url(#gold)') =>
    oval(y, R * part, ry * part, `fill="none" stroke="${colour}" stroke-width="${width}"`);
  const outside = `${slab(outer, inner, ry, 'fill="url(#rose-tube)"')}${ring(inner, 1, 6)}${oval(outer, R, ry, 'fill="url(#rose)"')}${ring(outer, 0.74, 3, '#F3C9D5')}${light('lid', outer, R, ry, ease(t, 0.7, 1.5))}`;
  const inside = `${slab(outer, inner, ry, 'fill="url(#rose-tube)"')}${oval(inner, R, ry, 'fill="url(#plum)"')}${ring(inner, 0.985, 6)}${oval(inner, R * 0.82, ry * 0.82, 'fill="url(#mirror)"')}${ring(inner, 0.82, 5)}
<clipPath id="glass"><ellipse cy="${inner}" rx="${R * 0.81}" ry="${ry * 0.81}"/></clipPath><g clip-path="url(#glass)" fill="#fff"><g transform="translate(-52 ${inner}) skewX(-24)"><rect x="-34" y="-200" width="52" height="400" opacity=".5"/><rect x="34" y="-200" width="14" height="400" opacity=".4"/></g></g>${light('mirror-light', inner, R * 0.81, ry * 0.81, ease(t, 3, 1.4))}`;
  const lid = side > 0 ? outside : inside;
  const pan = `${oval(0, R, FLAT, 'fill="url(#plum)"')}${oval(0, R * 0.985, FLAT * 0.985, 'fill="none" stroke="url(#gold)" stroke-width="6"')}
${oval(3, R * 0.8, FLAT * 0.8, 'fill="#4F1A3D"')}${oval(8, R * 0.775, FLAT * 0.76, 'fill="url(#powder)"')}
${[0.56, 0.37, 0.18].map((part) => oval(8, R * part, FLAT * part, 'fill="none" stroke="#F2A9BD" stroke-width="3" opacity=".55"')).join('')}`;
  const base = `${oval(deep + 26, R * 0.98, FLAT * 0.86, `fill="${C.plum}" opacity=".2" filter="url(#blur)"`)}${slab(0, deep, FLAT, 'fill="url(#plum-tube)"')}
${pan}<rect x="-34" y="${-FLAT - 9}" width="68" height="17" rx="7" fill="url(#gold)"/>`;
  const latch = `<rect x="-27" y="${FLAT + 6}" width="54" height="24" rx="9" fill="url(#gold)"/>`;
  return `<defs>
<linearGradient id="rose-tube"><stop offset="0" stop-color="#A2235F"/><stop offset=".3" stop-color="#EE7BA0"/><stop offset=".6" stop-color="#D6336C"/><stop offset="1" stop-color="#8E1A4B"/></linearGradient>
<linearGradient id="mirror" x2=".9" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#FBE6ED"/><stop offset="1" stop-color="#EBC9DA"/></linearGradient>
<radialGradient id="powder" cx=".42" cy=".36" r=".75"><stop offset="0" stop-color="#FFDCE4"/><stop offset="1" stop-color="#F7B4C6"/></radialGradient></defs>${GLOW}
${at(420, mix(540, 420, come), `${card(620, 740, { r: 48 })}${at(0, mix(10, 162, ease(t, 1.5, 2.3)), base + lid + latch, { scale: 0.97 })}`, { opacity: clamp(come * 1.5) })}`;
}

/** Gift box standing on (0, 0); `open` 0 to 1 lifts its lid a little. */
const gift = (
  open,
) => `<ellipse cy="4" rx="118" ry="16" fill="${C.plum}" opacity=".2" filter="url(#blur)"/>
<rect x="-100" y="-138" width="200" height="138" rx="14" fill="url(#rose)"/><rect x="-100" y="-138" width="200" height="${mix(8, 30, open)}" fill="#8E1A4B" opacity=".4"/>
<rect x="-17" y="-138" width="34" height="138" fill="url(#gold-tube)"/>
<ellipse cy="-150" rx="150" ry="90" fill="url(#glow-gold)" opacity="${open}"/>
${at(
  -114,
  -136 - 30 * open,
  `<g transform="translate(114 0)"><path d="M0 -46C-26 -104 -84 -98 -70 -64C-62 -46 -24 -44 0 -46C26 -104 84 -98 70 -64C62 -46 24 -44 0 -46Z" fill="none" stroke="url(#gold)" stroke-width="13" stroke-linejoin="round"/>
<rect x="-114" y="-46" width="228" height="50" rx="12" fill="url(#rose)" filter="url(#small)"/><rect x="-17" y="-46" width="34" height="50" fill="url(#gold-tube)"/><circle cy="-50" r="13" fill="url(#gold)"/></g>`,
  { rotate: -7 * open },
)}`;

const WAY =
  'M66 168H500C680 168 746 226 746 296S680 424 520 424H250C120 424 46 480 46 556S120 692 240 692H474';
/** The path's three cards: the middle of each, its dot on the path, and when the path gets there. */
const STOPS = [
  [240, 168],
  [500, 424],
  [274, 692],
].map(([x, y]) => {
  const off = Array.from({ length: 401 }, (_, i) => {
    const point = along(WAY, i / 400);
    return Math.hypot(point.x - x, point.y - y);
  });
  return [x, y, off.indexOf(Math.min(...off)) / 400];
});

/** 2: one path draws itself over three cards and stops at a gift box, whose lid lifts. */
function path(t) {
  const p = ease(t, 0.9, 2.5);
  const cards = STOPS.map(([x, y], i) => {
    const come = arrive(t, 0.1 + i * 0.16, 1);
    const lines = `${bar(-104, -52, 130, 13)}${bar(-104, 58, 190)}`;
    return at(x, mix(y + 70, y, come), card(290, 196, { r: 32 }) + lines, {
      opacity: clamp(come * 1.5),
    });
  });
  const dots = STOPS.map(([x, y, when]) => {
    const on = ease(p, when - 0.03, 0.08);
    return at(
      x,
      y,
      `<circle r="21" fill="#fff" stroke="${C.rose}" stroke-width="7"/><circle r="${15 * on}" fill="${C.rose}"/>`,
      {
        scale: 1 + 0.14 * pulse(p, when - 0.03, 0.12),
        opacity: ease(p, when - 0.06, 0.04),
      },
    );
  });
  const box = arrive(t, 0.6, 1);
  return `${GLOW}${cards.join('')}${drawn(WAY, p, { colour: 'url(#rose-wide)', width: 18 })}${dots.join('')}
${at(630, mix(830, 776, box), gift(ease(t, 3.35, 0.95)), {
  scale: 0.9,
  opacity: clamp(box * 1.5),
})}`;
}

/** 3: eleven cards settle into one map, thin lines join them, and the middle one turns rose. */
function map(t) {
  const spots = [
    ...[114, 318, 522, 726].map((x, i) => [x, i % 2 ? 142 : 172]),
    ...[196, 420, 644].map((x, i) => [x, i === 1 ? 420 : 414 + (i - 1) * 14]),
    ...[114, 318, 522, 726].map((x, i) => [x, i % 2 ? 698 : 668]),
  ];
  const middle = 5;
  const joins = '0-1 1-2 2-3 0-4 1-4 1-5 2-5 2-6 3-6 4-5 5-6 4-7 4-8 5-8 5-9 6-9 6-10 7-8 8-9 9-10';
  const lines = joins.split(' ').map((join, i) => {
    const [[ax, ay], [bx, by]] = join.split('-').map((k) => spots[k]);
    return drawn(`M${ax} ${ay}L${bx} ${by}`, ease(t, 1.9 + i * 0.045, 0.7), {
      colour: '#E8BFCC',
      width: 5,
    });
  });
  const fill = ease(t, 3.4, 0.8);
  const cards = spots.map(([x, y], i) => {
    const come = arrive(t, 0.1 + ((i * 4) % 11) * 0.09, 1.2);
    const lit = i === middle;
    // Each card floats in from its own side of the map.
    const [fromX, fromY] = [x + (x - 420) * 0.35, y + (y - 420) * 0.35 + 60];
    const face = `${card(142, 128, { r: 32, lift: 'small' })}${lit ? `<rect x="-71" y="-64" width="142" height="128" rx="32" fill="url(#rose)" opacity="${fill}"/>` : ''}${icon(ICON_NAMES[i], 64, i % 3 === 1 ? C.plum : C.rose)}${lit ? `<g opacity="${fill}">${icon(ICON_NAMES[i], 64, C.white)}</g>` : ''}`;
    return at(mix(fromX, x, come), mix(fromY, y, come), face, {
      scale: lit ? mix(1, 1.2, fill) : 1,
      opacity: clamp(come * 1.5),
    });
  });
  return `${GLOW}${lines.join('')}${cards.join('')}`;
}

/** 4: four cards slide into a row, and a rose line runs through them and lights each in turn. */
function order(t) {
  const [y, track] = [420, 516];
  const run = ease(t, 1.5, 2.6);
  const head = mix(-20, 860, run);
  const cards = ['lipstick', 'bag', 'box', 'door'].map((name, i) => {
    const x = 108 + i * 208;
    const come = arrive(t, 0.1 + i * 0.18, 1.1);
    const on = clamp((head - x + 40) / 90);
    const face = `${card(184, 316, { r: 36 })}<rect x="-92" y="-158" width="184" height="316" rx="36" fill="none" stroke="${C.rose}" stroke-width="5" opacity="${on}"/>
<circle cy="-42" r="66" fill="${C.blush}" opacity="${on}"/>${at(0, -42, `<g opacity="${1 - on}">${icon(name, 90, '#CDB5AC')}</g><g opacity="${on}">${icon(name, 90, i % 2 ? C.plum : C.rose)}</g>`, { scale: 1 + 0.07 * Math.sin(Math.PI * on) })}`;
    return {
      x,
      reached: clamp((head - x + 6) / 40),
      svg: at(mix(x + 260, x, come), y, face, { opacity: clamp(come * 1.5) }),
    };
  });
  const dots = cards.map(({ x, reached }) =>
    at(
      x,
      track,
      `<circle r="19" fill="#fff" stroke="${C.rose}" stroke-width="7"/><circle r="8" fill="${C.rose}"/>`,
      { scale: mix(0.6, 1, reached), opacity: reached },
    ),
  );
  const line =
    head > -4 ? drawn(`M-4 ${track}H${Math.min(head, 844)}`, 1, { colour: C.rose, width: 13 }) : '';
  return `${GLOW}${cards.map(({ svg }) => svg).join('')}${line}${dots.join('')}`;
}

// The jigsaw: neighbours share one and the same edge, so the rose piece is exactly the gap's shape.
const CELL = 204;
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
/** Points of the edge that starts at corner (column, row); `way` is the side of its knob, 0 for none. */
function edge(column, row, down, way) {
  return KNOB.map(([along_, out]) => {
    const [a, b] = [along_ * CELL, out * way * CELL];
    return down ? [column * CELL + b, row * CELL + a] : [column * CELL + a, row * CELL + b];
  });
}
const across = (column, row) =>
  edge(column, row, false, row % 3 === 0 ? 0 : (column + row) % 2 ? 1 : -1);
const downwards = (column, row) =>
  edge(column, row, true, column % 3 === 0 ? 0 : (column + row) % 2 ? -1 : 1);
function piece(column, row) {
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
        .map((point) => point.join(' '))
        .join(' ')}`,
  );
  return `M${sides[0][0].join(' ')}${curves.join('')}Z`;
}
const PIECES = [0, 1, 2].flatMap((row) =>
  [0, 1, 2].map((column) => ({ column, row, shape: piece(column, row) })),
);

/** 5: a jigsaw misses its middle piece; the rose one slides in and clicks into place. */
function jigsaw(t) {
  const size = CELL * 3;
  const come = arrive(t, 0.1, 1.1);
  const slide = ease(t, 1.1, 1.8);
  const press = ease(t, 2.95, 0.4);
  const isGap = ({ column, row }) => column === 1 && row === 1;
  const white = PIECES.filter((one) => !isGap(one))
    .map(({ shape }) => `<path d="${shape}" fill="#fff" stroke="#EBD6CB" stroke-width="4"/>`)
    .join('');
  const board = `<clipPath id="board"><rect width="${size}" height="${size}" rx="46"/></clipPath>
<g filter="url(#card)"><g clip-path="url(#board)">${white}</g></g>
<rect width="${size}" height="${size}" rx="46" fill="none" stroke="${C.border}" stroke-width="3"/>`;
  const rose = `<path d="${PIECES.find(isGap).shape}" transform="translate(${-size / 2} ${-size / 2})" fill="${C.rose}" stroke="${C.rose}" stroke-width="1.5"`;
  const place = { scale: mix(1.1, 1, press), rotate: mix(16, 0, slide) };
  const [x, y] = [mix(300, 0, slide), mix(330, 0, slide)];
  const seen = ease(t, 0.8, 0.6);
  return `${GLOW}${at(420, mix(480, 420, come), at(-size / 2, -size / 2, board), { opacity: clamp(come * 1.5) })}
<circle cx="420" cy="420" r="${mix(120, 300, ease(t, 3.25, 1))}" fill="url(#glow)" opacity="${pulse(t, 3.2, 1.1)}"/>
${at(420 + x, 420 + y, `${rose} filter="url(#card)"/>`, { ...place, opacity: seen * (1 - press) })}
${at(420 + x, 420 + y, `${rose}/>`, { ...place, opacity: seen })}`;
}

export default [
  {
    art: compact,
    sounds: [
      ['glide', 0.1],
      ['shine', 0.8, 1.4],
      ['tap', 1.5],
      ['glide', 1.7, 2],
      ['chime', 3.6],
    ],
  },
  {
    art: path,
    sounds: [
      ['glide', 0.1],
      ['draw', 0.9, 2.5],
      ['tap', 3.4],
      ['chime', 3.6],
    ],
  },
  {
    art: map,
    sounds: [
      ...Array.from({ length: 11 }, (_, i) => ['tap', 0.65 + i * 0.09]),
      ['draw', 1.9, 1.5],
      ['chime', 3.6],
    ],
  },
  {
    art: order,
    sounds: [
      ['glide', 0.1, 1.4],
      ['draw', 1.5, 2.6],
      ...[2.25, 2.65, 2.97, 3.4].map((at) => ['tap', at]),
    ],
  },
  {
    art: jigsaw,
    sounds: [
      ['glide', 1.1, 1.8],
      ['tap', 3.25],
      ['chime', 3.35],
    ],
  },
];
