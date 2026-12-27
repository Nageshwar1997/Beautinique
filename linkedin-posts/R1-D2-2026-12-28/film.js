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
  calendar,
  drawn,
  ground,
  heart,
  lipstick,
  parcel,
  phone,
  solid,
  tick,
  tube,
} from '/kit/parts.js';
import { poly, sheet, spin, view } from '/kit/solid.js';

const see = view(EYE, 2400);
const LOW = Math.sin((EYE * Math.PI) / 180);

/** What is wrapped around a tube: from angle `a` to `b` (0 is the front), between two heights. */
function wrap(r, a, b, top, bottom, paint) {
  const points = Array.from({ length: 25 }, (_, i) => {
    const angle = (mix(a, b, i / 24) * Math.PI) / 180;
    return [Math.sin(angle) * r, Math.cos(angle) * r * LOW];
  });
  return `<path d="${poly([...points.map(([x, y]) => [x, y + top]), ...points.reverse().map(([x, y]) => [x, y + bottom])])}" ${paint}/>`;
}

/** Cream jar with a gold lid, 224 wide and 200 high, standing on (0, 0) and turned by `turn`. */
function jar(turn = 0) {
  const side = Math.cos((turn * Math.PI) / 180);
  const mark = `<g transform="translate(${Math.sin((turn * Math.PI) / 180) * 112} ${-61 + 34 * side}) scale(${side * 0.36} .36)">${heart()}</g>`;
  return `<path d="M-112 -132V-26C-112 14 -78 34 0 34S112 14 112 -26V-132Z" fill="url(#blush-tube)"/>
${wrap(112, turn - 40, turn + 40, -104, -18, `fill="#fff" stroke="url(#gold)" stroke-width="3" stroke-linejoin="round"`)}${mark}
<rect x="-92" y="-104" width="15" height="100" rx="7.5" fill="#fff" opacity=".65"/>
<ellipse cy="-130" rx="112" ry="${112 * LOW}" fill="#E9A9BA"/>${tube(108, -192, -138, 'url(#gold-tube)', 'url(#gold)')}
<ellipse cy="-192" rx="88" ry="${88 * LOW}" fill="none" stroke="#FFF3D6" stroke-width="3" opacity=".8"/>`;
}

/** 1: a lipstick, a cream jar and a calendar page rise onto a white card, turning a little. */
function essentials(t) {
  const come = arrive(t, 0.1, 1);
  const turned = ease(t, 0.5, 3.9);
  const things = [
    [-248, -30, mix(-80, -24, turned), lipstick, 1.34, 66],
    [230, -50, mix(52, -16, turned), page, 1.12, 116],
    [-16, 56, mix(-58, 8, turned), jar, 1.12, 118],
  ];
  const starts = [0.45, 1.75, 1.1];
  const card = solid(sheet(720, 330, 48), 34, see);
  const standing = things.map(([x, z, turn, thing, scale, wide], i) => {
    const up = ease(t, starts[i], 1.05);
    const down = ease(t, starts[i] + 0.95, 0.6);
    const [px, py] = see([x, 0, z]);
    // Each one comes up in front of the card, a little too high, and is then set down on it.
    const high = mix(-250, 46, up) - 46 * down;
    return `${at(px, py, ground(wide * scale * 0.9), { opacity: down })}${at(px, py - high, thing(turn), { scale, opacity: clamp(up * 4) })}`;
  });
  return `${GLOW}<circle cx="420" cy="330" r="330" fill="url(#glow-gold)" opacity="${0.42 * ease(t, 0.8, 2)}"/>
${at(420, mix(700, 636, come), `${ground(400, 0.3)}${card}`, { opacity: clamp(come * 1.6) })}${at(420, 636, standing.join(''))}`;
}

/** The calendar page, standing on (0, 0) and turned around its upright middle line. */
function page(turn) {
  const angle = (turn * Math.PI) / 180;
  const turnedPage = (picture, back) =>
    `<g transform="matrix(${Math.cos(angle)} ${-Math.sin(angle) * LOW} 0 1 ${Math.sin(angle) * -back} ${-back * LOW * Math.cos(angle)}) translate(0 -112)">${picture}</g>`;
  const block = `<rect x="-100" y="-110" width="200" height="220" rx="24" fill="#EAD6CB"/>`;
  return `${[18, 15, 12, 9, 6, 3].map((back) => turnedPage(block, back)).join('')}${turnedPage(calendar(), 0)}`;
}

