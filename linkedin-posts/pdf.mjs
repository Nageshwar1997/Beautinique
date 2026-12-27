// Makes carousel.pdf from the slide images of one post, a page for each image, in the order of their numbers.
//   npm run linkedin:pdf "<slides folder>"     (the post's own folder works too)
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, parse, resolve } from 'node:path';

import { chromium } from 'playwright';

// A 4:5 size that Chromium does not round: 1080 x 1350 leaves a thin white line at the bottom.
const PAGE = { width: '1280px', height: '1600px' };
const SHAPE = 4 / 5;
const TYPES = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp' };

class Problem extends Error {}

/** The images named by a number (1.png, 2.jpg ...), sorted as numbers: 10 comes after 9. */
function slidesIn(folder) {
  return readdirSync(folder)
    .map((file) => ({ file, ...parse(file.toLowerCase()) }))
    .filter(({ name, ext }) => /^\d+$/.test(name) && ext in TYPES)
    .map(({ file, name, ext }) => ({ file, number: Number(name), type: TYPES[ext] }))
    .sort((a, b) => a.number - b.number);
}

function findSlides(given) {
  // npm runs a script from the repository's root; INIT_CWD is the folder the command was typed in.
  const folder = resolve(process.env.INIT_CWD ?? '', given);
  if (!existsSync(folder) || !statSync(folder).isDirectory())
    throw new Problem(`Not a folder: ${folder}`);
  for (const place of [folder, join(folder, 'slides')]) {
    const slides = existsSync(place) ? slidesIn(place) : [];
    if (slides.length > 0) return { folder: place, slides };
  }
  throw new Problem(`No images named by slide number (1.png, 2.png ...) in ${folder}`);
}

/** Every number from 1 on, once each, and as many as the post's carousel.md asks for. */
function checkNumbers(folder, slides) {
  const numbers = new Set(slides.map(({ number }) => number));
  if (numbers.size < slides.length)
    throw new Problem(
      `Two images have the same number: ${slides.map(({ file }) => file).join(', ')}`,
    );
  const prompt = join(folder, '..', 'carousel.md');
  const planned = existsSync(prompt)
    ? (readFileSync(prompt, 'utf8').match(/^Slide \d+\s*$/gm) ?? []).length
    : 0;
  const count = planned || slides.length;
  const missing = Array.from({ length: count }, (_, i) => i + 1).filter((n) => !numbers.has(n));
  if (missing.length > 0) throw new Problem(`Missing slide: ${missing.join(', ')}`);
  if (slides.length > count)
    throw new Problem(`${slides.length} images, but carousel.md has ${count} slides`);
}

/** Playwright's own browser, or else the Chrome or Edge of this computer. */
async function openBrowser() {
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel });
    } catch {
      // Not installed: try the next one.
    }
  }
  throw new Problem('No browser found. Run once: npx playwright install chromium');
}

async function makePdf(folder, slides) {
  const pages = slides.map(({ file, type }) => {
    const data = readFileSync(join(folder, file)).toString('base64');
    return `<img src="data:image/${type};base64,${data}">`;
  });
  const browser = await openBrowser();
  try {
    const page = await browser.newPage();
    await page.setContent(
      `<style>
        @page { size: ${PAGE.width} ${PAGE.height}; margin: 0 }
        body { margin: 0 }
        img { display: block; width: ${PAGE.width}; height: ${PAGE.height}; object-fit: cover; break-after: page }
        img:last-child { break-after: auto }
      </style>${pages.join('')}`,
    );
    const sizes = await page.$$eval('img', (images) =>
      Promise.all(
        images.map(async (image) => {
          const readable = await image.decode().then(
            () => true,
            () => false,
          );
          return readable ? [image.naturalWidth, image.naturalHeight] : null;
        }),
      ),
    );
    const wrong = slides.flatMap(({ file }, i) => {
      if (!sizes[i]) return `${file} (cannot be read)`;
      const [width, height] = sizes[i];
      // A little off is cut at the edges. More than that would lose a part of the slide.
      return Math.abs(width / height / SHAPE - 1) <= 0.04 ? [] : `${file} (${width} x ${height})`;
    });
    if (wrong.length > 0)
      throw new Problem(`Not a 4:5 portrait image, make it again: ${wrong.join(', ')}`);
    return await page.pdf({ ...PAGE, printBackground: true });
  } finally {
    await browser.close();
  }
}

function save(file, pdf) {
  try {
    writeFileSync(file, pdf);
  } catch (error) {
    if (!['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) throw error;
    throw new Problem(`${file} is open in another program: close it and run this again`);
  }
}

const given = process.argv.slice(2);
try {
  if (given.length !== 1) throw new Problem('Usage: npm run linkedin:pdf "<slides folder>"');
  const { folder, slides } = findSlides(given[0]);
  checkNumbers(folder, slides);
  const file = join(folder, 'carousel.pdf');
  const pdf = await makePdf(folder, slides);
  save(file, pdf);
  console.log(`${slides.length} slides: ${slides.map(({ file: name }) => name).join(', ')}`);
  console.log(`${file} (${(pdf.length / 1e6).toFixed(1)} MB)`);
} catch (error) {
  if (!(error instanceof Problem)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
