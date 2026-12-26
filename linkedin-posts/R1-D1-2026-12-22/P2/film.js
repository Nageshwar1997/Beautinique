// The pictures of this post's 30-second video: five scenes, each a function of its own time in
// seconds (0 to 5). The text comes from video.md, and the closing scene is the same in every film.
// Made with the linkedin-video skill, which serves /kit/.
import { arrive, clamp, ease, mix, pulse } from '/kit/motion.js';
import {
  C,
  ICON_NAMES,
  along,
  at,
  card,
  drawn,
  icon,
  magnifier,
  pen,
  ribbon,
  seal,
  tick,
} from '/kit/parts.js';

const bar = (x, y, width, p = 1, colour = C.line, thick = 11) =>
  drawn(`M${x} ${y}h${width}`, p, { colour, width: thick });

/** 1: a stack of index cards opens into a fan, gets its ticks, and the gold one comes forward. */
function decisions(t) {
  const come = arrive(t, 0.1, 1.2);
  const open = ease(t, 1.1, 1.2);
  const front = ease(t, 3.05, 1.1);
  const cards = [0, 1, 2, 3, 4].map((i) => {
    const gold = i === 4;
    const fan = gold ? mix(36, 0, front) : mix(-36 + i * 18, -36 + i * 24, front);
    const turn = mix((i - 2) * 1.6, fan, open);
    const face = `${card(290, 380, { r: 26, border: gold ? '#D2A85C' : C.border, thick: gold ? 7 : 2 })}
${bar(-52, -138, 100, 1, '#F3B9C9', 13)}${[-72, -28, 16].map((y) => bar(-105, y, 210)).join('')}${bar(-105, 60, 130)}
${at(-98, -138, tick(ease(t, 2.05 + i * 0.17, 0.5)), { rotate: -turn })}`;
    const reach = gold ? mix(400, 262, front) : 400;
    return `<g transform="rotate(${turn})"><g transform="translate(0 ${-reach})">${at(0, 0, face, { scale: gold ? mix(1, 1.12, front) : 1 })}</g></g>`;
  });
  return `<circle cx="420" cy="430" r="430" fill="url(#glow)" opacity="${0.8 * come}"/>${at(400, mix(920, 760, come), cards.join(''), { scale: 0.88, opacity: clamp(come * 1.4) })}`;
}

/** 2: the notebook opens, the ribbon falls into place, and the pen comes to rest. */
function notebook(t) {
  const [w, h] = [366, 520];
  const angle = ease(t, 0.7, 1.4) * Math.PI;
  const spine = mix(-w / 2, 0, ease(t, 0.7, 1.4));
  // The cover turns around the spine: its free edge comes closer, so it looks taller half way.
  const edge = Math.cos(angle) * w;
  const near = 1 + 0.16 * Math.sin(angle);
  const cover = `M0 ${-h / 2}L${edge} ${(-h / 2) * near}V${(h / 2) * near}L0 ${h / 2}Z`;
  const inside = angle > Math.PI / 2;
  const opened = clamp(-Math.cos(angle));
  const lines = (x, p) =>
    [-150, -100, -50, 0, 50, 100, 150].map((y) => bar(x, y, 250, p, C.line, 5)).join('');
  const leaf = `<path d="${cover}" fill="${inside ? 'url(#page-left)' : '#fff'}" stroke="${C.border}" stroke-width="3" stroke-linejoin="round"/>
${inside ? '' : `<path d="M${edge * 0.13} ${(-h / 2) * mix(1, near, 0.13)}V${(h / 2) * mix(1, near, 0.13)}" stroke="url(#rose-wide)" stroke-width="${Math.max(0, 16 * Math.cos(angle))}"/>`}`;
  const fall = arrive(t, 2, 1);
  const rest = ease(t, 2.7, 1.3);
  const book = `<g transform="translate(${spine} 0)">
<rect x="${-w * opened - 10}" y="${-h / 2 - 10}" width="${w * (1 + opened) + 20}" height="${h + 20}" rx="22" fill="#F9DDE4" stroke="#F1C6D1" stroke-width="2" filter="url(#card)"/>
<rect y="${-h / 2}" width="${w}" height="${h}" rx="14" fill="url(#page-right)" stroke="${C.border}" stroke-width="2"/>
${lines(64, 1)}${leaf}${inside ? `<g transform="scale(${opened} 1)" opacity="${opened}">${lines(-314, 1)}</g>` : ''}
${at(26, -h / 2 - 2, ribbon(590 * fall, { width: 32, sway: 26 * Math.sin(t * 5) * (1 - ease(t, 2.4, 1.3)) }))}
</g>`;
  return `<circle cx="420" cy="420" r="440" fill="url(#glow)" opacity=".7"/>${at(430, 405, book, { scale: 0.95, rotate: -4 })}
${at(mix(700, 520, rest), mix(150, 560, rest), pen(1 - rest), { rotate: mix(8, 38, rest), opacity: ease(t, 2.6, 0.5) })}`;
}