/** Perfume bottle, 330 high, standing on (0, 0). */
const perfume = () => `<defs>
<linearGradient id="glass" x2="1"><stop offset="0" stop-color="#F6C6D3"/><stop offset=".22" stop-color="#FFF3F6"/><stop offset=".7" stop-color="#FFE3EA"/><stop offset="1" stop-color="#EFB4C4"/></linearGradient>
<linearGradient id="scent" x2="1" y2="1"><stop offset="0" stop-color="#F29BB4"/><stop offset=".55" stop-color="#E0527F"/><stop offset="1" stop-color="#B11B54"/></linearGradient></defs>
<rect x="-104" y="-198" width="208" height="222" rx="42" fill="url(#glass)" stroke="#F0B9C8" stroke-width="2"/>
<path d="M-80 -128Q0 -108 80 -128V-24A24 24 0 0 1 56 0H-56A24 24 0 0 1 -80 -24Z" fill="url(#scent)"/><ellipse cy="-128" rx="80" ry="13" fill="#F7B4C6"/>
<rect x="-90" y="-172" width="15" height="160" rx="7.5" fill="#fff" opacity=".75"/><rect x="-66" y="-172" width="6" height="120" rx="3" fill="#fff" opacity=".55"/>
<rect x="-44" y="-94" width="88" height="64" rx="12" fill="#fff" stroke="url(#gold)" stroke-width="3"/>${at(0, -61, heart(), { scale: 0.26 })}
${tube(31, -222, -194, 'url(#gold-tube)', '#A87A28')}${tube(50, -318, -226, 'url(#plum-tube)', '#8E4274')}${tube(51, -236, -222, 'url(#gold-tube)', 'none')}`;

/** 2: white rule cards stack up one after another, and a perfume bottle lands on top. */
function rules(t) {
  const thick = 38;
  const floor = 772;
  const turns = [-3, 2.5, -2, 3, -2.5, 1.5];
  const colours = [C.rose, C.plum, C.gold];
  const line = (points, turn, colour, width) =>
    `<path d="${poly(
      points.map((point) => see(spin(point, turn))),
      true,
    )}" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" fill="none"/>`;
  const cards = turns.map((turn, i) => {
    const drop = ease(t, 0.15 + i * 0.36, 0.75);
    const top = sheet(500, 330, 40).map((point) => spin(point, turn));
    const rule = [-112, -62, 82, 128].map((z, row) =>
      line(
        [
          [-190, 0, z],
          [row % 2 ? 90 : 190, 0, z],
        ],
        turn,
        '#EBDACF',
        8,
      ),
    );
    const mark = line(
      [
        [-190, -thick / 2, 165],
        [-120, -thick / 2, 165],
      ],
      turn,
      colours[i % 3],
      11,
    );
    const text = line(
      [
        [-86, -thick / 2, 165],
        [i % 2 ? 80 : 130, -thick / 2, 165],
      ],
      turn,
      '#E4CFC3',
      7,
    );
    const y = floor - (i + 1) * thick * Math.cos((EYE * Math.PI) / 180);
    return at(
      420,
      mix(y - 230, y, drop),
      `<g filter="url(#small)">${solid(top, thick, see, { side: '#FBF1EB' })}</g>${rule.join('')}${mark}${text}`,
      {
        opacity: clamp(drop * 3),
      },
    );
  });
  const land = ease(t, 2.65, 1.25);
  const y = floor - 6 * thick * Math.cos((EYE * Math.PI) / 180) + 4;
  const bottle = at(420, mix(y - 170, y, land), perfume(), {
    scale: 1.24,
    rotate: mix(-7, 0, land),
    opacity: ease(t, 2.6, 0.6),
  });
  return `${GLOW}${at(420, floor + 20, ground(360, 0.36), { opacity: ease(t, 0.3, 0.8) })}${cards.join('')}${at(420, y + 8, ground(160, 0.5), { opacity: land })}${bottle}`;
}

