// ============================================================
// A looping canvas as a GIF, made in the page (for the moving phrase cards):
// for chats and email, where a video waits for a click. A GIF holds 256 colors,
// so the ones that stand for all the rest are chosen first, from frames spread
// over the loop; then each frame stores only what changed since the one before.
// No library, and nothing is sent anywhere. calc-card.js loads it with Moving.
// ============================================================
import { breath } from './calc-video.js';

export const SIDE = 540, DELAY = 6;   // half the card, and hundredths of a second a frame: small enough to send

const SAME = 255;   // the color number that means "leave what is there"
const u16 = (v) => [v & 255, v >> 8];
const str = (s) => Array.from(s, (c) => c.charCodeAt(0));

// ————— the file —————
const SLOTS = 1 << 13, keys = new Int32Array(SLOTS), codes = new Uint16Array(SLOTS);

/** The GIF's own compression (LZW): each run of color numbers seen before becomes one code of 9 to 12 bits. The list of
 *  runs starts over when it is full. Writes into out, gives back how many bytes */
function squeeze(px, out) {
  let n = 0, held = 0, bits = 0, width = 9, next = 258;
  const put = (code) => { held |= code << bits; bits += width; while (bits >= 8) { out[n++] = held & 255; held >>>= 8; bits -= 8; } };
  keys.fill(-1);
  put(256);
  let run = px[0];
  for (let i = 1; i < px.length; i++) {
    const key = (run << 8) | px[i];
    let s = Math.imul(key, 0x9E3779B1) >>> 19;
    while (keys[s] !== key && keys[s] !== -1) s = (s + 1) & (SLOTS - 1);
    if (keys[s] === key) { run = codes[s]; continue; }
    put(run);
    if (next === 4096) { put(256); keys.fill(-1); next = 258; width = 9; }
    else { keys[s] = key; codes[s] = next; if (next === 1 << width) width++; next++; }
    run = px[i];
  }
  put(run);
  if (next === 1 << width && width < 12) width++;   // a reader is one run behind, and has just caught up
  put(257);
  if (bits) out[n++] = held & 255;
  return n;
}

/** Writes a looping GIF, one picture at a time. colors: up to 255 of [red, green, blue]; delay: hundredths of a second.
 *  add() takes one color number per pixel */
export function gifWriter({ size, delay, colors }) {
  const table = new Uint8Array(768), parts = [];
  colors.forEach((c, i) => table.set(c, i * 3));
  parts.push(Uint8Array.from([...str('GIF89a'), ...u16(size), ...u16(size), 0xf7, 0, 0]), table,
    Uint8Array.from([0x21, 0xff, 11, ...str('NETSCAPE2.0'), 3, 1, 0, 0, 0]));   // over and over, without end
  const last = new Uint8Array(size * size), out = new Uint8Array(Math.ceil(size * size * 1.5) + 16);
  let control = null, first = true;
  return {
    add(px) {
      let left = size, top = size, right = -1, bottom = -1;
      if (first) { left = top = 0; right = bottom = size - 1; }
      else for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) if (px[i] !== last[i]) {
        if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; bottom = y;
      }
      if (right < 0) { const t = control[4] + control[5] * 256 + delay; control[4] = t & 255; control[5] = t >> 8; return; }   // nothing moved: the last one stays longer
      const w = right - left + 1, tall = bottom - top + 1, cut = new Uint8Array(w * tall);
      for (let y = 0, k = 0; y < tall; y++) for (let x = 0, i = (top + y) * size + left; x < w; x++, i++, k++) cut[k] = !first && px[i] === last[i] ? SAME : px[i];
      control = Uint8Array.from([0x21, 0xf9, 4, first ? 4 : 5, ...u16(delay), SAME, 0]);
      parts.push(control, Uint8Array.from([0x2c, ...u16(left), ...u16(top), ...u16(w), ...u16(tall), 0, 8]));
      const n = squeeze(cut, out), body = new Uint8Array(n + Math.ceil(n / 255) + 1);   // in blocks of 255, each with its length in front
      for (let i = 0, k = 0; i < n; i += 255) { const m = Math.min(255, n - i); body[k++] = m; body.set(out.subarray(i, i + m), k); k += m; }
      parts.push(body);
      last.set(px);
      first = false;
    },
    end: () => new Blob([...parts, Uint8Array.of(0x3b)], { type: 'image/gif' }),
  };
}

// ————— the colors —————
const bin = (p) => ((p >> 2) & 63) << 12 | ((p >> 10) & 63) << 6 | ((p >> 18) & 63);   // a pixel's place in a cube of 64 × 64 × 64 shades
const EYE = [2, 4, 3];   // how much a step in red, green or blue shows

