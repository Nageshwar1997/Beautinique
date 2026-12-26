// Soft sounds made from filtered noise and short tones: no music, no voice, no sound files.
const RATE = 48_000;

function noise(context, seconds) {
  const buffer = context.createBuffer(1, Math.ceil(seconds * RATE), RATE);
  const data = buffer.getChannelData(0);
  let seed = 7;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16_807) % 2_147_483_647;
    data[i] = (seed / 2_147_483_647) * 2 - 1;
  }
  return buffer;
}

function swell(gain, at, length, peak) {
  const curve = Float32Array.from(
    { length: 64 },
    (_, i) => peak * Math.sin((Math.PI * i) / 63) ** 2,
  );
  gain.gain.value = 0;
  gain.gain.setValueCurveAtTime(curve, at, length);
}

const air = (tone, peak, width) => (context, out, hiss, at, length) => {
  const source = new AudioBufferSourceNode(context, { buffer: hiss, loop: true });
  const filter = new BiquadFilterNode(context, { type: 'bandpass', frequency: tone, Q: width });
  filter.frequency.setValueAtTime(tone * 0.7, at);
  filter.frequency.linearRampToValueAtTime(tone * 1.3, at + length * 0.55);
  filter.frequency.linearRampToValueAtTime(tone * 0.8, at + length);
  const gain = new GainNode(context);
  swell(gain, at, length, peak);
  source.connect(filter).connect(gain).connect(out);
  source.start(at, (at * 0.37) % 1);
  source.stop(at + length);
};

const tone = (partials, peak, fade) => (context, out, hiss, at) => {
  for (const [frequency, share] of partials) {
    const wave = new OscillatorNode(context, { frequency });
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak * share, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + fade);
    wave.connect(gain).connect(out);
    wave.start(at);
    wave.stop(at + fade);
  }
};

/** Name → [sound, its usual length in seconds]. */
export const SOUNDS = {
  camera: [air(480, 0.6, 0.7), 1.3],
  glide: [air(720, 0.16, 0.8), 1],
  draw: [air(3200, 0.09, 1.1), 1.5],
  shine: [air(5200, 0.08, 0.9), 1.6],
  tap: [
    (context, out, hiss, at) => {
      tone(
        [
          [176, 1],
          [262, 0.4],
        ],
        0.1,
        0.14,
      )(context, out, hiss, at);
      air(2100, 0.12, 0.8)(context, out, hiss, at, 0.035);
    },
    0.2,
  ],
  chime: [
    tone(
      [
        [1046.5, 1],
        [2093, 0.32],
        [3140, 0.12],
      ],
      0.035,
      1.1,
    ),
    1.1,
  ],
};

/** `cues` is a list of [name, second, length?]. Returns 48 kHz stereo sound of the film's length. */
export async function mixSound(cues, seconds) {
  const context = new OfflineAudioContext(2, seconds * RATE, RATE);
  const hiss = noise(context, 2);
  for (const [name, at, length = SOUNDS[name]?.[1]] of cues) {
    if (!SOUNDS[name]) throw new Error(`No sound "${name}": use ${Object.keys(SOUNDS).join(', ')}`);
    SOUNDS[name][0](context, context.destination, hiss, at, length);
  }
  return context.startRendering();
}
