// Makes the 30-second video of one LinkedIn post from its video.md (text) and film.js (pictures).
//   node film.mjs <post folder> --look [seconds,...]   a contact sheet of single moments, in seconds
//   node film.mjs <post folder>                        the whole film: video/horizontal-v.mp4 (the video) and
//                                                      video/horizontal-c.jpg (its cover)
// Add --tall for the 1080x1920 film (Shorts, stories): video/vertical-v.mp4 and video/vertical-c.jpg
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser } from './browser.mjs';
import { readPost } from './post.mjs';

const FPS = 30;
const SECONDS = 30;
const CAMERAS = 4;
const SCENES = [0, 1, 2, 3, 4, 5];

const tall = process.argv.includes('--tall');
const [folder, flag, list] = process.argv.slice(2).filter((word) => word !== '--tall');
if (!folder || (flag && flag !== '--look')) {
  console.error('Usage: node film.mjs <post folder> [--tall] [--look [seconds,...]]');
  process.exit(2);
}
const post = resolve(folder);
const skill = fileURLToPath(new URL('..', import.meta.url));
const fonts = join(skill, '../../../packages/frontend/styles/fonts/source');
const video = join(post, 'video');
// Only for checking a film, so they stay out of the post's folder.
const sheets = join(tmpdir(), 'linkedin-video-sheets');
const texts = readPost(post);
if (!existsSync(join(post, 'film.js'))) throw new Error(`${post} has no film.js: write it first`);

const FILES = {
  '/film.js': join(post, 'film.js'),
  '/fonts/fraunces.ttf': join(fonts, 'fraunces/Fraunces-VariableFont_SOFT,WONK,opsz,wght.ttf'),
  '/fonts/plus-jakarta-sans.ttf': join(
    fonts,
    'plus-jakarta-sans/PlusJakartaSans-VariableFont_wght.ttf',
  ),
};
const way = tall ? 'vertical' : 'horizontal';
/** What the tools page calls a file → where it goes. */
const SAVED = new Map([
  ['video.mp4', join(video, `${way}-v.mp4`)],
  ['cover.jpg', join(video, `${way}-c.jpg`)],
  ['film-look.jpg', join(sheets, tall ? 'film-look-tall.jpg' : 'film-look.jpg')],
  ['film-sheet.jpg', join(sheets, tall ? 'film-sheet-tall.jpg' : 'film-sheet.jpg')],
]);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

/** Frame number → its picture: the tools page asks for frames in order, the cameras bring them. */
const frames = new Map();
const frame = (i) => {
  if (!frames.has(i)) frames.set(i, Promise.withResolvers());
  return frames.get(i);
};

const server = createServer(async (request, answer) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const [, area, name] = pathname.split('/');
  try {
    if (area === 'save' && SAVED.has(name)) {
      if (request.method === 'POST') {
        const parts = [];
        for await (const part of request) parts.push(part);
        mkdirSync(dirname(SAVED.get(name)), { recursive: true });
        writeFileSync(SAVED.get(name), Buffer.concat(parts));
        answer.end();
      } else answer.end(readFileSync(SAVED.get(name)));
    } else if (area === 'frame') {
      answer.end(await frame(Number(name)).promise);
      frames.delete(Number(name));
    } else if (pathname === '/post.json') answer.end(JSON.stringify(texts));
    else {
      const kit = area === 'kit' && /^[a-z0-9]+\.[a-z]+$/.test(name) && join(skill, 'kit', name);
      const body = readFileSync(FILES[pathname] ?? (kit || ''));
      answer.setHeader('content-type', TYPES[extname(pathname)] ?? 'application/octet-stream');
      answer.end(body);
    }
  } catch {
    answer.writeHead(404).end();
  }
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const site = `http://127.0.0.1:${server.address().port}`;
const shape = tall ? '?tall' : '';
const size = tall ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };

const browser = await openBrowser();
const started = Date.now();
try {
  const tools = await browser.openPage(`${site}/kit/tools.html${shape}`);
  const run = (name, input) => tools.evaluate(`tools.${name}(${JSON.stringify(input)})`);
  const camera = () => browser.openPage(`${site}/kit/film.html${shape}`, size);
  const shoot = async (page, i, time) => {
    await page.evaluate(`film.seek(${time})`);
    frame(i).resolve(await page.shot());
  };

  if (flag === '--look') {
    const times =
      list?.split(',').map(Number) ??
      SCENES.flatMap((scene) => [1.2, 2.4, 3.6, 4.8].map((t) => scene * 5 + t));
    const page = await camera();
    const looked = run('look', times);
    for (const [i, time] of times.entries()) await shoot(page, i, time);
    await looked;
    console.log(SAVED.get('film-look.jpg'));
  } else {
    const count = FPS * SECONDS;
    const pages = await Promise.all(Array.from({ length: CAMERAS }, camera));
    const cues = await pages[0].evaluate('film.cues');
    const times = SCENES.flatMap((scene) => [0.4, 1.6, 3.2, 4.8].map((t) => scene * 5 + t));
    const rendered = run('render', { count, fps: FPS, cues, times });
    let next = 0;
    const work = pages.map(async (page) => {
      while (next < count) {
        const i = next++;
        await shoot(page, i, i / FPS);
        if (i % 150 === 0) console.log(`${i / FPS}s of ${SECONDS}s`);
      }
    });
    await Promise.all([rendered, ...work]);
    console.log(await run('check', { fps: FPS, times, cover: 4.5 }));
    console.log(`${Math.round((Date.now() - started) / 1000)}s to make ${video}`);
    console.log(SAVED.get('film-sheet.jpg'));
  }
} finally {
  await browser.close();
  server.close();
  server.closeAllConnections();
}
