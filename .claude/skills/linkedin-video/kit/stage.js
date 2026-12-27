// Plays a film: six scenes of five seconds. The text comes from video.md, the pictures from the
// post's film.js, and the last scene (closing) is the same in every film.
import { arrive, ease, mix } from './motion.js';
import { DEFS } from './parts.js';
import { TALL, WIDTH } from './size.js';

export const SCENE = 5;
export const SECONDS = 30;
/** Seconds the camera takes from one scene to the next. */
const MOVE = 1.1;

const stage = document.getElementById('stage');
stage.classList.toggle('tall', TALL);
/** Most height the text may take, and the largest headline. */
const ROOM = TALL
  ? { high: 510, headline: 136, closing: 184 }
  : { high: 660, headline: 132, closing: 208 };
const words = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

/** Largest headline that fits its column, a little smaller when that saves a line. */
function fit(block, headline, largest) {
  const sizes = [];
  for (let size = largest; size >= 64; size -= 4) {
    headline.style.fontSize = `${size}px`;
    const wide = Math.max(...[...headline.children].map((line) => line.scrollWidth));
    const high = [...block.children].reduce((sum, child) => sum + child.offsetHeight, 0);
    if (wide <= block.clientWidth && high <= ROOM.high)
      sizes.push({ size, lines: Math.round(headline.offsetHeight / (size * 1.1)) });
  }
  if (sizes.length === 0) throw new Error(`Headline too long: ${headline.textContent}`);
  const near = sizes.filter(({ size }) => size >= sizes[0].size * 0.84);
  const fewest = Math.min(...near.map(({ lines }) => lines));
  headline.style.fontSize = `${near.find(({ lines }) => lines === fewest).size}px`;
}

function textBlock({ label, headline, sub }, closing) {
  const block = words('div', closing ? 'text closing' : 'text', '');
  if (label) block.append(words('div', 'label', label));
  const head = words('div', 'headline', '');
  for (const line of headline)
    head.append(words('span', line.gradient && !closing ? 'gradient' : '', line.words));
  block.append(head, ...sub.map((line) => words('div', 'sub', line)));
  stage.append(block);
  fit(block, head, closing ? ROOM.closing : ROOM.headline);
  return block;
}

function add(html) {
  stage.insertAdjacentHTML('beforeend', html);
  return stage.lastElementChild;
}

/** Where the camera has the picture: `p` runs from -1 (not there yet) over 0 (in place) to 1 (gone). */
const CAMERA = {
  // In a tall film the text stands above the picture, so the camera goes sideways, not through it.
  up: (p) => (TALL ? `translate(${-p * 1000} 0)` : `translate(0 ${-p * 900})`),
  down: (p) => (TALL ? `translate(${p * 1000} 0)` : `translate(0 ${p * 900})`),
  zoom: (p) =>
    `translate(420 420) scale(${p < 0 ? mix(1, 0.84, -p) : mix(1, 1.22, p)}) translate(-420 -420)`,
};
const DEFAULT_MOVES = ['up', 'zoom', 'down', 'zoom'];
/** When a picture appears and disappears in a move, in seconds: [start, length]. A move up or down
 *  shows both pictures one above the other; in a zoom they change places. */
const FADES = {
  slide: { come: [0.1, 0.35], go: [0.5, 0.45] },
  zoom: { come: [0.1, 0.45], go: [0.2, 0.45] },
};
const fades = (move) => (move === 'zoom' ? FADES.zoom : FADES.slide);

async function build() {
  const [texts, { default: scenes }] = await Promise.all([
    fetch('/post.json').then((answer) => answer.json()),
    import('/film.js'),
  ]);
  if (scenes.length !== 5) throw new Error(`film.js has ${scenes.length} scenes, it needs 5`);
  await Promise.all([
    document.fonts.load("600 100px 'Fraunces'"),
    document.fonts.load("500 50px 'Plus Jakarta Sans'"),
    document.fonts.load("700 50px 'Plus Jakarta Sans'"),
  ]);

  add(DEFS);
  const arts = scenes.map(() => add('<svg class="art" viewBox="0 0 840 840"></svg>'));
  // Whatever rises out of a tall film's picture goes behind this, never across the text.
  if (TALL) add('<div class="veil"></div>');
  const wash = add('<div class="wash"></div>');
  const beam = add('<div class="beam"></div>');
  const grain = add(
    '<svg class="grain"><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" seed="3"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#grain)"/></svg>',
  );
  const blocks = texts.map((text, i) => textBlock(text, i === 5));
  const moves = scenes.map((scene, i) => scene.move ?? DEFAULT_MOVES[i % 4]);

  function seek(time) {
    blocks.forEach((block, i) => {
      const t = time - i * SCENE;
      const come = i === 0 ? ease(t, 0.15, 0.75) : ease(t, 0.4, 0.6);
      const go = i === 5 ? 0 : ease(t, SCENE, 0.45);
      block.style.opacity = come * (1 - go);
      block.style.transform = `translateY(${mix(20, 0, come)}px)`;
    });

    arts.forEach((art, i) => {
      const t = time - i * SCENE;
      const shown = t >= 0 && t < SCENE + MOVE;
      art.style.display = shown ? '' : 'none';
      if (!shown) return;
      const come = i === 0 ? 1 : ease(t, 0, MOVE);
      const go = ease(t, SCENE, MOVE);
      // The camera moves in as it moved away from the scene before; the last scene always zooms.
      const moveIn = moves[i - 1] ?? 'zoom';
      const moveOut = i === scenes.length - 1 ? 'zoom' : moves[i];
      const camera = go > 0 ? CAMERA[moveOut](go) : CAMERA[moveIn](come - 1);
      const [goStart, goLength] = fades(moveOut).go;
      const seen =
        (i === 0 ? 1 : ease(t, ...fades(moveIn).come)) * (1 - ease(t, SCENE + goStart, goLength));
      // The camera never stands quite still: it comes 2% closer during a scene.
      const near = mix(1, 1.02, t / (SCENE + MOVE));
      art.style.opacity = seen;
      art.innerHTML = `<g transform="${camera} translate(420 420) scale(${near}) translate(-420 -420)">${scenes[i].art(t)}</g>`;
    });

    const end = time - 5 * SCENE;
    wash.style.opacity = ease(end, 0, 1);
    grain.style.opacity = 0.05 * ease(end, 0, 1);
    beam.style.opacity = 0.42 * ease(end, 1.3, 0.5) * (1 - ease(end, 3.3, 0.5));
    beam.style.transform = `translateX(${mix(0, WIDTH + (TALL ? 1500 : 980), arrive(end, 1.2, 3) * 0.35 + ease(end, 1.2, 2.6) * 0.65)}px) rotate(17deg)`;
  }

  const cues = [
    ...[1, 2, 3, 4, 5].map((i) => ['camera', i * SCENE - 0.05]),
    ['shine', 5 * SCENE + 1.4, 2],
    ...scenes.flatMap(({ sounds = [] }, i) =>
      sounds.map(([name, at, ...length]) => [name, i * SCENE + at, ...length]),
    ),
  ];
  seek(0);
  window.film = { seek, cues };
}

window.ready = build();
