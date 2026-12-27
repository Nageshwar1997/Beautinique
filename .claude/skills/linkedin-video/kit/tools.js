// Runs in a page of its own: puts frames and sound into video.mp4, makes contact sheets, and plays
// the finished file back to check it.
import { writeMp4 } from './mp4.js';
import { HEIGHT, TALL, WIDTH } from './size.js';
import { mixSound } from './sound.js';

const RATE = 48_000;
const BITRATE = { video: 14_000_000, sound: 192_000 };

const save = (name, body) => fetch(`/save/${name}`, { method: 'POST', body });
const picture = async (i) => createImageBitmap(await (await fetch(`/frame/${i}`)).blob());

function collect(Encoder, settings) {
  const samples = [];
  let setup;
  let failed;
  const encoder = new Encoder({
    output(chunk, { decoderConfig } = {}) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === 'key' });
      if (decoderConfig?.description) setup ??= new Uint8Array(decoderConfig.description.slice(0));
    },
    error: (error) => (failed = error),
  });
  encoder.configure(settings);
  const check = () => {
    if (failed) throw failed;
  };
  return {
    encoder,
    check,
    async finish() {
      await encoder.flush();
      check();
      return { samples, setup };
    },
  };
}

/** Tiny copies of the drawn frames, by frame number: the check compares the finished file to them. */
const drawnSmall = new Map();
const large = new OffscreenCanvas(WIDTH, HEIGHT);
const [TINY_W, TINY_H] = [WIDTH / 20, HEIGHT / 20];
const tiny = new OffscreenCanvas(TINY_W, TINY_H).getContext('2d', { willReadFrequently: true });
tiny.imageSmoothingQuality = 'high';
function small(image) {
  large.getContext('2d').drawImage(image, 0, 0, WIDTH, HEIGHT);
  tiny.drawImage(large, 0, 0, TINY_W, TINY_H);
  return tiny.getImageData(0, 0, TINY_W, TINY_H).data;
}

async function encodePictures(count, fps, compare) {
  const { encoder, check, finish } = collect(VideoEncoder, {
    codec: 'avc1.640028',
    width: WIDTH,
    height: HEIGHT,
    framerate: fps,
    bitrate: BITRATE.video,
    hardwareAcceleration: 'prefer-software',
    latencyMode: 'quality',
    avc: { format: 'avc' },
  });
  const workers = Array.from(
    { length: 3 },
    () => new Worker(`/kit/colours.js${location.search}`, { type: 'module' }),
  );
  const ask = (i) =>
    new Promise((resolve, reject) => {
      const worker = workers[i % workers.length];
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = ({ message }) => reject(new Error(message));
      worker.postMessage(i);
    });
  // Each worker has one frame in hand; the encoder takes them in order.
  const coming = workers.map((_, i) => ask(i));
  for (let i = 0; i < count; i++) {
    const { picture, drawing } = await coming[i % workers.length];
    if (i + workers.length < count) coming[i % workers.length] = ask(i + workers.length);
    if (compare.includes(i)) drawnSmall.set(i, small(drawing));
    drawing.close();
    const frame = new VideoFrame(picture, {
      format: 'I420',
      codedWidth: WIDTH,
      codedHeight: HEIGHT,
      timestamp: Math.round((i * 1e6) / fps),
      duration: Math.round(1e6 / fps),
      colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
    });
    encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    check();
    while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4));
  }
  for (const worker of workers) worker.terminate();
  return finish();
}

async function encodeSound(cues, seconds) {
  const mixed = await mixSound(cues, seconds);
  const { encoder, finish } = collect(AudioEncoder, {
    codec: 'mp4a.40.2',
    sampleRate: RATE,
    numberOfChannels: 2,
    bitrate: BITRATE.sound,
  });
  const length = mixed.length;
  const planes = new Float32Array(length * 2);
  planes.set(mixed.getChannelData(0), 0);
  planes.set(mixed.getChannelData(1), length);
  encoder.encode(
    new AudioData({
      format: 'f32-planar',
      sampleRate: RATE,
      numberOfFrames: length,
      numberOfChannels: 2,
      timestamp: 0,
      data: planes,
    }),
  );
  const { samples, setup } = await finish();
  return { samples: samples.slice(0, Math.ceil(length / 1024)), setup, length };
}