/** 3: a calendar tag swings on a cream jar, comes to rest, and a rose tick draws itself on it. */
function expiry(t) {
  const come = arrive(t, 0.1, 1.1);
  const swing = 25 * Math.cos(4.4 * (t - 0.75)) * (1 - ease(t, 0.7, 2.3));
  const mark = ease(t, 3, 0.95);
  const thread = wrap(110, -90, 90, -135, -130, 'fill="url(#gold)"');
  const tag = `<path d="M0 -4C-7 18 -5 34 0 58M0 -4C7 18 5 34 0 58" fill="none" stroke="#C99B45" stroke-width="3.5"/>
<path d="M-44 40H44L84 80V262A24 24 0 0 1 60 286H-60A24 24 0 0 1 -84 262V80Z" fill="#fff" stroke="${C.border}" stroke-width="2.5" stroke-linejoin="round" filter="url(#card)"/>
<path d="M-44 40H44L84 80V112H-84V80Z" fill="url(#rose)"/><circle cy="66" r="11" fill="#fff" stroke="url(#gold)" stroke-width="5"/>
<g opacity="${mix(1, 0.45, mark)}">${Array.from({ length: 12 }, (_, i) => `<rect x="${-65 + (i % 4) * 36}" y="${134 + Math.floor(i / 4) * 46}" width="23" height="23" rx="7" fill="#EFDDD3"/>`).join('')}</g>
${drawn('M-42 198L-10 232L48 156', mark, { width: 19 })}`;
  const set = `${at(0, 60, ground(390, 0.32))}${tube(330, 14, 62, '#F6E8DF', '#fff')}<ellipse cy="14" rx="330" ry="${330 * LOW}" fill="none" stroke="${C.border}" stroke-width="2"/>
${ground(290, 0.45)}<g transform="scale(2.1)">${jar(-34)}${thread}</g>`;
  const [x, y] = [118, -230];
  return `${GLOW}${at(400, mix(730, 650, come), `${set}${at(x, y, tag, { rotate: swing, scale: 1.12 })}<circle cx="${x}" cy="${y}" r="9" fill="url(#gold)"/>`, { opacity: clamp(come * 1.6) })}`;
}

/** 4: a parcel settles on a doorstep, a phone slides in, and a rose tick lights up on it. */
function delivery(t) {
  const come = arrive(t, 0.05, 1);
  const land = ease(t, 0.9, 1.1);
  const slide = arrive(t, 1.9, 1.2);
  const lit = ease(t, 3.05, 0.9);
  const panel = (y, h) =>
    `<rect x="-98" y="${y}" width="196" height="${h}" rx="16" fill="none" stroke="#5F1F4A" stroke-width="4" opacity=".55"/><rect x="-95" y="${y + 3}" width="190" height="${h - 3}" rx="14" fill="#fff" opacity=".06"/>`;
  const door = `<rect x="-172" y="-592" width="344" height="592" rx="30" fill="#fff" stroke="${C.border}" stroke-width="2.5" filter="url(#card)"/>
<path d="M-140 0V-540A22 22 0 0 1 -118 -562H118A22 22 0 0 1 140 -540V0Z" fill="url(#plum)"/>${panel(-526, 210)}${panel(-284, 232)}
<rect x="96" y="-312" width="14" height="58" rx="7" fill="url(#gold)"/><circle cx="103" cy="-283" r="13" fill="url(#gold)"/>`;
  const step = solid(sheet(610, 210, 26), 46, see);
  const [px, py] = see([-46, 0, 14]);
  const screen = `${at(0, -24, `<circle r="120" fill="url(#glow)" opacity="${lit}"/><circle r="74" fill="none" stroke="#EAD6CB" stroke-width="5"/>`)}
${at(0, -24, tick(lit, 76))}${bar(-60, 104, 120, { thick: 11 })}${bar(-38, 138, 76, { thick: 11 })}`;
  const handset = `<g filter="url(#card)">${phone(250, 480, screen, { lift: '' })}</g>`;
  return `${GLOW}${at(300, mix(690, 640, come), `${at(20, 50, ground(370, 0.32))}${at(20, 0, step)}${at(0, -20, door)}${at(px, py, `${at(6, 6, ground(150, 0.55), { opacity: land })}${at(0, mix(-120, 0, land), parcel(24), { opacity: ease(t, 0.85, 0.5) })}`)}`, { opacity: clamp(come * 1.6) })}
${at(mix(940, 672, slide), 500, handset, { rotate: mix(14, 5, slide), scale: 1 + 0.015 * pulse(t, 3.3, 0.6), opacity: clamp(slide * 2) })}`;
}

