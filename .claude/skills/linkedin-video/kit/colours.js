// Turns one drawn frame into the colours of HD video. Runs in several workers at once: it is the slow part.
import { HEIGHT, WIDTH } from './size.js';

/** Fixed 8 x 8 pattern of rounding offsets (0 to 1): soft gradients keep no visible steps. */
const DITHER = Array.from({ length: 64 }, (_, i) => {
  let value = 0;
  for (let bit = 0; bit < 3; bit++) {
    const [x, y] = [(i >> bit) & 1, (i >> (3 + bit)) & 1];
    value = value * 4 + ((x ^ y) * 2 + y);
  }
  return (value + 0.5) / 64;
});

/** RGB to BT.709 video colours, so every player shows the theme's exact shades. */
function toVideoColours(rgba) {
  const out = new Uint8Array((WIDTH * HEIGHT * 3) / 2);
  const u = WIDTH * HEIGHT;
  const v = u + u / 4;
  for (let y = 0, i = 0, p = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++, i++, p += 4)
      out[i] =
        16 +
        DITHER[(y & 7) * 8 + (x & 7)] +
        0.182_586 * rgba[p] +
        0.614_231 * rgba[p + 1] +
        0.062_007 * rgba[p + 2];
  for (let y = 0, c = 0; y < HEIGHT; y += 2)
    for (let x = 0; x < WIDTH; x += 2, c++) {
      const a = (y * WIDTH + x) * 4;
      const b = a + WIDTH * 4;
      const red = (rgba[a] + rgba[a + 4] + rgba[b] + rgba[b + 4]) / 4;
      const green = (rgba[a + 1] + rgba[a + 5] + rgba[b + 1] + rgba[b + 5]) / 4;
      const blue = (rgba[a + 2] + rgba[a + 6] + rgba[b + 2] + rgba[b + 6]) / 4;
      const round = 128 + DITHER[((y >> 1) & 7) * 8 + ((x >> 1) & 7)];
      out[u + c] = round - 0.100_644 * red - 0.338_572 * green + 0.439_216 * blue;
      out[v + c] = round + 0.439_216 * red - 0.398_942 * green - 0.040_274 * blue;
    }
  return out;
}

const canvas = new OffscreenCanvas(WIDTH, HEIGHT).getContext('2d', { willReadFrequently: true });
onmessage = async ({ data: number }) => {
  const drawing = await createImageBitmap(await (await fetch(`/frame/${number}`)).blob());
  canvas.drawImage(drawing, 0, 0);
  const picture = toVideoColours(canvas.getImageData(0, 0, WIDTH, HEIGHT).data);
  postMessage({ picture, drawing }, [picture.buffer, drawing]);
};
