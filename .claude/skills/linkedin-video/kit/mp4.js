// Writes one H.264 video track and one AAC sound track into an MP4 file that can start playing early.
const text = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const number =
  (size) =>
  (...values) => {
    const out = new Uint8Array(values.length * size);
    values.forEach((value, i) => {
      for (let k = 0; k < size; k++)
        out[i * size + k] = Math.floor(value / 256 ** (size - 1 - k)) % 256;
    });
    return out;
  };
const [u8, u16, u24, u32] = [1, 2, 3, 4].map(number);

function join(parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
const box = (name, ...parts) => {
  const body = join(parts);
  return join([u32(body.length + 8), text(name), body]);
};
const full = (name, flags, ...parts) => box(name, u32(flags), ...parts);

const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
const MOVIE_SCALE = 1000;

function track(
  id,
  { kind, scale, length, width = 0, height = 0, entry, times, sizes, keys, runs },
  offsets,
) {
  const sound = kind === 'soun';
  return box(
    'trak',
    full(
      'tkhd',
      3,
      u32(0, 0, id, 0, Math.round((length / scale) * MOVIE_SCALE), 0, 0),
      u16(0, 0, sound ? 0x100 : 0, 0),
      MATRIX,
      u32(width * 65_536, height * 65_536),
    ),
    box(
      'mdia',
      full('mdhd', 0, u32(0, 0, scale, length), u16(0x55c4, 0)),
      full('hdlr', 0, u32(0), text(kind), u32(0, 0, 0), text(sound ? 'Sound\0' : 'Video\0')),
      box(
        'minf',
        sound ? full('smhd', 0, u32(0)) : full('vmhd', 1, u32(0, 0)),
        box('dinf', full('dref', 0, u32(1), full('url ', 1))),
        box(
          'stbl',
          full('stsd', 0, u32(1), entry),
          full('stts', 0, u32(times.length), u32(...times.flat())),
          ...(keys ? [full('stss', 0, u32(keys.length), u32(...keys))] : []),
          full('stsc', 0, u32(runs.length), ...runs.map((count, i) => u32(i + 1, count, 1))),
          full('stsz', 0, u32(0, sizes.length), ...sizes.map((size) => u32(size))),
          full('stco', 0, u32(offsets.length), u32(...offsets)),
        ),
      ),
    ),
  );
}

function videoEntry({ width, height, setup }) {
  return box(
    'avc1',
    u16(0, 0, 0, 1),
    u32(0, 0, 0, 0),
    u16(width, height),
    u32(0x480000, 0x480000, 0),
    u16(1),
    new Uint8Array(32),
    u16(24, 0xffff),
    box('avcC', setup),
    // BT.709, limited range: the colours of HD video.
    box('colr', text('nclx'), u16(1, 1, 1), u8(0)),
  );
}

function soundEntry({ rate, bitrate, setup }) {
  const tag = (id, ...parts) => {
    const body = join(parts);
    return join([u8(id, body.length), body]);
  };
  const decoder = tag(4, u8(0x40, 0x15), u24(0), u32(bitrate, bitrate), tag(5, setup));
  return box(
    'mp4a',
    u16(0, 0, 0, 1),
    u32(0, 0),
    u16(2, 16, 0, 0),
    u32(rate * 65_536),
    full('esds', 0, tag(3, u16(1), u8(0), decoder, tag(6, u8(2)))),
  );
}

/** Splits samples into one run a second, so sound and picture sit close together in the file. */
function bySecond(samples, perSecond) {
  const runs = [];
  samples.forEach((sample, i) => (runs[Math.floor(i / perSecond)] ??= []).push(sample));
  return runs;
}

export function writeMp4({ video, sound }) {
  const pictures = bySecond(video.samples, video.fps);
  const sounds = bySecond(sound.samples, sound.rate / 1024);
  const tracks = [
    {
      kind: 'vide',
      scale: video.fps * 512,
      length: video.samples.length * 512,
      width: video.width,
      height: video.height,
      entry: videoEntry(video),
      times: [[video.samples.length, 512]],
      sizes: video.samples.map(({ data }) => data.length),
      keys: video.samples.flatMap(({ key }, i) => (key ? [i + 1] : [])),
      runs: pictures.map((run) => run.length),
    },
    {
      kind: 'soun',
      scale: sound.rate,
      length: sound.length,
      entry: soundEntry(sound),
      times: [
        [sound.samples.length - 1, 1024],
        [1, sound.length - (sound.samples.length - 1) * 1024],
      ],
      sizes: sound.samples.map(({ data }) => data.length),
      runs: sounds.map((run) => run.length),
    },
  ];
  const order = Array.from({ length: Math.max(pictures.length, sounds.length) }, (_, i) =>
    [
      [0, pictures[i]],
      [1, sounds[i]],
    ].filter(([, run]) => run),
  ).flat();

  const head = box('ftyp', text('isom'), u32(0x200), text('isomiso2avc1mp41'));
  const moov = (start) => {
    const offsets = [[], []];
    let at = start;
    for (const [i, run] of order) {
      offsets[i].push(at);
      at += run.reduce((sum, { data }) => sum + data.length, 0);
    }
    const seconds = video.samples.length / video.fps;
    return box(
      'moov',
      full(
        'mvhd',
        0,
        u32(0, 0, MOVIE_SCALE, seconds * MOVIE_SCALE, 0x10000),
        u16(0x100, 0),
        u32(0, 0),
        MATRIX,
        u32(0, 0, 0, 0, 0, 0, 3),
      ),
      ...tracks.map((one, i) => track(i + 1, one, offsets[i])),
    );
  };
  const start = head.length + moov(0).length + 8;
  return join([
    head,
    moov(start),
    box('mdat', ...order.flatMap(([, run]) => run.map(({ data }) => data))),
  ]);
}
