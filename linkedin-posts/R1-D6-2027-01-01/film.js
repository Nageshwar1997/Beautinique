// The pictures of this post's 30-second video: five scenes, each a function of its own time in
// seconds (0 to 5). The text comes from video.md, and the closing scene is the same in every film.
// Made with the linkedin-video skill, which serves /kit/.
import { arrive, clamp, ease, mix, pulse } from '/kit/motion.js';
import {
  C,
  EYE,
  GLOW,
  along,
  at,
  bar,
  box,
  card,
  drawn,
  ground,
  key,
  laptop,
  onto,
  plain,
  solid,
  tick,
  tube,
} from '/kit/parts.js';
import { area, hull, poly, sheet, spin, view } from '/kit/solid.js';

const ROSE_BOX = { top: '#E8608F', front: C.rose, left: C.berry, right: C.berry };
const PLUM_BOX = { top: '#9A4B7F', front: C.plum, left: '#5E1F48', right: '#5E1F48' };
const GOLD_BOX = { top: '#F8EBD7', front: '#E0BF89', left: '#C99B45', right: '#C99B45' };

/** 1: a small arm lowers a white block onto a foundation with rose edges, and lets it go. */
function foundation(t) {
  const come = arrive(t, 0.1, 0.9);
  const see = view(EYE);
  const place = (point) => see(spin(point, 22));
  const [w, d, base] = [212, 128, 104];
  const [bw, bh, bd, beam] = [98, 116, 78, 442];
  const x = mix(-112, 0, ease(t, 0.65, 1.05));
  const lower = ease(t, 1.55, 1.5);
  const low = base + 176 * (1 - lower);
  const free = 15 * ease(t, 3.15, 0.45);
  const grip = low + bh + 84 * ease(t, 3.5, 0.85);

  // Its rose edges: the outline, and the three edges that meet in the corner nearest to you.
  const corners = [-w, w].flatMap((a) => [0, base].flatMap((b) => [-d, d].map((c) => [a, b, c])));
  const inner = [
    [w, base, d],
    [-w, 0, d],
    [-w, base, -d],
  ].map((end) => poly([[-w, base, d], end].map(place), true));
  const block = box([x - bw, low, -bd], [x + bw, low + bh, bd], place);
  const [sx, sy] = place([x, base, 0]);
  const claw = (side) => {
    const near = x + side * (bw + 2 + free);
    const far = near + side * 13;
    return box(
      [Math.min(near, far), grip - 40, -14],
      [Math.max(near, far), grip + 8, 14],
      place,
      PLUM_BOX,
      4,
    );
  };
  const cable = poly([place([x, grip + 16, 0]), place([x, beam, 0])], true);
  return `${GLOW}${at(
    430,
    mix(720, 670, come),
    `${at(0, 26, ground(330, 0.42))}<g filter="url(#small)">${box([-w, 0, -d], [w, base, d], place)}</g>
<path d="${poly(hull(corners.map(place)))}${inner.join('')}" fill="none" stroke="${C.rose}" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/>
${at(sx, sy - 6, ground(mix(90, 128, lower), 0.45 * lower))}${claw(1)}<g filter="url(#small)">${block}</g>${claw(-1)}
<path d="${cable}" stroke="#C99B45" stroke-width="6" stroke-linecap="round"/>${box([x - bw - free - 14, grip + 4, -10], [x + bw + free + 14, grip + 17, 10], place, PLUM_BOX, 4)}
${box([-322, 0, -44], [-250, 16, 44], place)}${box([-302, 16, -17], [-268, beam, 17], place, GOLD_BOX, 4)}<g filter="url(#small)">${box([x - 34, beam - 14, -24], [x + 34, beam + 4, 24], place, PLUM_BOX, 4)}${box([-350, beam, -20], [92, beam + 36, 20], place, ROSE_BOX, 6)}</g>`,
    { scale: 1.1, opacity: clamp(come * 1.6) },
  )}`;
}