/** Counts the colors of the frames it is shown, picks the 255 that stand for them best, and turns pixels into their numbers */
export function palette() {
  const count = new Uint32Array(1 << 18), sum = [0, 1, 2].map(() => new Float64Array(1 << 18)), near = new Int16Array(1 << 18).fill(-1);
  let colors = [];
  const closest = (c) => {
    let best = 0, off = Infinity;
    for (let i = 0; i < colors.length; i++) { const d = EYE[0] * (c[0] - colors[i][0]) ** 2 + EYE[1] * (c[1] - colors[i][1]) ** 2 + EYE[2] * (c[2] - colors[i][2]) ** 2; if (d < off) { off = d; best = i; } }
    return best;
  };
  return {
    see(px) { for (let i = 0; i < px.length; i++) { const p = px[i], b = bin(p); count[b]++; sum[0][b] += p & 255; sum[1][b] += (p >> 8) & 255; sum[2][b] += (p >> 16) & 255; } },
    choose(most = 255) {
      const all = [];
      for (let b = 0; b < count.length; b++) if (count[b]) all.push({ b, w: count[b], c: sum.map((s) => s[b] / count[b]) });
      // boxes of colors: the one whose colors are furthest from their average is cut in two, where that helps most
      const weigh = (list) => {
        let w = 0; const m = [0, 0, 0], sq = [0, 0, 0];
        for (const x of list) { w += x.w; for (let k = 0; k < 3; k++) { m[k] += x.w * x.c[k]; sq[k] += x.w * x.c[k] ** 2; } }
        const spread = m.map((v, k) => EYE[k] * (sq[k] - (v * v) / w));
        return { list, w, mean: m.map((v) => v / w), off: spread[0] + spread[1] + spread[2], along: spread.indexOf(Math.max(...spread)) };
      };
      const boxes = [weigh(all)];
      while (boxes.length < most) {
        let at = 0;
        for (let i = 1; i < boxes.length; i++) if (boxes[i].off > boxes[at].off) at = i;
        const { list, w, mean, off, along } = boxes[at];
        if (list.length < 2 || off < 1) break;
        list.sort((p, q) => p.c[along] - q.c[along]);
        let left = 0, held = 0, cut = 1, best = -1;
        for (let i = 0; i < list.length - 1; i++) {
          left += list[i].w; held += list[i].w * list[i].c[along];
          const gain = (held - left * mean[along]) ** 2 / (left * (w - left));
          if (gain > best) { best = gain; cut = i + 1; }
        }
        boxes.splice(at, 1, weigh(list.slice(0, cut)), weigh(list.slice(cut)));
      }
      colors = boxes.map((x) => x.mean);
      // then each color moves to the middle of the shades nearest to it, twice
      for (let pass = 0; pass < 2; pass++) {
        const w = new Float64Array(colors.length), m = colors.map(() => [0, 0, 0]);
        for (const x of all) { const i = closest(x.c); w[i] += x.w; for (let k = 0; k < 3; k++) m[i][k] += x.w * x.c[k]; }
        colors = colors.map((c, i) => (w[i] ? m[i].map((v) => v / w[i]) : c));
      }
      colors = colors.map((c) => c.map(Math.round));
      for (const x of all) near[x.b] = closest(x.c);
      return colors;
    },
    number(px, out) {
      for (let i = 0; i < px.length; i++) {
        const p = px[i], b = bin(p);
        if (near[b] < 0) near[b] = closest([p & 255, (p >> 8) & 255, (p >> 16) & 255]);
        out[i] = near[b];
      }
      return out;
    },
  };
}

// ————— the frames —————
/** Paints one loop at full size (from), frame by frame, and gives back a GIF of it at another (size), or null when
 *  stopped() says so. The colors are chosen from a few of the frames (looks) */
export async function makeGif({ from, size = SIDE, paint, seconds, delay = DELAY, looks = 20, progress = () => {}, stopped = () => false }) {
  const sheet = (n, opts) => { const c = document.createElement('canvas'); c.width = c.height = n; return c.getContext('2d', opts); };
  const ctx = sheet(from), reader = sheet(size, { willReadFrequently: true });   // painted on one, read from the other (see calc-video.js)
  const frames = Math.round((seconds * 100) / delay), shades = palette(), steps = looks + frames;
  const frame = (i) => { paint(ctx, i / frames); reader.drawImage(ctx.canvas, 0, 0, size, size); return new Uint32Array(reader.getImageData(0, 0, size, size).data.buffer); };
  for (let i = 0; i < looks; i++) {
    if (stopped()) return null;
    shades.see(frame(Math.floor((i * frames) / looks)));
    progress((i + 1) / steps);
    await breath();
  }
  const gif = gifWriter({ size, delay, colors: shades.choose() }), px = new Uint8Array(size * size);
  for (let i = 0; i < frames; i++) {
    if (stopped()) return null;
    gif.add(shades.number(frame(i), px));
    progress((looks + i + 1) / steps);
    await breath();
  }
  return gif.end();
}
