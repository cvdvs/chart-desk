// ============================================================
// A looping canvas as an MP4, made in the page (for the moving phrase cards).
// The browser's own H.264 encoder (WebCodecs) does the compressing; the small
// writer below puts its frames into an MP4 file. No library, and nothing is
// sent anywhere. calc-card.js loads it with Moving.
// ============================================================

// ————— the file: boxes inside boxes, each one its length, a four-letter name and what it holds —————
const num = (size, v) => Uint8Array.from({ length: size }, (_, i) => Math.floor(v / 256 ** (size - 1 - i)) & 255);
const u8 = (v) => num(1, v), u16 = (v) => num(2, v), u32 = (v) => num(4, v), none = (n) => new Uint8Array(n);
const str = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const box = (name, ...parts) => { const body = join(parts); return join([u32(body.length + 8), str(name), body]); };
const full = (name, flags, ...parts) => box(name, u8(0), num(3, flags), ...parts);
const MATRIX = join([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));

/** One silent square H.264 track. samples: { data, key, at } in the encoder's order, at = when it shows, in microseconds */
export function mp4({ size, fps, description, samples }) {
  const TICK = 512, SCALE = fps * TICK, n = samples.length, length = n * TICK;
  // an encoder may send frames out of order (B-frames): then each one's showing time is written as an offset
  const shows = samples.map((s) => Math.round((s.at * fps) / 1e6)), late = Math.max(0, ...shows.map((s, i) => i - s)), shuffled = shows.some((s, i) => s !== i);
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const avc1 = box('avc1', none(6), u16(1), none(16), u16(size), u16(size), u32(0x480000), u32(0x480000), none(4), u16(1), none(32), u16(24), u16(0xffff),
    box('avcC', new Uint8Array(description)),
    box('colr', str('nclx'), u16(1), u16(13), u16(1), u8(0)));   // BT.709 colors, sRGB curve, limited range: what toVideo writes
  const moov = (offset) => box('moov',
    full('mvhd', 0, none(8), u32(SCALE), u32(length), u32(0x10000), u16(0x100), none(10), MATRIX, none(24), u32(2)),
    box('trak',
      full('tkhd', 3, none(8), u32(1), none(4), u32(length), none(16), MATRIX, u32(size * 65536), u32(size * 65536)),
      ...(late ? [box('edts', full('elst', 0, u32(1), u32(length), u32(late * TICK), u32(0x10000)))] : []),
      box('mdia',
        full('mdhd', 0, none(8), u32(SCALE), u32(length), u16(0x55c4), none(2)),
        full('hdlr', 0, none(4), str('vide'), none(12), str('Video\0')),
        box('minf', full('vmhd', 1, none(8)), box('dinf', full('dref', 0, u32(1), full('url ', 1))),
          box('stbl', full('stsd', 0, u32(1), avc1), full('stts', 0, u32(1), u32(n), u32(TICK)),
            ...(shuffled ? [full('ctts', 0, u32(n), ...shows.flatMap((s, i) => [u32(1), u32((s - i + late) * TICK)]))] : []),
            full('stss', 0, u32(keys.length), ...keys.map(u32)), full('stsc', 0, u32(1), u32(1), u32(n), u32(1)),
            full('stsz', 0, u32(0), u32(n), ...samples.map((s) => u32(s.data.length))), full('stco', 0, u32(1), u32(offset)))))));
  const ftyp = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41'));
  // the index goes first, so a player can start before the whole file is there
  return join([ftyp, moov(ftyp.length + moov(0).length + 8), box('mdat', ...samples.map((s) => s.data))]);
}

// ————— the frames —————
export const canMakeVideo = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
const { port1, port2 } = new MessageChannel();
export const breath = () => new Promise((go) => { port1.onmessage = go; port2.postMessage(0); });   // lets the page draw; unlike a timer, it isn't slowed in a background tab

/** A canvas's pixels as limited-range BT.709 video (I420), the kind every player and site reads the same way: left to
 *  itself, Safari's encoder writes full range */
function toVideo(rgba, size, out) {
  const px = new Uint32Array(rgba.buffer), half = size / 2;
  for (let i = 0; i < px.length; i++) { const p = px[i]; out[i] = ((11966 * (p & 255) + 40254 * ((p >> 8) & 255) + 4064 * ((p >> 16) & 255) + 32768) >> 16) + 16; }
  let u = size * size, v = u + half * half;
  for (let y = 0; y < size; y += 2) for (let x = 0, i = y * size; x < size; x += 2, i += 2) {   // the colors at half size, each from four pixels
    const a = px[i], b = px[i + 1], c = px[i + size], d = px[i + size + 1];
    const red = (a & 255) + (b & 255) + (c & 255) + (d & 255), green = ((a >> 8) & 255) + ((b >> 8) & 255) + ((c >> 8) & 255) + ((d >> 8) & 255), blue = ((a >> 16) & 255) + ((b >> 16) & 255) + ((c >> 16) & 255) + ((d >> 16) & 255);
    out[u++] = ((28785 * blue - 6596 * red - 22189 * green + 131072) >> 18) + 128;
    out[v++] = ((28784 * red - 26145 * green - 2639 * blue + 131072) >> 18) + 128;
  }
  return out;
}

/** Paints one loop, frame by frame, on a canvas of its own and gives back the MP4, or null when stopped() says so */
export async function makeVideo({ size, paint, frames, fps, bitrate = 16e6, progress = () => {}, stopped = () => false }) {
  const sheet = (opts) => { const c = document.createElement('canvas'); c.width = c.height = size; return c.getContext('2d', opts); };
  // painted on one canvas and read from another: Chrome takes a canvas it is asked to read again and again off the
  // graphics chip, and from then on a pattern stamped from a printed sheet takes a minute
  const ctx = sheet(), reader = sheet({ willReadFrequently: true }), yuv = new Uint8Array(size * size * 1.5), samples = [];
  const colorSpace = { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'bt709', fullRange: false };
  let description = null, failed = null, config = null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {   // High, Main, Baseline
    const c = { codec, width: size, height: size, bitrate, framerate: fps, avc: { format: 'avc' } };
    if ((await VideoEncoder.isConfigSupported(c).catch(() => null))?.supported) { config = c; break; }
  }
  if (!config) throw new Error('this browser has no H.264 encoder');
  const enc = new VideoEncoder({
    output: (chunk, meta) => {
      description = meta?.decoderConfig?.description ?? description;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === 'key', at: chunk.timestamp });
    },
    error: (e) => { failed = e; },
  });
  enc.configure(config);
  try {
    for (let i = 0; i < frames && !failed; i++) {
      if (stopped()) return null;
      paint(ctx, i / frames);
      reader.drawImage(ctx.canvas, 0, 0);
      const frame = new VideoFrame(toVideo(reader.getImageData(0, 0, size, size).data, size, yuv), { format: 'I420', codedWidth: size, codedHeight: size, timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps), colorSpace });
      enc.encode(frame, { keyFrame: i % (2 * fps) === 0 });
      frame.close();
      progress((i + 1) / frames);
      do await breath(); while (enc.encodeQueueSize > 4 && !failed);
    }
    if (!failed) await enc.flush();
  } finally { if (enc.state !== 'closed') enc.close(); }
  if (failed) throw failed;
  return new Blob([mp4({ size, fps, description, samples })], { type: 'video/mp4' });
}