const LEAF = 'M0 0C-66 -46 -72 -136 0 -214C72 -136 66 -46 0 0Z';
const STEM = 'M0 6C-8 -58 16 -122 3 -206';
/** 2: a rose plant grows from a white pot on a level shelf and opens two leaves. */
function plant(t) {
  const come = arrive(t, 0.1, 0.9);
  const grown = ease(t, 0.75, 2.1);
  const open = ease(t, 2.35, 1.75);
  const tip = along(STEM, grown);
  const size = 0.24 * ease(t, 1.1, 1.2) + 0.76 * open;
  const leaf = (side) =>
    at(
      tip.x,
      tip.y + 5,
      `<path d="${LEAF}" fill="url(#rose)"/><path d="M0 0C${side * 72} -46 ${side * 72} -136 0 -214Z" fill="#8E1A4B" opacity=".2"/><path d="M0 -8V-176" stroke="#F6B9CA" stroke-width="4" stroke-linecap="round" opacity=".75"/>`,
      { scale: size * (side < 0 ? 0.92 : 1), rotate: side * mix(9, 57, open) },
    );
  const pot = `<path d="M-98 34L-76 204A76 23 0 0 0 76 204L98 34Z" fill="url(#cream-tube)"/><path d="M-98 40A98 30 0 0 0 98 40L96 56A96 30 0 0 1 -96 56Z" fill="#8E1A4B" opacity=".08"/>
${tube(118, 0, 38, 'url(#cream-tube)', '#FFFFFF')}<ellipse cy="2" rx="102" ry="29" fill="#E6D1C5"/><ellipse cy="7" rx="98" ry="25" fill="#524C47"/>`;
  return `${GLOW}<circle cx="420" cy="270" r="330" fill="url(#glow-gold)" opacity="${0.75 * open}"/>
${at(420, mix(710, 660, come), `${at(0, 74, ground(300, 0.32))}${solid(sheet(660, 230, 30), 30, view(EYE), { side: '#EAD8CD', face: '#FFFBF9' })}${at(0, 0, ground(104, 0.55))}${at(0, -206, `<g filter="url(#small)">${pot}</g>${at(0, 4, drawn(STEM, grown, { colour: C.berry, width: mix(7, 13, grown) }))}<g filter="url(#small)" opacity="${clamp(size * 12)}">${leaf(-1)}${leaf(1)}</g>`)}`, { opacity: clamp(come * 1.6) })}`;
}

/** 3: a rose button on a laptop presses itself once, and a ring of light spreads from it. */
function command(t) {
  const come = arrive(t, 0.1, 1);
  const button = arrive(t, 0.85, 0.8);
  const down = pulse(t, 1.95, 0.75);
  const wave = clamp((t - 2.25) / 2);
  const out = 1 - (1 - wave) ** 2.4;
  const lit = ease(t, 2.25, 0.8);
  const ringOf = (grow, width, colour, strength) =>
    `<rect x="${-156 - grow}" y="${-66 - grow}" width="${312 + 2 * grow}" height="${132 + 2 * grow}" rx="${46 + grow}" fill="none" stroke="${colour}" stroke-width="${width}" opacity="${strength * (1 - wave) ** 1.4}"/>`;
  const rings =
    wave > 0 && wave < 1
      ? ringOf(out * 215, mix(46, 20, wave), '#FFB9CC', 0.45) +
        ringOf(out * 215, 5, '#FF789C', 0.85)
      : '';
  const dots = [C.rose, '#E0BF89', C.plum]
    .map(
      (colour, i) =>
        `<circle cx="${-262 + i * 24}" cy="-146" r="7" fill="${colour}" opacity=".85"/>`,
    )
    .join('');
  const screen = `${dots}<ellipse rx="280" ry="150" fill="url(#glow)" opacity="${lit}"/>${at(0, 8, `<rect x="-156" y="${-60 + 14 * (1 - down)}" width="312" height="132" rx="46" fill="#8E1A4B" opacity=".9"/>${at(0, 9 * down, `<rect x="-156" y="-66" width="312" height="132" rx="46" fill="url(#rose)"/><rect x="-140" y="-58" width="280" height="52" rx="26" fill="#fff" opacity=".13"/><path d="M-62 -30L-26 0L-62 30M2 32H64" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>`)}`, { scale: mix(0.8, 1, button) - 0.03 * down, opacity: clamp(button * 1.8) })}`;
  return `${GLOW}${at(420, mix(450, 410, come), `${at(0, 250, ground(360, 0.36))}${laptop(630, screen)}${at(0, 8, rings)}`, { opacity: clamp(come * 1.6) })}`;
}

