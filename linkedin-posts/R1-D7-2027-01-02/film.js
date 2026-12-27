// The pictures of this post's 30-second video: five scenes, each a function of its own time in
// seconds (0 to 5). The text comes from video.md, and the closing scene is the same in every film.
// Made with the linkedin-video skill, which serves /kit/.
import { arrive, clamp, ease, mix, pulse } from '/kit/motion.js';
import {
  C,
  EYE,
  GLOW,
  at,
  bar,
  bow,
  card,
  drawn,
  ground,
  icon,
  onto,
  parcel,
  seal,
  shield,
  solid,
} from '/kit/parts.js';
import { hull, poly, ring, sheet, spin, view } from '/kit/solid.js';

/** 1: seven white parcels slide into a neat row, and a rose ribbon ties itself around each one. */
function row(t) {
  const come = arrive(t, 0.05, 0.9);
  const see = view(EYE);
  const turn = 46;
  const place = (point) => see(spin(point, turn));
  const parcels = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const p = ease(t, 0.3 + i * 0.17, 0.95);
    const tied = ease(t, 1.65 + i * 0.22, 0.75);
    const knot = arrive(t, 2.25 + i * 0.22, 0.6);
    const [x, y] = place([(i - 3) * 156, 0, 230 * (1 - p)]);
    const picture = `${at(0, 4, ground(128, 0.4))}${parcel(turn, { tied, white: true })}${at(0, -146, bow(), { scale: 0.62 * knot, opacity: clamp(knot * 3) })}`;
    return at(x, y, picture, { scale: 0.59, opacity: clamp(p * 2.5) });
  });
  const base = solid(sheet(1130, 190, 60), 22, place, { side: '#EAD8CD', face: '#FFFBF9' });
  return `${GLOW}${at(420, mix(530, 480, come), `${at(0, 40, ground(370, 0.3))}${base}${parcels.reverse().join('')}`, { opacity: clamp(come * 1.6), scale: 0.98 })}`;
}