/** 5: a scale with a coin and a heart sways and comes level. */
function balance(t) {
  const come = arrive(t, 0.1, 1.1);
  const lean = 11 * Math.cos(3.1 * (t - 0.4)) * (1 - ease(t, 0.5, 3.1));
  const angle = (lean * Math.PI) / 180;
  const [arm, hang, rim] = [252, 250, 116];
  const pan = (way, thing) => {
    const [x, y] = [way * arm * Math.cos(angle), way * arm * Math.sin(angle)];
    // The pans hang straight down and trail a little behind the beam.
    return at(
      x,
      y,
      `<path d="M0 0L${-rim + 8} ${hang}M0 0L${rim - 8} ${hang}" stroke="#D2A85C" stroke-width="4" stroke-linecap="round"/>${at(0, hang, `${thing}<path d="M${-rim} 0H${rim}C${rim - 14} 52 ${rim - 60} 62 0 62S${-rim + 14} 52 ${-rim} 0Z" fill="url(#gold-tube)" filter="url(#small)"/><rect x="${-rim - 6}" y="-9" width="${2 * rim + 12}" height="18" rx="9" fill="url(#gold)"/>`)}<circle r="13" fill="url(#gold)"/>`,
      { rotate: 3.2 * Math.sin(3.1 * (t - 0.4)) * (1 - ease(t, 0.5, 3.1)) },
    );
  };
  const coin = at(
    0,
    -73,
    `<circle r="66" fill="url(#gold)" filter="url(#small)"/><circle r="50" fill="none" stroke="#8F661F" stroke-opacity=".5" stroke-width="3"/><circle cy="1.5" r="50" fill="none" stroke="#FFF3D6" stroke-width="2"/><path d="M-32 -8A33 33 0 0 1 -8 -32" fill="none" stroke="#FFF3D6" stroke-width="8" stroke-linecap="round"/>`,
  );
  const stand = `${tube(150, 0, 34, 'url(#plum-tube)', 'url(#plum)')}<ellipse rx="150" ry="${150 * LOW}" fill="none" stroke="url(#gold)" stroke-width="5"/>
<path d="M-15 -8L-9 -520H9L15 -8A15 5 0 0 1 -15 -8Z" fill="url(#gold-tube)"/><ellipse cy="-6" rx="42" ry="${42 * LOW}" fill="url(#gold)"/>`;
  const beam = `<g transform="rotate(${lean})"><path d="M${-arm} 0C${-arm * 0.6} -4 -70 -34 0 -34S${arm * 0.6} -4 ${arm} 0C${arm * 0.6} 12 70 2 0 2S${-arm * 0.6} 12 ${-arm} 0Z" fill="url(#rose-wide)" transform="translate(0 10)" filter="url(#small)"/></g>`;
  const level = ease(t, 3.4, 0.8);
  return `${GLOW}<circle cx="420" cy="380" r="${mix(200, 400, level)}" fill="url(#glow-gold)" opacity="${0.5 * level}"/>
${at(420, mix(790, 726, come), `${at(0, 30, ground(230, 0.42))}${stand}${at(0, -520, `${pan(-1, coin)}${pan(1, at(0, -72, heart(), { scale: 0.98 }))}${beam}<circle cy="0" r="25" fill="url(#gold)" filter="url(#small)"/><circle r="10" fill="#8F661F" opacity=".5"/>`)}`, { opacity: clamp(come * 1.6) })}`;
}

export default [
  {
    art: essentials,
    sounds: [
      ['glide', 0.45, 1],
      ['tap', 1.95],
      ['glide', 1.1, 1],
      ['tap', 2.6],
      ['glide', 1.75, 1],
      ['tap', 3.25],
      ['shine', 2.8, 1.6],
    ],
  },
  {
    art: rules,
    sounds: [
      ...[0, 1, 2, 3, 4, 5].map((i) => ['tap', 0.76 + i * 0.36]),
      ['glide', 2.7, 1.1],
      ['tap', 3.72],
      ['chime', 3.78],
    ],
  },
  {
    art: expiry,
    sounds: [
      ['glide', 0.1],
      ['glide', 1.1, 0.8],
      ['glide', 1.9, 0.7],
      ['draw', 3, 0.9],
      ['chime', 3.75],
    ],
  },
  {
    art: delivery,
    sounds: [
      ['glide', 0.9, 1],
      ['tap', 1.8],
      ['glide', 1.95, 1.1],
      ['chime', 3.4],
    ],
  },
  {
    art: balance,
    sounds: [
      ['glide', 0.3, 1],
      ['glide', 1.4, 1],
      ['glide', 2.4, 0.9],
      ['chime', 3.6],
    ],
  },
];