/** 4: four rose ticks light up above a white gate, it opens, and a white card passes through. */
function checks(t) {
  const come = arrive(t, 0.1, 0.9);
  const see = view(EYE);
  // Along x the card moves, a little towards you; along z the gate stands.
  const place = (point) => see(spin(point, -32));
  const open = 76 * ease(t, 2.75, 0.65);
  const x = mix(-310, -196, ease(t, 0.3, 1.15)) + 414 * ease(t, 3.05, 1.35);
  const post = (z) => box([-32, 0, z], [32, 300, z + 78], place);
  const flaps = { front: '#FFF1F4', right: '#F6B9CA', left: '#F6B9CA', top: '#FFE5EA' };
  const flap = (from, to) =>
    to - from > 1 ? box([-7, 22, from], [7, 276, to], place, flaps, 3) : '';
  const paper = `<rect x="-78" y="-58" width="44" height="44" rx="13" fill="url(#rose)"/>${bar(-20, -46, 92)}${bar(-20, -24, 60)}${bar(-78, 14, 150)}${bar(-78, 40, 108)}`;
  const [cx, cy] = place([x, 14, 0]);
  const pass = `${at(cx, cy, ground(112, 0.42))}<g filter="url(#small)">${box([x - 96, 14, -6], [x + 96, 168, 6], place, {}, 10)}</g>${onto(place, [x, 91, 8], [1, 0, 0], [0, -1, 0], paper)}`;
  const ticks = [0, 1, 2, 3].map((i) =>
    at(
      -108 + i * 72,
      0,
      `<circle r="25" fill="#F6E9E1"/>${tick(ease(t, 1.35 + i * 0.32, 0.6), 27)}`,
    ),
  );
  const top = place([0, 344, 0])[1];
  const stand = [-38, 38]
    .map(
      (side) =>
        `<rect x="${side - 5}" y="${top - 52}" width="10" height="60" fill="url(#gold-tube)"/>`,
    )
    .join('');
  return `${GLOW}${at(
    420,
    mix(680, 630, come),
    `${at(0, 40, ground(390, 0.36))}${solid(sheet(740, 350, 70), 24, place, { side: '#EAD8CD', face: '#FFFBF9' })}
${at(...place([0, 0, 0]), ground(190, 0.3))}${post(-154)}${x < 0 ? pass : ''}${flap(-76, -open)}${flap(open, 76)}${x < 0 ? '' : pass}${post(76)}${stand}<g filter="url(#small)">${box([-32, 300, -154], [32, 344, 154], place)}</g>
${at(0, top - 92, card(330, 92, { r: 46 }) + ticks.join(''))}`,
    { opacity: clamp(come * 1.6), scale: 1.05 },
  )}`;
}

const [INNER, OUTER, RISE, DEEP] = [130, 196, 262, 42];
/** The arch of the gate: from its left foot over the top to its right foot. */
const arch = (r, z) => [
  [-r, 0, z],
  ...Array.from({ length: 41 }, (_, i) => {
    const angle = (i / 40) * Math.PI;
    return [-Math.cos(angle) * r, RISE + Math.sin(angle) * r, z];
  }),
  [r, 0, z],
];