// The track lies on the ground: points [x, z] at even steps, 1 px of the ground apart.
const TRACK = (() => {
  const curve = (x) => [x, 122 * Math.sin((x / 340) * 2.75)];
  const points = [curve(-340)];
  for (let x = -340; x <= 340; x += 0.1) {
    const [last, next] = [points[points.length - 1], curve(x)];
    if (Math.hypot(next[0] - last[0], next[1] - last[1]) >= 1) points.push(next);
  }
  return points;
})();
/** Outline of a strip of the track, `half` px to each side, from point `from` to `to`. */
const strip = (points, half, from = 0, to = points.length - 1, every = 6) => {
  const sides = [[], []];
  for (let i = from; i <= to; i += 1) {
    const [a, b] = [points[Math.max(0, i - 3)], points[Math.min(points.length - 1, i + 3)]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [nx, nz] = [(b[1] - a[1]) / length, (a[0] - b[0]) / length];
    if ((i - from) % every && i !== to) continue;
    sides[0].push([points[i][0] + nx * half, points[i][1] + nz * half]);
    sides[1].push([points[i][0] - nx * half, points[i][1] - nz * half]);
  }
  return [...sides[0], ...sides[1].reverse()];
};

/** 2: white parcels move in one calm line along a single rose track. */
function track(t) {
  const see = view(40);
  const flat = (points, y) => poly(points.map(([x, z]) => see([x, y, z])));
  const grown = Math.max(8, Math.round((TRACK.length - 1) * ease(t, 0.1, 1.3)));
  const shown = ease(t, 0.1, 0.4);
  const way = 560 * (1 - ease(t, 0.35, 4.05));
  const parcels = [0, 1, 2, 3].map((i) => {
    const s = 92 + i * ((TRACK.length - 184) / 3) - way;
    if (s < 4) return '';
    const spot = Math.round(s);
    const part = s - Math.floor(s);
    const [a, b] = [TRACK[Math.floor(s)], TRACK[Math.min(TRACK.length - 1, Math.floor(s) + 1)]];
    const [before, after] = [
      TRACK[Math.max(0, spot - 24)],
      TRACK[Math.min(TRACK.length - 1, spot + 24)],
    ];
    const turn = (-Math.atan2(after[1] - before[1], after[0] - before[0]) * 180) / Math.PI;
    const [x, z] = [mix(a[0], b[0], part), mix(a[1], b[1], part)];
    const [sx, sy] = see([x, 16, z]);
    return {
      z,
      picture: at(sx, sy, `${at(0, 8, ground(132, 0.5))}${parcel(turn, { white: true, see })}`, {
        scale: 0.56,
        opacity: clamp((s - 4) / 60),
      }),
    };
  });
  const middle = TRACK.filter((_, i) => i > 20 && i < grown - 20 && i % 6 === 0);
  const line =
    middle.length > 1
      ? poly(
          middle.map(([x, z]) => see([x, 0, z])),
          true,
        )
      : '';
  const bed = strip(TRACK, 66, 0, grown);
  return `${GLOW}${at(
    430,
    450,
    `<g opacity="${shown}">${at(0, 60, ground(380, 0.3))}
<path d="${flat(bed, -22)}" fill="#E3CFC5" stroke="#E3CFC5" stroke-width="16" stroke-linejoin="round"/><path d="${flat(bed, -10)}" fill="#EAD8CD" stroke="#EAD8CD" stroke-width="16" stroke-linejoin="round"/><path d="${flat(bed, 0)}" fill="#FFFBF9" stroke="#FFFBF9" stroke-width="16" stroke-linejoin="round"/>
<path d="${flat(strip(TRACK, 49, 0, grown), 0)}" fill="url(#rose)" stroke="${C.rose}" stroke-width="7" stroke-linejoin="round"/><path d="${line}" fill="none" stroke="#FFB9CC" stroke-width="4" stroke-linecap="round" opacity=".8"/></g>${parcels
      .filter(Boolean)
      .sort((a, b) => a.z - b.z)
      .map(({ picture }) => picture)
      .join('')}`,
  )}`;
}

/** 3: three white cards turn over one after another: a plus, a hammer and a tick. */
function cards(t) {
  const sides = [
    ['plus', C.rose, '#FFE5EA'],
    ['hammer', C.plum, '#F3E3EE'],
    ['tick', '#A87A25', '#F8EBD7'],
  ].map(([name, colour, tint], i) => {
    const come = arrive(t, 0.1 + i * 0.13, 0.9);
    const over = ease(t, 1.15 + i * 0.85, 1.05);
    const angle = Math.PI * over;
    const front = over > 0.5;
    const wide = Math.max(0.012, Math.abs(Math.cos(angle)));
    const face = front
      ? `${card(232, 324, { r: 34, lift: '' })}<circle cy="-42" r="76" fill="${tint}"/>${at(0, -42, icon(name, 92, colour))}${bar(-62, 82, 124)}${bar(-40, 112, 80)}`
      : `${card(232, 324, { r: 34, lift: '' })}<rect x="-94" y="-140" width="188" height="280" rx="22" fill="#FFF1F4" stroke="#F6B9CA" stroke-width="2"/>${[
          0, 1, 2,
        ]
          .map(
            (k) =>
              `<path d="M0 ${-64 + k * 26}L${64 - k * 26} 0L0 ${64 - k * 26}L${-64 + k * 26} 0Z" fill="none" stroke="#F6B9CA" stroke-width="4" stroke-linejoin="round"/>`,
          )
          .join('')}`;
    const up = Math.sin(angle);
    const shade = front ? 0 : 0.1 * up;
    return at(
      138 + i * 282,
      mix(470, 420, come) - 18 * up,
      `${at(0, 196 + 18 * up, ground(mix(118, 84, up), 0.4))}<g transform="scale(${wide * (1 + 0.05 * up)} ${1 + 0.05 * up})" filter="url(#small)">${face}<rect x="-116" y="-162" width="232" height="324" rx="34" fill="#8E1A4B" opacity="${shade}"/></g>`,
      { opacity: clamp(come * 1.6) },
    );
  });
  return `${GLOW}${sides.join('')}`;
}

/** 4: a gold wax seal presses onto a white parcel, and a small plum shield settles beside it. */
function proof(t) {
  const come = arrive(t, 0.1, 0.9);
  const see = view(EYE);
  const turn = 22;
  const size = 1.9;
  const press = ease(t, 0.85, 1.15);
  const pressed = pulse(t, 1.9, 0.5);
  const front = (z) => (point) => see(spin([point[0], point[1], point[2] + z], turn));
  const stamp = onto(
    front(mix(190, 0, press)),
    [0, 74, 82],
    [1, 0, 0],
    [0, -1, 0],
    at(0, 0, seal(47), { scale: mix(1.25, 1, press) - 0.03 * pressed, rotate: mix(-24, 0, press) }),
  );
  const shadow = onto(
    front(0),
    [0, 74, 81],
    [1, 0, 0],
    [0, -1, 0],
    `<circle cx="${mix(26, 1, press)}" cy="${mix(44, 5, press)}" r="${mix(58, 49, press)}" fill="#8E1A4B" opacity="${mix(0.05, 0.3, press) * ease(t, 0.8, 0.4)}"/>`,
  );
  const wave = clamp((t - 1.95) / 1.2);
  const light =
    wave > 0 && wave < 1
      ? onto(
          front(0),
          [0, 74, 83],
          [1, 0, 0],
          [0, -1, 0],
          `<circle r="${mix(50, 92, 1 - (1 - wave) ** 2)}" fill="none" stroke="#E0BF89" stroke-width="${mix(9, 2, wave)}" opacity="${0.8 * (1 - wave)}"/>`,
        )
      : '';
  const fall = ease(t, 2.45, 1.25);
  const check = ease(t, 3.55, 0.7);
  return `${GLOW}<circle cx="330" cy="440" r="330" fill="url(#glow-gold)" opacity="${0.7 * ease(t, 1.9, 0.9)}"/>
${at(318, mix(660, 610, come), `${at(0, 6, ground(168, 0.45))}<g filter="url(#small)">${parcel(turn, { white: true })}</g>${shadow}${light}<g opacity="${ease(t, 0.75, 0.4)}">${stamp}</g>`, { scale: size, opacity: clamp(come * 1.6) })}
${at(704, 668, `${at(0, 2, ground(mix(60, 92, fall), 0.45 * fall))}${at(0, mix(-330, -96, fall), `${shield({ edge: 10 })}${drawn('M-38 2L-10 30L42 -30', check, { colour: '#FFFFFF', width: 15 })}`, { scale: 0.78, rotate: mix(12, 0, fall), opacity: ease(t, 2.4, 0.5) })}`)}`;
}

const ISLAND = 385;
// The path runs from the front edge over the island to its far edge.
const PATH = Array.from({ length: 121 }, (_, i) => {
  const u = i / 120;
  return [34 + 118 * Math.sin(u * 4.1 - 0.55), 400 - 800 * u];
});
/** 5: a signpost turns its rose arrow toward a clear path, and soft light runs along the path. */
function sign(t) {
  const come = arrive(t, 0.05, 0.9);
  const see = view(30, 2100);
  const flat = (points) => points.map(([x, z]) => see([x, 0, z]));
  const post = arrive(t, 0.55, 0.8);
  const turn = mix(-158, 21, ease(t, 1.2, 1.5));
  const foot = [-176, 62];
  const place = ([x, y, z]) => {
    const [a, b, c] = spin([x, y, z], turn);
    return see([a + foot[0], b, c + foot[1]]);
  };
  const board = [
    [-84, 292],
    [150, 292],
    [214, 340],
    [150, 388],
    [-84, 388],
  ];
  const face = (z) => board.map(([x, y]) => place([x, y, z]));
  const seen = Math.cos((turn * Math.PI) / 180) > 0 ? 1 : -1;
  const outline = poly(face(13 * seen));
  const arrow = `<path d="${poly(hull([...face(13), ...face(-13)]))}" fill="${C.berry}" stroke="${C.berry}" stroke-width="10" stroke-linejoin="round"/><path d="${outline}" fill="#DB4478" stroke="#DB4478" stroke-width="10" stroke-linejoin="round"/>${onto(place, [0, 340, 13 * seen], [1, 0, 0], [0, -1, 0], '<path d="M-54 0H136M100 -27L138 0L100 27" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>')}`;

  const run = mix(-0.2, 1.25, ease(t, 2.6, 1.75));
  const lights = Array.from({ length: 60 }, (_, i) => {
    const u = (i + 0.5) / 60;
    const bright = Math.exp(-(((u - run) / 0.13) ** 2)) + 0.38 * clamp((run - u) * 6);
    if (bright < 0.02) return '';
    return `<path d="${poly(flat(strip(PATH, 58, i * 2, i * 2 + 2, 1)))}" fill="#F6DDAF" opacity="${clamp(bright)}"/>`;
  });
  const [ex, ey] = see([PATH[117][0], 0, PATH[117][1]]);
  const [fx, fy] = see([foot[0], 0, foot[1]]);
  const poleTop = see([foot[0], 412, foot[1]])[1];
  return `<defs><clipPath id="island"><path d="${poly(ring(ISLAND).map(see))}"/></clipPath></defs>${GLOW}
${at(
  420,
  mix(640, 590, come),
  `${at(0, 60, ground(390, 0.34))}${solid(ring(ISLAND), 30, see, { side: '#EAD8CD', face: '#FFF6F1' })}
<g clip-path="url(#island)"><path d="${poly(flat(strip(PATH, 66, 0, 120, 1)))}" fill="#F0DFD4"/><path d="${poly(flat(strip(PATH, 58, 0, 120, 1)))}" fill="#FFFFFF"/>${lights.join('')}</g>
<circle cx="${ex}" cy="${ey}" r="250" fill="url(#glow-gold)" opacity="${0.55 * ease(t, 3.5, 0.9)}"/>
${at(fx, fy + 4, ground(74, 0.55 * clamp(post)))}${at(fx, fy, `<rect x="-11" y="${poleTop - fy}" width="22" height="${fy - poleTop}" rx="7" fill="url(#gold-tube)"/><circle cy="${poleTop - fy - 4}" r="16" fill="url(#gold)"/>${at(-fx, -fy, `<g filter="url(#small)">${arrow}</g>`)}`, { scale: post, opacity: clamp(post * 2) })}`,
  { opacity: clamp(come * 1.6) },
)}`;
}

export default [
  {
    art: row,
    sounds: [
      ['glide', 0.35, 1],
      ['glide', 0.9, 1.1],
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => ['tap', 2.35 + i * 0.22]),
      ['draw', 1.7, 1.5],
      ['chime', 3.9],
    ],
  },
  {
    art: track,
    sounds: [
      ['draw', 0.2, 1.2],
      ['glide', 0.8, 1.6],
      ['glide', 1.8, 1.8],
      ['shine', 2.6, 1.6],
      ['chime', 3.9],
    ],
  },
  {
    art: cards,
    sounds: [
      ...[0, 1, 2].map((i) => ['glide', 1.15 + i * 0.85, 1]),
      ...[0, 1, 2].map((i) => ['tap', 2.1 + i * 0.85]),
      ['chime', 3.9],
    ],
  },
  {
    art: proof,
    sounds: [
      ['glide', 0.85, 1.1],
      ['tap', 1.95],
      ['shine', 2, 1.3],
      ['glide', 2.45, 1.2],
      ['tap', 3.6],
      ['chime', 3.85],
    ],
  },
  {
    art: sign,
    sounds: [
      ['tap', 1],
      ['glide', 1.2, 1.5],
      ['shine', 2.7, 1.6],
      ['chime', 3.8],
    ],
  },
];