/** 3: three lines draw themselves, a bookmark slides in, and the glass passes over them. */
function reason(t) {
  const page = (inGlass) =>
    [
      [265, 0.8, 380],
      [410, 1.15, 440],
      [555, 1.5, 330],
    ]
      .map(([y, start, width]) => {
        const p = ease(t, start, 0.8);
        if (!inGlass) return bar(190, y, width, p, '#E3BFCB', 20);
        // Only the glass shows the small print under each line: the reason.
        const small = [38, 62].map((down, i) =>
          bar(190, y + down, width * (0.9 - i * 0.25), p, '#D9B7C6', 7),
        );
        return bar(190, y, width, p, C.rose, 20) + small.join('');
      })
      .join('');
  const pass = ease(t, 2.2, 2.5);
  const [x, y] = [mix(250, 440, pass), mix(280, 575, pass)];
  const glass = magnifier(x, y, page(true));
  const slide = ease(t, 1.7, 0.8);
  return `${at(420, 420, card(660, 740, { r: 44 }))}
<clipPath id="page"><rect x="90" y="51" width="660" height="700" rx="44"/></clipPath>
${page(false)}<g clip-path="url(#page)">${at(650, mix(-150, 44, slide), ribbon(170, { width: 62 }))}</g>
${at(420, 420, at(-420, -420, glass), { scale: mix(1.1, 1, ease(t, 1.9, 0.7)), opacity: ease(t, 1.9, 0.6) })}`;
}

/** 4: eleven app tiles drop into a grid, and one ribbon weaves over and under them. */
function apps(t) {
  const [size, step, row] = [146, 186, 208];
  const place = (i) =>
    i < 8
      ? [141 + (i < 4 ? i : 7 - i) * step, 212 + Math.floor(i / 4) * row]
      : [234 + (i - 8) * step, 212 + 2 * row];
  const colours = [C.rose, C.plum, C.gold];
  const tile = (name, i) => {
    const drop = arrive(t, 0.1 + i * 0.13, 0.9);
    const [x, y] = place(i);
    return at(
      x,
      mix(y - 90, y, drop),
      `${card(size, size, { r: 36, lift: 'small' })}${at(0, -16, icon(name, 66, colours[i % 3]))}`,
      { opacity: clamp(drop * 1.6) },
    );
  };
  const low = 50;
  const [a, b, c] = [212 + low, 212 + row + low, 212 + 2 * row + low];
  const path = `M20 ${a}H720C830 ${a} 830 ${b} 720 ${b}H120C10 ${b} 10 ${c} 120 ${c}H740`;
  const weave = ease(t, 2.1, 2.2);
  const band = drawn(path, weave, { colour: 'url(#rose-wide)', width: 26 });
  const under = ICON_NAMES.map((name, i) => (i % 2 === 0 ? tile(name, i) : '')).join('');
  const over = ICON_NAMES.map((name, i) => (i % 2 === 1 ? tile(name, i) : '')).join('');
  return `<circle cx="420" cy="420" r="440" fill="url(#glow)" opacity=".7"/>${under}<g filter="url(#small)">${band}</g>${over}`;
}

/** 5: the pen finishes its line, and a gold seal presses beside it. */
function lesson(t) {
  const path =
    'M160 540C190 480 215 480 222 535S262 590 282 540S322 500 338 540S388 566 410 538S452 528 470 532';
  const p = ease(t, 0.9, 1.7);
  const { x, y } = along(path, p);
  const away = ease(t, 2.6, 0.8);
  const press = ease(t, 3.1, 0.7);
  const pushed = pulse(t, 3.55, 0.35);
  return `<circle cx="420" cy="420" r="440" fill="url(#glow)" opacity=".7"/>
${at(420, 420, `${card(700, 540, { r: 44 })}${bar(-262, -170, 330)}${bar(-262, -112, 500)}${bar(-262, -54, 440)}`, { scale: 1 - 0.008 * pushed })}
${drawn(path, p, { width: 11 })}
<circle cx="622" cy="540" r="150" fill="url(#glow-gold)" opacity="${0.75 * ease(t, 3.6, 0.6)}"/>
${at(622, mix(490, 540, press), seal(78), { scale: mix(1.5, 1, press) - 0.03 * pushed, rotate: mix(-16, 0, press), opacity: ease(t, 3, 0.4) })}
${at(x + 70 * away, y - 130 * away, pen(mix(0.12, 1, away)), { rotate: mix(30, 36, away), opacity: 1 - ease(t, 2.8, 0.5) })}`;
}

export default [
  {
    art: decisions,
    sounds: [
      ['glide', 0.1],
      ['glide', 1.1, 1.2],
      ...[0, 1, 2, 3, 4].map((i) => ['tap', 2.3 + i * 0.17]),
      ['glide', 3.05, 1.1],
      ['chime', 3.95],
    ],
  },
  {
    art: notebook,
    sounds: [
      ['glide', 0.8, 1.3],
      ['draw', 2, 0.9],
      ['tap', 3.85],
    ],
  },
  {
    art: reason,
    sounds: [
      ['draw', 0.8, 1.5],
      ['glide', 1.7, 0.8],
      ['shine', 2.3, 2.2],
    ],
  },
  {
    art: apps,
    sounds: [...ICON_NAMES.map((_, i) => ['tap', 0.65 + i * 0.13]), ['draw', 2.1, 2.2]],
  },
  {
    art: lesson,
    sounds: [
      ['draw', 0.9, 1.7],
      ['tap', 3.6],
      ['chime', 3.65],
    ],
  },
];