async function sheet(name, times, draw) {
  // A few moments are shown large, to see detail; many are shown small, to see the flow.
  const columns = (times.length <= 4 ? 2 : 4) * (TALL ? 2 : 1);
  const w = 1920 / columns;
  const h = (w * HEIGHT) / WIDTH;
  const canvas = new OffscreenCanvas(columns * w, Math.ceil(times.length / columns) * h);
  const pen = canvas.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  for (const [i, time] of times.entries()) {
    const [x, y] = [(i % columns) * w, Math.floor(i / columns) * h];
    pen.drawImage(await draw(time, i), x, y, w, h);
    pen.fillStyle = 'rgba(0,0,0,.6)';
    pen.fillRect(x, y, 56, 20);
    pen.fillStyle = '#fff';
    pen.font = '13px sans-serif';
    pen.fillText(`${time.toFixed(2)}s`, x + 6, y + 14);
  }
  await save(name, await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 }));
}

window.tools = {
  look: (times) => sheet('film-look.jpg', times, (time, i) => picture(i)),

  async render({ count, fps, cues, times }) {
    const [video, sound] = await Promise.all([
      encodePictures(
        count,
        fps,
        times.map((time) => Math.round(time * fps)),
      ),
      encodeSound(cues, count / fps),
    ]);
    if (video.samples.length !== count)
      throw new Error(`Encoder gave ${video.samples.length} pictures for ${count} frames`);
    await save(
      'video.mp4',
      writeMp4({
        video: { ...video, width: WIDTH, height: HEIGHT, fps },
        sound: { ...sound, rate: RATE, bitrate: BITRATE.sound },
      }),
    );
  },

  /** Plays the saved file, as a viewer's browser would, compares it to what was drawn, and reports
   *  what is really in it. */
  async check({ fps, times, cover }) {
    const file = await (await fetch('/save/video.mp4')).blob();
    const player = document.createElement('video');
    player.muted = true;
    player.src = URL.createObjectURL(file);
    await new Promise((resolve, reject) => {
      player.onloadeddata = resolve;
      player.onerror = () => reject(new Error(`video.mp4 does not play: ${player.error.message}`));
    });
    // "seeked" comes before the new picture does, so wait for the picture of that very moment.
    const go = async (time) => {
      await new Promise((resolve, reject) => {
        const late = setTimeout(
          () => reject(new Error(`video.mp4 shows nothing at ${time}s`)),
          9000,
        );
        const wait = () =>
          player.requestVideoFrameCallback((now, { mediaTime }) => {
            if (Math.abs(mediaTime - time) > 0.6 / fps) return wait();
            clearTimeout(late);
            resolve();
          });
        wait();
        player.currentTime = time + 0.2 / fps;
      });
      return player;
    };
    let furthest = 0;
    await sheet('film-sheet.jpg', times, async (time) => {
      const shown = small(await go(time));
      const meant = drawnSmall.get(Math.round(time * fps));
      const off = shown.reduce((sum, v, i) => sum + Math.abs(v - meant[i]), 0) / shown.length;
      if (off > 3)
        throw new Error(`video.mp4 at ${time}s is not the drawn frame (${off.toFixed(1)})`);
      furthest = Math.max(furthest, off);
      return player;
    });
    const still = new OffscreenCanvas(WIDTH, HEIGHT);
    still.getContext('2d').drawImage(await go(cover), 0, 0);
    await save('cover.jpg', await still.convertToBlob({ type: 'image/jpeg', quality: 0.95 }));

    const heard = await new OfflineAudioContext(2, RATE, RATE).decodeAudioData(
      await file.arrayBuffer(),
    );
    const wave = heard.getChannelData(0);
    const loudness = Array.from({ length: Math.floor(heard.duration) }, (_, second) => {
      let sum = 0;
      for (let i = second * RATE; i < (second + 1) * RATE; i++) sum += wave[i] ** 2;
      return Math.round(10 * Math.log10(sum / RATE + 1e-9));
    });
    return {
      seconds: player.duration,
      size: `${player.videoWidth}x${player.videoHeight}`,
      colourError: Number(furthest.toFixed(2)),
      megabytes: Number((file.size / 1e6).toFixed(1)),
      peak: Number(wave.reduce((most, v) => Math.max(most, Math.abs(v)), 0).toFixed(2)),
      loudness: loudness.join(' '),
    };
  },
};
window.ready = Promise.resolve();