/** 5: a key glides into a rose gate and turns once, and the gate opens on warm light. */
function lesson(t) {
  const come = arrive(t, 0.1, 0.9);
  const see = view(EYE);
  const place = (point) => see(spin(point, 34));
  const open = ease(t, 2.85, 1.45);
  const turned = 180 * ease(t, 1.95, 0.85);
  const outline = (r, z) => arch(r, z).map(place);

  // A leaf hangs on its own side of the arch and swings away from you.
  const leaf = (side) => {
    const angle = (98 * open * Math.PI) / 180;
    const hang = ([far, y]) =>
      place([side * (INNER - far * Math.cos(angle)), y, -DEEP - far * Math.sin(angle)]);
    const rim = Array.from({ length: 21 }, (_, i) => {
      const x = INNER * Math.cos((i / 20) * (Math.PI / 2));
      return [INNER - x, RISE + Math.sqrt(INNER ** 2 - x ** 2)];
    });
    const shape = [[0, 0], ...rim, [INNER, 0]].map(hang);
    const outside = area(shape) * side < 0;
    const panel = [[24, 28], ...rim.map(([far, y]) => [24 + far * 0.68, y - 34]), [112, 28]];
    return `${plain(shape, outside ? '#E8608F' : '#8E1A4B', 2)}<path d="${poly(panel.map(hang))}" fill="none" stroke="${outside ? '#FFB9CC' : C.berry}" stroke-width="4" stroke-linejoin="round"/>`;
  };

  const lockAt = [(INNER + OUTER) / 2, 205, DEEP];
  const size = 0.8;
  const away = mix(250, -46, ease(t, 0.75, 1.15));
  const [s, c] = [Math.sin((turned * Math.PI) / 180), Math.cos((turned * Math.PI) / 180)];
  const blade = (shift, picture) =>
    onto(
      place,
      [lockAt[0] + c * shift, lockAt[1] + s * shift, DEEP + away],
      [0, 0, size],
      [s * size, -c * size, 0],
      picture,
    );
  const keys = `<clipPath id="outside"><rect x="${Math.max(-8, -away / size)}" y="-90" width="420" height="180"/></clipPath>
${[-4, -2, 0, 2].map((shift) => blade(shift, `<g clip-path="url(#outside)">${key()}<g opacity=".45">${key().replaceAll('url(#gold)', '#8F661F').replaceAll('#FFF3D6', '#8F661F')}</g></g>`)).join('')}${blade(4, `<g clip-path="url(#outside)">${key()}</g>`)}`;
  const lock = onto(
    place,
    lockAt,
    [1, 0, 0],
    [0, -1, 0],
    '<circle r="29" fill="url(#gold)"/><circle r="22" fill="#F8EBD7"/><circle cy="-4" r="8" fill="#8E1A4B"/><path d="M-4 -2L-7 14H7L4 -2Z" fill="#8E1A4B"/>',
  );
  const floor = [
    [-INNER, 0, DEEP],
    [INNER, 0, DEEP],
    [INNER, 0, -DEEP],
    [-INNER, 0, -DEEP],
  ].map(place);
  const beam = [
    [-INNER, 0, DEEP],
    [INNER, 0, DEEP],
    [INNER + 60, 0, 330],
    [-INNER - 60, 0, 330],
  ].map(place);
  return `<defs><linearGradient id="warm" x2="0" y2="1"><stop offset="0" stop-color="#F6DDAF"/><stop offset=".55" stop-color="#FFF3D6"/><stop offset="1" stop-color="#FFFBF2"/></linearGradient><linearGradient id="beam" x2=".35" y2="1"><stop offset="0" stop-color="#F6DDAF" stop-opacity=".95"/><stop offset="1" stop-color="#F6DDAF" stop-opacity="0"/></linearGradient><clipPath id="doorway"><path d="${poly(outline(INNER, DEEP))}"/></clipPath></defs>${GLOW}
${at(
  400,
  mix(690, 640, come),
  `<circle cx="-10" cy="-250" r="400" fill="url(#glow-gold)" opacity="${open}"/>${at(0, 14, ground(270, 0.45))}<path d="${poly(beam)}" fill="url(#beam)" opacity="${open}"/>
<path d="${poly(hull([...outline(OUTER, DEEP), ...outline(OUTER, -DEEP)]))}" fill="${C.berry}"/><g clip-path="url(#doorway)"><path d="${poly(outline(INNER, DEEP))}" fill="#A2235F"/>${plain(floor, '#F8EBD7')}${plain(outline(INNER, -DEEP), 'url(#warm)')}${leaf(1)}${leaf(-1)}</g>
<path d="${poly([...outline(OUTER, DEEP), ...outline(INNER, DEEP).reverse()])}" fill="url(#rose)" stroke="#E8608F" stroke-width="3"/>${lock}<g filter="url(#small)" opacity="${clamp((t - 0.6) * 2.5)}">${keys}</g>`,
  { scale: 1.14, opacity: clamp(come * 1.6) },
)}`;
}

export default [
  {
    art: foundation,
    sounds: [
      ['glide', 0.65, 1.1],
      ['glide', 1.6, 1.5],
      ['tap', 3],
      ['chime', 3.15],
      ['glide', 3.45, 0.9],
    ],
  },
  {
    art: plant,
    sounds: [
      ['draw', 0.8, 2],
      ['glide', 2.4, 1.6],
      ['shine', 2.6, 1.5],
      ['chime', 3.5],
    ],
  },
  {
    art: command,
    sounds: [
      ['glide', 0.8, 0.8],
      ['tap', 2.2],
      ['shine', 2.3, 1.6],
      ['chime', 2.45],
    ],
  },
  {
    art: checks,
    sounds: [
      ['glide', 0.35, 1.1],
      ...[0, 1, 2, 3].map((i) => ['tap', 1.65 + i * 0.32]),
      ['glide', 2.75, 0.7],
      ['glide', 3.1, 1.3],
      ['chime', 3.9],
    ],
  },
  {
    art: lesson,
    sounds: [
      ['glide', 0.8, 1.1],
      ['tap', 1.85],
      ['tap', 2.7],
      ['glide', 2.9, 1.4],
      ['shine', 3, 1.5],
      ['chime', 3.7],
    ],
  },
];
