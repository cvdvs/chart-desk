// ============================================================
// The phrase card: a square picture of a reading, to keep or to share.
//
// Eleven backgrounds drawn on a canvas, each seeded by the phrase's AQ value,
// so two phrases that match draw the same picture. The first value is set in
// "field numerals": a 5 × 7 grid of rings and dots, solid squares when the
// value is a gold one.
//
// The picture is made on this device, and nothing here sends it. On a computer
// Post on X copies the picture, opens X's draft with the text, and says which
// keys paste it. On a phone Share to X hands the picture and the text to the
// share sheet; an iPhone allows that only inside the tap itself, so the picture
// is made ahead of time, after every change.
//
// Still | Moving: Moving is the same card over a looping background
// (calc-motion.js), saved as an MP4 (calc-video.js) or a GIF of half the size
// (calc-gif.js), both made in the page. A phone makes the file on the first tap
// and shares it on the second.
// ============================================================

export const SIZE = 1080, CELL = 36;
// The card's colorways. Each fills the same roles, so every background draws in any of them:
//   bg      the square, and where the window's tint starts      line   Plain's dots
//   text    the phrase and labels              signal the numerals, values and brightest marks
//   fill    big bright areas (Sonar's land)    deep   mid tones: trails, lines, second tones
//   accent  the complementary pop: specks, contours, arcs, the label over a gold value
//   dark, mid   the low bands (Whorl, Benday, Atlas), the window's tint and edges      block  Field's match blocks
//   slice   Slice's ramp, darkest to hottest
export const PALETTES = [
  ['pink', 'Pink', { bg: '#0D0614', line: '#2B1940', text: '#F1EAFF', signal: '#E284FD', fill: '#8F78F7', deep: '#8C44BF', accent: '#D4FF5C',
    dark: '#3E0D4F', mid: '#3A2FB4', block: '#8F78F7', slice: ['#06020A', '#2A0838', '#8C44BF', '#E284FD', '#FBE3FF'] }],
  ['blue', 'Blue', { bg: '#04081A', line: '#17213F', text: '#EAF2FF', signal: '#5FB4FF', fill: '#3D6BFF', deep: '#2242C4', accent: '#FFB547',
    dark: '#0B1A47', mid: '#1A2E96', block: '#3D6BFF', slice: ['#02040C', '#0A1640', '#2242C4', '#5FB4FF', '#E8F5FF'] }],
  ['teal', 'Teal', { bg: '#03100E', line: '#0F2F2A', text: '#E6FFF9', signal: '#36F0CF', fill: '#19BFA8', deep: '#0D8577', accent: '#FF6F9F',
    dark: '#05332D', mid: '#0A5B55', block: '#19BFA8', slice: ['#010807', '#042A25', '#0D8577', '#36F0CF', '#E2FFF8'] }],
  ['acid', 'Green & pink', { bg: '#0C0711', line: '#2A1F33', text: '#F3EEF7', signal: '#C6FF1A', fill: '#E284FD', deep: '#14A83C', accent: '#F7F3FF',
    dark: '#2A0838', mid: '#6A1F80', block: '#E284FD', slice: ['#04020A', '#2A0838', '#E284FD', '#C6FF1A', '#F7FFE0'] }],
  ['ember', 'Ember', { bg: '#08080B', line: '#24202C', text: '#F2EEE4', signal: '#FF8B19', fill: '#8047BF', deep: '#7363CB', accent: '#40CCF4',
    dark: '#24123F', mid: '#5312AD', block: '#8047BF', slice: ['#050407', '#24123F', '#C5682C', '#FF8B19', '#FFE3C6'] }],
  ['glow', 'Glow', { bg: '#08080C', line: '#1E1E2C', text: '#E8E8F0', signal: '#22F0DD', fill: '#8B5CFF', deep: '#7C4DFF', accent: '#C9CCD8',
    dark: '#18103F', mid: '#3A22A8', block: '#8B5CFF', slice: ['#040408', '#160C3A', '#7C4DFF', '#22F0DD', '#F0FFFE'] }],
  // four named after stones, in a tab of their own
  ['garnet', 'Garnet', { bg: '#10050A', line: '#3A1423', text: '#FFEDEC', signal: '#FF7080', fill: '#D42A52', deep: '#8F1C44', accent: '#A9E9FF',
    dark: '#3B0A1E', mid: '#6B1238', block: '#D42A52', slice: ['#080205', '#3B0A1E', '#B02048', '#FF7080', '#FFE6DF'] }, 'Stones'],
  ['citrine', 'Citrine', { bg: '#0E0B06', line: '#33290F', text: '#FFF7E0', signal: '#FFDC3D', fill: '#F2A20C', deep: '#A85F0A', accent: '#C7A6FF',
    dark: '#33200A', mid: '#6B3A0A', block: '#F2A20C', slice: ['#070502', '#33200A', '#B8660A', '#FFDC3D', '#FFFBE3'] }, 'Stones'],
  ['jade', 'Jade', { bg: '#06100C', line: '#1B3429', text: '#EFFAF1', signal: '#A9E8C0', fill: '#5DB58A', deep: '#2F7A5C', accent: '#FF9A86',
    dark: '#0E2C20', mid: '#1D5540', block: '#5DB58A', slice: ['#020705', '#0E2C20', '#3C8F6C', '#A9E8C0', '#FBFFF5'] }, 'Stones'],
  ['moonstone', 'Moonstone', { bg: '#090A0F', line: '#262A38', text: '#F6F7FC', signal: '#DDE5F8', fill: '#A9B8E0', deep: '#5E6C97', accent: '#FFB59E',
    dark: '#191E2E', mid: '#38436A', block: '#A9B8E0', slice: ['#040508', '#191E2E', '#5E6C97', '#C6D2F2', '#FFFFFF'] }, 'Stones'],
];
let VOID, SIGNAL, PHOSPHOR, DEEP, RETURN, LINE, BONE, DARK, MID, BLOCK, SLICE;
/** Sets the colors every painter reads; painting is synchronous, so a picture never mixes two colorways */
function usePalette(id) {
  const c = (PALETTES.find(([k]) => k === id) ?? PALETTES[0])[2];
  ({ bg: VOID, signal: SIGNAL, fill: PHOSPHOR, deep: DEEP, accent: RETURN, line: LINE, text: BONE, dark: DARK, mid: MID, block: BLOCK } = c);
  SLICE = [0, 0.42, 0.6, 0.78, 1].map((at, i) => [at, c.slice[i]]);
}
usePalette('pink');
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
export const MONO = 'ui-monospace, "SF Mono", Menlo, monospace';

export const BACKGROUNDS = [['field', 'Field'], ['sonar', 'Sonar'], ['coast', 'Coast'], ['benday', 'Benday'], ['drip', 'Drip'], ['whorl', 'Whorl'], ['slice', 'Slice'],
  ['atlas', 'Atlas'], ['rain', 'Rain'], ['globe', 'Globe'], ['plain', 'Plain']];

/** A small seeded random source: the same seed always gives the same run */
export function seeded(seed) {
  let a = (Math.imul(seed | 0, 0x9E3779B1) ^ 0x5BD1E995) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t) => t * t * (3 - 2 * t);
/** Fractal value noise, one number 0…1 per cell (fbm, with smoothed bilinear steps) */
export function noise(rows, cols, seed, { octaves = 5, base = 3, persistence = 0.55 } = {}) {
  const rnd = seeded(seed);
  const out = new Float64Array(rows * cols);
  const big = Math.max(rows, cols);
  let amp = 1;
  for (let o = 0; o < octaves; o++) {
    const n = base * 2 ** o;
    const gh = Math.max(3, Math.floor((n * rows) / big) + 3), gw = Math.max(3, Math.floor((n * cols) / big) + 3);
    const g = Array.from({ length: gh * gw }, rnd);
    for (let y = 0; y < rows; y++) {
      const gy = ((y + 0.5) / rows) * (gh - 1), y0 = Math.floor(gy), y1 = Math.min(gh - 1, y0 + 1), sy = smooth(gy - y0);
      for (let x = 0; x < cols; x++) {
        const gx = ((x + 0.5) / cols) * (gw - 1), x0 = Math.floor(gx), x1 = Math.min(gw - 1, x0 + 1), sx = smooth(gx - x0);
        const top = g[y0 * gw + x0] + (g[y0 * gw + x1] - g[y0 * gw + x0]) * sx;
        const bot = g[y1 * gw + x0] + (g[y1 * gw + x1] - g[y1 * gw + x0]) * sx;
        out[y * cols + x] += amp * (top + (bot - top) * sy);
      }
    }
    amp *= persistence;
  }
  // stretch between the 1st and 99th percentile
  const sorted = Float64Array.from(out).sort();
  const lo = sorted[Math.floor(0.01 * (sorted.length - 1))], hi = sorted[Math.ceil(0.99 * (sorted.length - 1))];
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, (out[i] - lo) / (hi - lo + 1e-9)));
  return out;
}

const droot = (n) => (n === 0 ? 0 : 1 + ((n - 1) % 9));
// the numogram syzygies: 0::9 cross, 1::8 ring, 2::7 square, 3::6 square with a dot, 4::5 four dots
const SYZYGY = ['cross', 'ring', 'square', 'sqdot', 'quad', 'quad', 'sqdot', 'square', 'ring', 'cross'];

/** Solid blocks where the field is dense, some notched into an L: the matches */
function blocksFor(f, rows, cols, rnd, count) {
  const out = [];
  const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  for (let tries = 0; out.length < count && tries < 400; tries++) {
    const w = int(3, 12), h = int(2, 7);
    if (cols - w <= 0 || rows - h <= 0) continue;
    const x = int(-Math.floor(w / 3), cols - w + Math.floor(w / 3)), y = int(-Math.floor(h / 3), rows - h + Math.floor(h / 3));
    let sum = 0, n = 0;
    for (let yy = Math.max(0, y); yy < Math.min(rows, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(cols, x + w); xx++) { sum += f[yy * cols + xx]; n++; }
    if (!n || sum / n < 0.5) continue;
    if (out.some(([bx, by, bw, bh]) => !(x + w + 1 < bx || bx + bw + 1 < x || y + h + 1 < by || by + bh + 1 < y))) continue;
    out.push([x, y, w, h]);
    if (rnd() < 0.35) {
      const nw = Math.max(1, Math.floor(w / 3)), nh = Math.max(1, Math.floor(h / 2));
      if (y + h + nh <= rows) out.push([x + w - nw, y + h, nw, nh]);
    }
  }
  return out;
}

/** What each cell of the glyph field holds: nothing, a small mark, or its number's syzygy glyph; and the blocks */
export function fieldMarks(seed, rows = SIZE / CELL, cols = SIZE / CELL) {
  const f = noise(rows, cols, seed, { base: 3 });
  const rnd = seeded(seed + 7);
  const marks = [];
  for (let i = 0; i < f.length; i++) {
    const v = f[i], n = Math.floor(v * 9973);
    if (v < 0.36) marks.push(null);
    else if (v < 0.45) marks.push(rnd() < 0.5 ? 'dot' : null);
    else if (v < 0.54) marks.push(['slash', 'plus', 'xs'][n % 3]);
    else marks.push(SYZYGY[droot(n)]);
  }
  return { marks, blocks: blocksFor(f, rows, cols, rnd, 4) };
}

/** Field numerals, 5 × 7 */
export const DIGITS = {
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
};

// ————— drawing —————
export function glyph(ctx, kind, x, y, c, lw) {
  const cx = x + c / 2, cy = y + c / 2;
  ctx.lineWidth = lw;
  const line = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
  const disc = (px, py, r) => { ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); };
  const box = (s) => ctx.strokeRect(cx - s + lw / 2, cy - s + lw / 2, 2 * s - lw, 2 * s - lw);
  switch (kind) {
    case 'dot': disc(cx, cy, c * 0.085); break;
    case 'slash': line(x + c * 0.28, y + c * 0.28, x + c * 0.72, y + c * 0.72); break;
    case 'plus': { const s = c * 0.2; line(cx - s, cy, cx + s, cy); line(cx, cy - s, cx, cy + s); break; }
    case 'xs': { const s = c * 0.15; line(cx - s, cy - s, cx + s, cy + s); line(cx - s, cy + s, cx + s, cy - s); break; }
    case 'cross': { const s = c * 0.3; ctx.lineWidth = lw * 1.7; line(cx - s, cy - s, cx + s, cy + s); line(cx - s, cy + s, cx + s, cy - s); break; }
    case 'ring': ctx.beginPath(); ctx.arc(cx, cy, c * 0.36 - lw / 2, 0, Math.PI * 2); ctx.stroke(); disc(cx, cy, c * 0.11); break;
    case 'square': box(c * 0.33); break;
    case 'sqdot': box(c * 0.33); disc(cx, cy, c * 0.1); break;
    case 'quad': { const o = c * 0.17, r = c * 0.1; for (const dx of [-o, o]) for (const dy of [-o, o]) disc(cx + dx, cy + dy, r); break; }
    case 'block': ctx.fillRect(x + c * 0.1, y + c * 0.1, c * 0.8, c * 0.8); break;
  }
}

function paintField(ctx, seed) {
  const n = SIZE / CELL;
  const { marks, blocks } = fieldMarks(seed, n, n);
  ctx.fillStyle = VOID; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = ctx.strokeStyle = SIGNAL;
  const lw = Math.max(1, CELL * 0.085);
  marks.forEach((k, i) => { if (k) glyph(ctx, k, (i % n) * CELL, Math.floor(i / n) * CELL, CELL, lw); });
  ctx.fillStyle = BLOCK;   // the match blocks, under the glyphs
  for (const [x, y, w, h] of blocks) ctx.fillRect(x * CELL, y * CELL, w * CELL, h * CELL);
}

function paintSonar(ctx, seed) {
  const cell = 12, n = SIZE / cell, gap = 1;
  const f = noise(n, n, seed, { base: 2, octaves: 5, persistence: 0.5 });
  const rnd = seeded(seed + 3);
  ctx.fillStyle = VOID; ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < f.length; i++) {
    const v = f[i], x = (i % n) * cell, y = Math.floor(i / n) * cell;
    if (v >= 0.7) { ctx.fillStyle = PHOSPHOR; ctx.fillRect(x, y, cell - gap, cell - gap); }
    else if (v >= 0.56) {
      const s = Math.max(1, Math.round((cell - gap) * (0.25 + (0.75 * (v - 0.56)) / 0.14))), o = (cell - gap - s) / 2;
      ctx.fillStyle = PHOSPHOR; ctx.fillRect(x + o, y + o, s, s);
    } else if (v >= 0.49 && rnd() < 0.4) { ctx.fillStyle = rnd() < 0.5 ? RETURN : DEEP; ctx.fillRect(x, y, cell - gap, cell - gap); }
  }
}

function paintSlice(ctx, seed) {
  const pad = 160, WW = SIZE + 2 * pad, rows = SIZE / 8, cols = WW / 8;
  const f = noise(rows, cols, seed, { base: 2, octaves: 3, persistence: 0.45 });
  const rnd = seeded(seed);
  const stops = SLICE.map(([at, hex]) => [at, rgb(hex)]);
  const at = (y, x) => {   // the small field, sampled at full size
    const fy = Math.min(rows - 1, Math.max(0, ((y + 0.5) / SIZE) * rows - 0.5)), fx = Math.min(cols - 1, Math.max(0, ((x + 0.5) / WW) * cols - 0.5));
    const y0 = Math.floor(fy), x0 = Math.floor(fx), y1 = Math.min(rows - 1, y0 + 1), x1 = Math.min(cols - 1, x0 + 1), sy = fy - y0, sx = fx - x0;
    const top = f[y0 * cols + x0] + (f[y0 * cols + x1] - f[y0 * cols + x0]) * sx;
    const bot = f[y1 * cols + x0] + (f[y1 * cols + x1] - f[y1 * cols + x0]) * sx;
    return top + (bot - top) * sy;
  };
  const tint = (t, ch) => {
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) { const [a, ca] = stops[i - 1], [b, cb] = stops[i]; return ca[ch] + ((cb[ch] - ca[ch]) * (t - a)) / (b - a); }
    }
    return stops[stops.length - 1][1][ch];
  };
  const img = ctx.createImageData(SIZE, SIZE);
  const band = new Float64Array(WW * 3), sm = new Float64Array(WW * 3), pre = new Float64Array(WW + 2 * 420 + 1);
  let y = 0;
  while (y < SIZE) {
    const bh = 1 + Math.floor(rnd() * 5), end = Math.min(SIZE, y + bh);
    band.fill(0);
    for (let yy = y; yy < end; yy++) for (let x = 0; x < WW; x++) {
      const t = Math.min(1, Math.max(0, (at(yy, x) - 0.18) / 0.82)) ** 1.6;
      for (let ch = 0; ch < 3; ch++) band[x * 3 + ch] += tint(t, ch) / (end - y);
    }
    // smear each band sideways: a moving average, edges held
    const L = 60 + Math.floor(rnd() * 360), lo = Math.floor(L / 2), hi = L - lo;
    for (let ch = 0; ch < 3; ch++) {
      pre[0] = 0;
      for (let p = 0; p < WW + 2 * L; p++) pre[p + 1] = pre[p] + band[Math.min(WW - 1, Math.max(0, p - L)) * 3 + ch];
      for (let x = 0; x < WW; x++) sm[x * 3 + ch] = (pre[x + hi + L] - pre[x - lo + L]) / L;
    }
    const shift = -pad + 10 + Math.floor(rnd() * (2 * pad - 20));
    const dark = rnd() < 0.4;
    for (let yy = y; yy < end; yy++) {
      const k = dark && yy === end - 1 ? 0.25 : 1;
      for (let x = 0; x < SIZE; x++) {
        const s = (((x + pad - shift) % WW) + WW) % WW, o = (yy * SIZE + x) * 4;
        img.data[o] = sm[s * 3] * k; img.data[o + 1] = sm[s * 3 + 1] * k; img.data[o + 2] = sm[s * 3 + 2] * k; img.data[o + 3] = 255;
      }
    }
    y = end;
  }
  ctx.putImageData(img, 0, 0);
}

// the phrase's own values, falling in columns: the same AQ value drops them in the same places
function paintRain(ctx, seed, digits) {
  const rnd = seeded(seed + 11);
  const step = 27, cols = Math.ceil(SIZE / step), rows = Math.ceil(SIZE / step);
  ctx.fillStyle = VOID; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.font = `600 21px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let k = 0;
  for (let c = 0; c < cols; c++) {
    // two or three drops a column, so the bands around the middle panel always have some
    const drops = Array.from({ length: rnd() < 0.5 ? 3 : 2 }, () => ({ head: Math.floor(rnd() * (rows + 8)) - 2, len: 4 + Math.floor(rnd() * 12) }));
    for (let r = 0; r < rows; r++) {
      let a = 0, d = -1;
      for (const drop of drops) {
        const dd = drop.head - r;
        if (dd >= 0 && dd < drop.len) { const aa = dd === 0 ? 1 : 0.9 * (1 - dd / drop.len); if (aa > a) { a = aa; d = dd; } }
      }
      const stray = rnd() < 0.06;
      if (a < 0.05) { if (!stray) continue; a = 0.14; d = -1; }
      ctx.globalAlpha = a;
      ctx.fillStyle = d === 0 ? BONE : a > 0.45 ? SIGNAL : DEEP;
      ctx.fillText(digits[k++ % digits.length], c * step + step / 2, r * step + step / 2);
    }
  }
  ctx.globalAlpha = 1;
}

// the field's coastlines: specks of Return and Deep where it crosses half, dim slopes and bright cores where it
// peaks
function paintCoast(ctx, seed) {
  const cell = 10, n = SIZE / cell, gap = 1;
  const f = noise(n, n, seed + 5, { base: 2, octaves: 5, persistence: 0.52 });
  const rnd = seeded(seed + 13);
  ctx.fillStyle = VOID; ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < f.length; i++) {
    const v = f[i], x = (i % n) * cell, y = Math.floor(i / n) * cell, edge = Math.abs(v - 0.5);
    if (v >= 0.8) {
      const s = Math.max(2, Math.round((cell - gap) * (0.35 + (0.65 * (v - 0.8)) / 0.2))), o = (cell - gap - s) / 2;
      ctx.fillStyle = PHOSPHOR; ctx.fillRect(x + o, y + o, s, s);
    } else if (v >= 0.62) {
      const s = Math.max(1, Math.round((cell - gap) * (0.15 + (0.5 * (v - 0.62)) / 0.18))), o = (cell - gap - s) / 2;
      ctx.globalAlpha = 0.5; ctx.fillStyle = DEEP; ctx.fillRect(x + o, y + o, s, s); ctx.globalAlpha = 1;
    }
    if (edge < 0.025 ? rnd() < 0.6 : edge < 0.05 ? rnd() < 0.16 : false) {
      const r = rnd();
      ctx.fillStyle = r < 0.45 ? RETURN : r < 0.8 ? DEEP : SIGNAL;
      ctx.fillRect(x, y, cell - gap, cell - gap);
    }
  }
}

// masses of cells with drips running down from them, in two tones, some cells hollow
function paintDrip(ctx, seed) {
  const cell = 12, n = SIZE / cell;
  const f = noise(n, n, seed + 17, { base: 3, octaves: 4, persistence: 0.5 });
  const tone = noise(n, n, seed + 29, { base: 2, octaves: 2, persistence: 0.5 });
  const rnd = seeded(seed + 19);
  ctx.fillStyle = VOID; ctx.fillRect(0, 0, SIZE, SIZE);
  const cellAt = (c, r, solid, light) => {
    const x = c * cell, y = r * cell, s = cell - 3;
    ctx.fillStyle = light ? SIGNAL : DEEP;
    ctx.fillRect(x + 1, y + 1, s, s);
    if (!solid) { ctx.fillStyle = VOID; ctx.fillRect(x + 3, y + 3, s - 4, s - 4); }
  };
  const run = new Int16Array(n);   // cells of drip still to fall in each column
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c, v = f[i];
    if (v > 0.68) {
      cellAt(c, r, v > 0.8 || rnd() < 0.45, tone[i] > 0.48);
      run[c] = 0;
      const below = r + 1 < n ? f[i + n] : 0;   // the mass ends here: some columns start to drip
      if (below <= 0.68 && rnd() < 0.5) run[c] = 2 + Math.floor(rnd() * rnd() * 22);
    } else if (run[c] > 0) {
      if (rnd() < 0.86) cellAt(c, r, rnd() < 0.3, tone[i] > 0.48);
      run[c]--;
    } else if (v > 0.58 && rnd() < 0.08) cellAt(c, r, false, tone[i] > 0.48);   // loose cells at the rim
  }
}

// a wireframe globe running off the square, data points as rings, arcs from one hub
function paintGlobe(ctx, seed) {
  const rnd = seeded(seed + 23), D = Math.PI / 180;
  ctx.fillStyle = VOID; ctx.fillRect(0, 0, SIZE, SIZE);
  const R = 560 + rnd() * 220, cx = 260 + rnd() * 560, cy = 300 + rnd() * 480;
  const tilt = (rnd() - 0.5) * 1.1, spin = rnd() * Math.PI * 2;
  const at = (lat, lon) => {   // seen from the front: where it lands, and whether it faces us
    const x = Math.cos(lat) * Math.sin(lon + spin), y0 = Math.sin(lat), z0 = Math.cos(lat) * Math.cos(lon + spin);
    return [cx + R * x, cy - R * (y0 * Math.cos(tilt) - z0 * Math.sin(tilt)), y0 * Math.sin(tilt) + z0 * Math.cos(tilt)];
  };
  const curve = (pts) => {
    ctx.beginPath();
    let pen = false;
    for (const [x, y, z] of pts) {
      if (z < 0) { pen = false; continue; }
      if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
    }
    ctx.stroke();
  };
  ctx.lineWidth = 2; ctx.strokeStyle = DEEP; ctx.globalAlpha = 0.95;
  for (let lat = -75; lat <= 75; lat += 15) curve(Array.from({ length: 181 }, (_, i) => at(lat * D, i * 2 * D)));
  for (let lon = 0; lon < 360; lon += 15) curve(Array.from({ length: 91 }, (_, i) => at((i * 2 - 90) * D, lon * D)));
  ctx.strokeStyle = SIGNAL; ctx.globalAlpha = 0.7; ctx.lineWidth = 2.5;
  curve(Array.from({ length: 181 }, (_, i) => at(0, i * 2 * D)));
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  const pts = [];
  for (let k = 0; k < 120 && pts.length < 48; k++) {
    const lat = Math.asin(rnd() * 2 - 1), lon = rnd() * Math.PI * 2, p = at(lat, lon);
    if (p[2] > 0.15) pts.push({ lat, lon, p });
  }
  if (!pts.length) { ctx.globalAlpha = 1; return; }
  const hub = pts[0];
  ctx.strokeStyle = RETURN; ctx.lineWidth = 2; ctx.globalAlpha = 0.85;
  for (const t of pts.slice(1, 13)) curve(Array.from({ length: 41 }, (_, i) => at(hub.lat + ((t.lat - hub.lat) * i) / 40, hub.lon + ((t.lon - hub.lon) * i) / 40)));
  ctx.globalAlpha = 1; ctx.lineWidth = 2.5;
  pts.forEach((t, k) => {
    const [x, y] = t.p, r = k === 0 ? 16 : 6 + rnd() * 10;
    ctx.strokeStyle = ctx.fillStyle = k === 0 ? RETURN : SIGNAL;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, Math.max(2, r * 0.3), 0, Math.PI * 2); ctx.fill();
  });
}

// the small field, read at any point of the square (bilinear)
export const sampler = (f, g) => (x, y) => {
  const fx = Math.min(g - 1.001, Math.max(0, (x / SIZE) * (g - 1))), fy = Math.min(g - 1.001, Math.max(0, (y / SIZE) * (g - 1)));
  const x0 = Math.floor(fx), y0 = Math.floor(fy), sx = fx - x0, sy = fy - y0, i = y0 * g + x0;
  const top = f[i] + (f[i + 1] - f[i]) * sx, bot = f[i + g] + (f[i + g + 1] - f[i + g]) * sx;
  return top + (bot - top) * sy;
};

// stripes winding into a swirl, warped by the field: where it centers (always in the border, so the core shows), how
// many arms, which way it turns and how the stripes bend come from the AQ value.
// The stripes glow at the core and sink into the colorway's dark at the rim.
function paintWhorl(ctx, seed) {
  const rnd = seeded(seed + 31);
  const side = Math.floor(rnd() * 4), along = 0.1 + rnd() * 0.8, inset = 0.03 + rnd() * 0.07;
  const [cx, cy] = [[along, inset], [1 - inset, along], [along, 1 - inset], [inset, along]][side].map((v) => v * SIZE);
  const arms = 1 + Math.floor(rnd() * 2), dir = rnd() < 0.5 ? -1 : 1, period = 38 + rnd() * 22, warp = 0.3 + rnd() * 0.5;
  const g = 24, at = sampler(noise(g, g, seed + 37, { base: 2, octaves: 3, persistence: 0.5 }), g);
  const off = rgb(VOID), haze = rgb(DARK), dim = rgb(DARK), mid = rgb(DEEP), hot = rgb(SIGNAL);
  const img = ctx.createImageData(SIZE, SIZE), d = img.data, soft = period / (2 * Math.PI * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
    const ph = (dir * arms * Math.atan2(dy, dx)) / (2 * Math.PI) + (r + (at(x, y) - 0.5) * warp * period * 2.2) / period;
    const on = Math.min(1, Math.max(0, 0.5 + (Math.sin(2 * Math.PI * ph) - 0.25) * soft));
    const glow = Math.exp(-r / (SIZE * 0.55));
    const o = (y * SIZE + x) * 4;
    for (let ch = 0; ch < 3; ch++) {
      const lit = glow > 0.5 ? mid[ch] + (hot[ch] - mid[ch]) * (glow - 0.5) * 2 : dim[ch] + (mid[ch] - dim[ch]) * glow * 2;
      const dark = off[ch] + (haze[ch] - off[ch]) * glow * 0.45;
      d[o + ch] = dark + (lit - dark) * on;
    }
    d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

// the field's levels as bands of color, each screened with dots in the next color up, and the band edges traced in
// the accent
function paintBenday(ctx, seed) {
  const g = 30, at = sampler(noise(g, g, seed + 41, { base: 2, octaves: 3, persistence: 0.5 }), g);
  const cuts = [0.3, 0.48, 0.64, 0.8], band = (v) => cuts.filter((c) => v >= c).length;
  const fills = [VOID, DARK, MID, PHOSPHOR, DEEP], dots = [DARK, DEEP, PHOSPHOR, SIGNAL, SIGNAL];
  const step = 6;   // the bands, in small blocks
  for (let y = 0; y < SIZE; y += step) for (let x = 0; x < SIZE; x += step) {
    ctx.fillStyle = fills[band(at(x + step / 2, y + step / 2))]; ctx.fillRect(x, y, step, step);
  }
  const pitch = 18;
  for (let y = pitch / 2; y < SIZE; y += pitch) for (let x = pitch / 2; x < SIZE; x += pitch) {
    const v = at(x, y), b = band(v), edge = Math.min(...cuts.map((c) => Math.abs(v - c)));
    const lo = b ? cuts[b - 1] : 0, hi = b < cuts.length ? cuts[b] : 1, k = (v - lo) / (hi - lo);
    ctx.fillStyle = edge < 0.018 ? RETURN : dots[b];
    ctx.beginPath(); ctx.arc(x, y, edge < 0.018 ? 5 : 2.2 + 4.2 * k, 0, Math.PI * 2); ctx.fill();
  }
}

// a text-mode map written in the phrase's own digits: the field's levels as regions,
// every cell a digit in its region's ink
function paintAtlas(ctx, seed, digits) {
  const cell = 20, n = SIZE / cell;
  const f = noise(n, n, seed + 43, { base: 2, octaves: 4, persistence: 0.5 });
  const cuts = [0.34, 0.55, 0.72, 0.86];
  const fills = [VOID, DARK, MID, DEEP, SIGNAL], inks = [DEEP, SIGNAL, PHOSPHOR, BONE, VOID];
  ctx.font = `600 15px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let k = 0;
  for (let i = 0; i < f.length; i++) {
    const b = cuts.filter((c) => f[i] >= c).length, x = (i % n) * cell, y = Math.floor(i / n) * cell;
    ctx.globalAlpha = 1; ctx.fillStyle = fills[b]; ctx.fillRect(x, y, cell, cell);
    ctx.globalAlpha = b === 0 ? 0.45 : 0.9; ctx.fillStyle = inks[b];
    ctx.fillText(digits[k++ % digits.length], x + cell / 2, y + cell / 2 + 1);
  }
  ctx.globalAlpha = 1;
}

function paintPlain(ctx) {
  ctx.fillStyle = VOID; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = LINE;
  for (let y = CELL / 2; y < SIZE; y += CELL) for (let x = CELL / 2; x < SIZE; x += CELL) { ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill(); }
}
const PAINT = { field: paintField, sonar: paintSonar, coast: paintCoast, benday: paintBenday, drip: paintDrip, whorl: paintWhorl, slice: paintSlice, atlas: paintAtlas,
  rain: paintRain, globe: paintGlobe, plain: paintPlain };

// ————— the middle: phrase, values, note —————
function wrap(ctx, text, max) {
  const lines = [];
  let cur = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    let w = word;
    while (ctx.measureText(w).width > max) {   // one word wider than the line: break it
      let i = w.length - 1;
      while (i > 1 && ctx.measureText(w.slice(0, i)).width > max) i--;
      if (cur) { lines.push(cur); cur = ''; }
      lines.push(w.slice(0, i)); w = w.slice(i);
    }
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= max) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}
// as few lines as the width allows, then as even as they go: a note shouldn't end on a stray word or two.
// One with more than `most` lines will be cut, so its lines stay full
const even = (ctx, text, max, most) => {
  const full = wrap(ctx, text, max), n = full.length;
  if (n > most) return full;
  let lo = max / 2, hi = max;
  for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (wrap(ctx, text, mid).length > n) lo = mid; else hi = mid; }
  return wrap(ctx, text, hi);
};
const clamp = (ctx, lines, n, max) => {
  if (lines.length <= n) return lines;
  const kept = lines.slice(0, n);
  let last = kept[n - 1];
  while (last && ctx.measureText(`${last}…`).width > max) last = last.slice(0, -1);
  kept[n - 1] = `${last.trimEnd()}…`;
  return kept;
};
const spaced = (ctx, px) => { if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`; };

// ————— relief —————
// The light comes from above. A panel starts pale at the top and ends in the colorway's own low tone, its edge
// catches the light, and it throws a shadow on what is behind it. What is lit does the same in the signal color.
/** Two colors mixed: 0 is the first, 1 the second */
const mix = (a, b, t) => { const [p, q] = [rgb(a), rgb(b)]; return `#${p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
/** A gradient from the top of something h tall to its foot */
const down = (ctx, y, h, ...stops) => { const g = ctx.createLinearGradient(0, y, 0, y + h); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); return g; };
/** The signal color as light falls on it, over something h tall */
const glow = (ctx, y, h) => down(ctx, y, h, mix(SIGNAL, '#ffffff', 0.2), SIGNAL, mix(SIGNAL, VOID, 0.16));
/** Something that stands up from the card. deep: how far, in px. on: what stands on the window is a tone paler than the window. lit: in the signal color */
function raise(ctx, x, y, w, h, { deep = 8, on = true, lit = false } = {}) {
  const pale = mix(MID, BONE, 0.5), tint = mix(VOID, DARK, 0.8);
  const [fill, edge, rim, shine] = lit
    ? [glow(ctx, y, h), mix(SIGNAL, '#ffffff', 0.5), mix(SIGNAL, VOID, 0.42), 0.34]
    : [down(ctx, y, h, mix(VOID, pale, on ? 0.2 : 0.1), mix(tint, MID, on ? 0.34 : 0.12)), mix(VOID, pale, on ? 0.54 : 0.46), mix(tint, pale, on ? 0.36 : 0.26), on ? 0.09 : 0.06];
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.66)'; ctx.shadowBlur = deep * 2; ctx.shadowOffsetY = deep * 0.75;
  ctx.fillStyle = VOID; ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = down(ctx, y, h, edge, rim); ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = `rgba(255,255,255,${shine})`; ctx.fillRect(x + 2, y + 2, w - 4, 1.5);
}
/** A line pressed into a panel: dark, with the light on its far side */
function groove(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.07)'; if (w > h) ctx.fillRect(x, y + h, w, 1.5); else ctx.fillRect(x + w, y, 1.5, h);
}

/** The end of a raised box, where its number sits: a tone deeper and cut off by a groove, or lit */
function tail(ctx, x, y, w, h, lit) {
  if (lit) { raise(ctx, x, y, w, h, { deep: 3, lit: true }); return; }
  ctx.fillStyle = MID; ctx.globalAlpha = 0.4; ctx.fillRect(x, y + 2, w - 2, h - 4); ctx.globalAlpha = 1;
  groove(ctx, x - 1, y + 2, 2, h - 4);
}

/** The window, cut out of the field on the grid so its edges stay calm. Returns where something h tall starts in it */
function cutWindow(ctx, h) {
  const winH = Math.min(SIZE - 2 * CELL, Math.ceil((h + 120) / CELL) * CELL), winW = 24 * CELL;
  const wx = (SIZE - winW) / 2, wy = Math.round((SIZE - winH) / 2 / CELL) * CELL;
  // the drop shadow, wide to tight: the field goes dark around the window, most of all under it, and the window stands in front
  ctx.save(); ctx.fillStyle = VOID;
  for (const [blur, drop, a] of [[130, 54, 1], [60, 26, 0.9], [18, 8, 0.8]]) { ctx.shadowColor = `rgba(0,0,0,${a})`; ctx.shadowBlur = blur; ctx.shadowOffsetY = drop; ctx.fillRect(wx, wy, winW, winH); }
  ctx.restore();
  raise(ctx, wx, wy, winW, winH, { deep: 0, on: false });
  return wy + (winH - h) / 2;
}
/** A number in field numerals, p to a dot. Rings heavier than the field's, so it still reads at the size X shows it; gold values are solid blocks */
function numerals(ctx, str, nx, y, p, gold) {
  const lw = Math.max(1.5, p * 0.2);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = p * 0.25; ctx.shadowOffsetY = p * 0.2;
  const ring = (x, y) => {
    ctx.lineWidth = lw;
    ctx.beginPath(); ctx.arc(x + p / 2, y + p / 2, p * 0.44 - lw / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + p / 2, y + p / 2, p * 0.13, 0, Math.PI * 2); ctx.fill();
  };
  ctx.fillStyle = ctx.strokeStyle = glow(ctx, y, 7 * p);
  for (const ch of str) {
    const rows = DIGITS[ch] ?? DIGITS['-'];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) {
      if (rows[r][c] !== '1') { ctx.globalAlpha = 0.2; glyph(ctx, 'dot', nx + c * p, y + r * p, p, lw); ctx.globalAlpha = 1; }
      else if (gold) glyph(ctx, 'block', nx + c * p, y + r * p, p, lw);
      else ring(nx + c * p, y + r * p);
    }
    nx += 6 * p;
  }
  ctx.restore();
}

function compose(ctx, bg, d) {
  const TEXT = 760, keys = d.keys.length ? d.keys : ['aq'];
  if (bg) ctx.drawImage(bg, 0, 0);   // without one, only the window: it lies over a moving background
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const hero = keys[0], heroStr = String(d.values[hero]), heroLit = d.lit(d.values[hero]);
  const p = Math.max(6, Math.min(20, Math.floor((TEXT - 88) / (6 * heroStr.length - 1))));
  const others = keys.slice(1), PLATE = 66 + 7 * p + 36, BOX = 58, GAP = 14;
  // fit: shrink the phrase, then shorten the note, until the window fits inside the square
  let size = 76, noteMax = 5, L;
  for (;;) {
    ctx.font = `600 ${size}px ${SANS}`;
    const all = wrap(ctx, d.text, TEXT), most = size > 48 ? 3 : 4;
    if (all.length > most && size > 40) { size -= 4; continue; }   // a smaller size before the phrase is ever cut
    const phrase = clamp(ctx, all, most, TEXT);
    ctx.font = `400 27px ${SANS}`;
    const note = d.note ? clamp(ctx, even(ctx, d.note, TEXT, noteMax), noteMax, TEXT) : [];
    const lh = Math.round(size * 1.2);
    const h = phrase.length * lh + 36 + PLATE + (others.length ? GAP + BOX : 0) + (note.length ? 36 + 28 + note.length * 38 : 0) + 36 + 24;
    L = { phrase, note, lh, h };
    if (h + 120 <= SIZE - 4 * CELL || (size <= 40 && noteMax <= 1)) break;
    if (size > 40) size -= 4; else noteMax -= 1;
  }
  const cx = SIZE / 2;
  let y = cutWindow(ctx, L.h);
  // the phrase
  ctx.fillStyle = BONE; ctx.font = `600 ${L.lh / 1.2}px ${SANS}`;
  L.phrase.forEach((ln, i) => ctx.fillText(ln, cx, y + L.lh * (i + 0.5)));
  y += L.phrase.length * L.lh + 36;
  // the values: the first in field numerals on a plate, the others in boxes under it, and all of it one block
  const wide = (weight, px, gap, t) => { ctx.font = `${weight} ${px}px ${SANS}`; spaced(ctx, gap); const w = ctx.measureText(t).width; spaced(ctx, 0); return w; };
  const items = others.map((k) => {
    const lab = d.label[k].toUpperCase(), val = d.fmt(d.values[k]);
    return { lab, val, a: wide(600, 18, 2.5, lab) + 40, b: wide(650, 34, 0, val) + 40, lit: d.lit(d.values[k]) };
  });
  const heroLab = d.label[hero].toUpperCase(), numW = (6 * heroStr.length - 1) * p, need = items.reduce((n, it) => n + it.a + it.b, GAP * (items.length - 1));
  const block = Math.min(TEXT, Math.max(numW + 88, wide(600, 19, 3, heroLab) + 72, need)), left = cx - block / 2;
  raise(ctx, left, y, block, PLATE);
  ctx.font = `600 19px ${SANS}`; spaced(ctx, 3);
  ctx.fillStyle = heroLit ? RETURN : BONE; ctx.globalAlpha = heroLit ? 1 : 0.6;
  ctx.fillText(heroLab, cx + 1.5, y + 38);
  ctx.globalAlpha = 1; spaced(ctx, 0);
  numerals(ctx, heroStr, cx - numW / 2, y + 66, p, heroLit);
  y += PLATE;
  if (items.length) {
    y += GAP;
    const z = Math.min(1, block / need), more = (block - need * z) / items.length;   // two long names are set smaller, short ones get the room that is left
    let x = left;
    for (const it of items) {
      const a = it.a * z + more, b = it.b * z;
      raise(ctx, x, y, a + b, BOX);
      tail(ctx, x + a, y, b, BOX, it.lit);
      ctx.font = `600 ${18 * z}px ${SANS}`; spaced(ctx, 2.5 * z); ctx.fillStyle = BONE; ctx.globalAlpha = 0.6; ctx.fillText(it.lab, x + a / 2 + 1, y + BOX / 2 + 1);
      ctx.globalAlpha = 1; spaced(ctx, 0);
      ctx.font = `650 ${34 * z}px ${SANS}`; ctx.fillStyle = it.lit ? VOID : SIGNAL; ctx.fillText(it.val, x + a + b / 2, y + BOX / 2 + 1);
      x += a + b + GAP * z;
    }
    y += BOX;
  }
  // the note
  if (L.note.length) {
    y += 36;
    ctx.fillStyle = SIGNAL; ctx.globalAlpha = 0.35; ctx.fillRect(cx - 36, y, 72, 2); ctx.globalAlpha = 1;
    y += 28;
    ctx.font = `400 27px ${SANS}`; ctx.fillStyle = BONE; ctx.globalAlpha = 0.86;
    L.note.forEach((ln, i) => ctx.fillText(ln, cx, y + 38 * (i + 0.5)));
    ctx.globalAlpha = 1;
    y += L.note.length * 38;
  }
  // what drew it
  y += 36;
  ctx.font = `500 17px ${SANS}`; ctx.fillStyle = BONE; ctx.globalAlpha = 0.55;
  ctx.fillText([d.date, d.foot].filter(Boolean).join(' · '), cx, y + 12);
  ctx.globalAlpha = 1;
}

const FOOT = { field: (aq) => `field drawn from AQ ${aq}`, sonar: (aq) => `sonar drawn from AQ ${aq}`, coast: (aq) => `coast drawn from AQ ${aq}`, benday: (aq) => `benday drawn from AQ ${aq}`,
  drip: (aq) => `drip drawn from AQ ${aq}`, whorl: (aq) => `whorl drawn from AQ ${aq}`, slice: (aq) => `slice drawn from AQ ${aq}`, atlas: (aq) => `its own values, mapped from AQ ${aq}`,
  rain: () => 'its own values, falling', globe: (aq) => `globe drawn from AQ ${aq}`, plain: () => '',
  dial: () => 'its own values, going around', flip: () => 'its letters, turning into numbers' };
const footOf = (kind, aq) => (FOOT[kind] ?? ((n) => `${kind} drawn from AQ ${n}`))(aq);
const slug = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'phrase';

/** What a card of these values starts from: its seed and digits, today, and the background and colors used last */
function startOf(values, store) {
  const now = new Date();
  const last = (key, list) => (list.some(([k]) => k === store.get(key, '')) ? store.get(key, '') : list[0][0]);
  return {
    seed: Math.abs(values.aq ?? 0),
    digits: Object.values(values).map((v) => String(Math.abs(v))).join('') || '0',
    date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    bg: last('cd-calc-card-bg', BACKGROUNDS), pal: last('cd-calc-card-colors', PALETTES),
  };
}

/** For Draw (calc-draw.js): the same still picture on a canvas of its own, as the dialog would open it */
export function paintFace(canvas, { store, ...d }) {
  const { seed, digits, date, bg, pal } = startOf(d.values, store), ctx = canvas.getContext('2d');
  usePalette(pal);
  PAINT[bg](ctx, seed, digits);
  compose(ctx, null, { ...d, date, foot: footOf(bg, seed) });
}
/** And the back every drawn card shares: the numogram's five pairs, 0::9 to 4::5, ring by ring out of a solid heart, twice */
export function paintBack(canvas, store) {
  const ctx = canvas.getContext('2d'), n = SIZE / CELL, mid = (n - 1) / 2;
  usePalette(startOf({}, store).pal);
  ctx.fillStyle = VOID; ctx.fillRect(0, 0, SIZE, SIZE);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const ring = Math.abs(x - mid) + Math.abs(y - mid) - 1, pair = (ring - 2) % 6;   // a diamond: 0 in the middle, 14 where it meets the edges
    ctx.globalAlpha = ring > 14 ? 0.55 : 1;
    if (ring < 2 || ring === 14) { ctx.fillStyle = BLOCK; ctx.fillRect(x * CELL, y * CELL, CELL, CELL); continue; }
    if (ring < 14 && pair === 5) continue;
    ctx.fillStyle = ctx.strokeStyle = SIGNAL;
    glyph(ctx, ring > 14 ? 'dot' : SYZYGY[pair], x * CELL, y * CELL, CELL, CELL * 0.085);
  }
  ctx.globalAlpha = 1;
}

const PASTE = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '') ? '⌘V' : 'Ctrl+V';

/** The values on a card light up together: one gold number among them is enough for all */
export const lightsOf = (values, picks, lit) => {
  const on = picks.some((k) => lit(values[k])) ? picks.map((k) => values[k]) : [];
  return (v) => lit(v) || on.includes(v);
};

/** The dialog: the picture, a note, ten colorways, eleven still backgrounds or sixteen moving ones, and Save / Copy / Post on X. from: where a phrase out of someone's own notes comes from, as in “your notes in My Vault” */
export function openPhraseCard({ h, toast, store, text, values, keys, lit, label, fmt, from = '', note = '' }) {
  const root = document.querySelector('#modal-root');
  if (root.querySelector('.calc-pc')) return;
  const { seed, digits, date, ...last } = startOf(values, store);
  let { bg, pal } = last;
  const cache = new Map();
  const backdrop = (kind) => {
    const key = `${pal}:${kind}`;
    if (!cache.has(key)) {
      const c = document.createElement('canvas');
      c.width = c.height = SIZE;
      usePalette(pal);
      PAINT[kind](c.getContext('2d'), seed, digits);
      cache.set(key, c);
    }
    return cache.get(key);
  };
  // an iPhone caps how much drawing a page may hold: one colorway's backgrounds at a time, and none once it's closed
  const forget = () => { for (const c of cache.values()) c.width = c.height = 0; cache.clear(); };
  const canvas = h('canvas', { width: String(SIZE), height: String(SIZE), class: 'calc-pc-canvas', role: 'img', 'aria-label': `Phrase card: ${text}` });
  const ctx = canvas.getContext('2d');
  const noteIn = h('textarea', { rows: '3', maxlength: '400', placeholder: 'An observation, shown under the values' }, note);
  // the picture as a file, made again after each change, so a share can go out inside the tap
  const filename = `phrase-card-${slug(text)}.png`;
  let file = null, pending = 0;
  let picks = keys.slice(0, 3);   // for this picture only: the saved phrase keeps its own
  const words = (kind) => ({ text, values, keys: picks, lit: lightsOf(values, picks, lit), label, fmt, note: noteIn.value.trim(), date, foot: footOf(kind, seed) });
  const draw = () => {
    made = {};
    if (making) making.stop = true;   // whatever changed, a video of the card as it was is no use
    if (mode === 'moving') { drawMoving(); return; }
    const back = backdrop(bg);
    usePalette(pal);
    compose(ctx, back, words(bg));
    file = null;
    const mine = ++pending;
    canvas.toBlob((b) => { if (mine === pending && b) file = new File([b], filename, { type: 'image/png' }); }, 'image/png');
  };
  const pngNow = () => file ?? new Promise((res) => canvas.toBlob((b) => res(b && new File([b], filename, { type: 'image/png' })), 'image/png'));
  // a phone whose browser can hand a picture to its share sheet
  const canShareFiles = () => { try { return !!navigator.canShare?.({ files: [new File([new Uint8Array(8)], 'card.png', { type: 'image/png' })] }); } catch { return false; } };
  const phone = matchMedia('(pointer: coarse)').matches && canShareFiles();
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const notReady = () => toast('One moment: the picture is still being made');
  const sheetFailed = (e) => { if (e?.name !== 'AbortError') toast(`The share sheet didn’t open: ${e?.message ?? e}`); };
  // the values on the card, as bubbles (as in the save dialog), three at most; the first is drawn big
  const chips = h('div', { class: 'calc-cardchips' });
  const setPicks = (next) => {
    picks = next; drawChips(); delete movers.dial; draw();   // Dial's rings say the card's values
    const d = modal.firstElementChild;   // a redrawn bubble takes the focus with it: give it back, so Escape still closes
    if (!d.contains(document.activeElement)) d.focus({ preventScroll: true });
  };
  function drawChips() {
    const full = picks.length >= 3, on = lightsOf(values, picks, lit);
    const add = h('select', { class: 'calc-coll calc-cardchip-add', 'aria-label': 'Add a value to the card', title: full ? 'Take one off to swap it' : 'Add a value to the card', disabled: full ? '' : null },
      h('option', { value: '' }, full ? 'Three at most' : '+ Add a cipher'),
      Object.keys(values).filter((k) => !picks.includes(k)).map((k) => h('option', { value: k }, `${label[k]} ${fmt(values[k])}${lit(values[k]) ? ' · gold' : ''}`)));
    add.addEventListener('change', () => { if (add.value) setPicks([...picks, add.value]); });
    chips.replaceChildren(...picks.map((k, i) => h('span', { class: 'calc-cardchip' + (on(values[k]) ? ' lit' : '') + (i ? '' : ' big'), 'data-c': k },
      i ? h('button', { type: 'button', class: 'calc-cardchip-up', title: `Draw ${label[k]} big`, onclick: () => setPicks([k, ...picks.filter((x) => x !== k)]) }, label[k])
        : h('span', { class: 'k' }, label[k]),
      h('b', {}, fmt(values[k])),
      picks.length > 1 ? h('button', { type: 'button', class: 'calc-cardchip-x', title: `Take ${label[k]} off the card`, 'aria-label': `Take ${label[k]} off the card`, onclick: () => setPicks(picks.filter((x) => x !== k)) }, '×') : null)), add);
  }
  drawChips();
  let queued = false;
  noteIn.addEventListener('input', () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } });

  // ————— Moving —————
  let mode = 'still', move = store.get('cd-calc-card-move', 'mosaic');
  let M = null, V = null, G = null;   // calc-motion.js, calc-video.js and calc-gif.js, once Moving is opened
  const blank = () => { const c = document.createElement('canvas'); c.width = c.height = SIZE; return c.getContext('2d'); };
  const front = blank(), spare = blank(), movers = {};
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, running = false, shown = 0, since = 0, over = null;
  let made = {}, making = null;   // the video and the GIF of the card as it looks now, and the one being made
  const paintMove = (c, k, t) => {
    movers[k] ??= M.makeMove(k, { seed, digits, nums: picks.map((x) => Math.abs(values[x])), text });
    c.save(); movers[k](c, t, PALETTES.find(([x]) => x === pal)[2]); c.restore();
  };
  const moveSwatch = (k) => moveGrid.querySelector(`[data-move="${k}"]`);
  const stamp = (k, from) => moveSwatch(k).firstElementChild.getContext('2d').drawImage(from, 0, SIZE / 2, SIZE / 2, SIZE / 2, 0, 0, 160, 160);   // a corner, close up: whole, the tiles and digits blur
  const frameAt = (t) => { paintMove(ctx, move, t); stamp(move, canvas); ctx.drawImage(front.canvas, 0, 0); };   // the chosen swatch moves along
  const frameTo = (c, t) => { paintMove(c, move, t); c.drawImage(front.canvas, 0, 0); };   // the same frame, for the video
  function drawMoving() {
    front.clearRect(0, 0, SIZE, SIZE);
    usePalette(pal);
    compose(front, null, words(move));
    frameAt(shown / M.FRAMES);
    syncMoving();
    run();
  }
  function run() {
    if (running || !playing) return;
    running = true;
    since = performance.now() - (shown / M.FPS) * 1000;
    const tick = (now) => {
      if (!modal.isConnected || mode !== 'moving' || !playing) { running = false; return; }
      const f = Math.max(0, Math.floor(((now - since) / 1000) * M.FPS)) % M.FRAMES;
      if (f !== shown) {
        shown = f; frameAt(f / M.FRAMES);
        if (over && over !== move) { paintMove(spare, over, f / M.FRAMES); stamp(over, spare.canvas); }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  const moveGrid = h('div', { class: 'calc-pc-bgs', hidden: '' });
  const playBtn = h('button', { type: 'button', class: 'calc-pc-play', hidden: '', onclick: () => { playing = !playing; syncMoving(); run(); } });
  function pickMove(k) {
    move = k; store.set('cd-calc-card-move', k);
    for (const s of moveGrid.children) { const on = s.dataset.move === k; s.classList.toggle('on', on); s.setAttribute('aria-pressed', String(on)); }
    draw();
  }
  async function setMode(k) {
    if (k === 'moving' && !M) {
      try { [M, V, G] = await Promise.all([import('./calc-motion.js'), import('./calc-video.js'), import('./calc-gif.js')]); } catch (e) { toast(`The moving cards could not load: ${e.message}`); return; }
      if (!modal.isConnected) return;
      if (!M.MOVES.some(([x]) => x === move)) move = M.MOVES[0][0];
      moveGrid.append(...M.MOVES.map(([x, name]) => h('button', { type: 'button', class: 'calc-pc-bg' + (x === move ? ' on' : ''), 'aria-pressed': String(x === move), 'data-move': x, onclick: () => pickMove(x),
        onpointerenter: () => { over = x; }, onpointerleave: () => { over = null; }, onfocus: () => { over = x; }, onblur: () => { over = null; } }, h('canvas', { width: '160', height: '160' }), h('span', {}, name))));
    }
    mode = k; store.set('cd-calc-card-mode', k);
    for (const b of tabs.children) { const on = b.dataset.mode === k; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    for (const [el, of] of [[stillGrid, 'still'], [stillActs, 'still'], [stillHint, 'still'], [moveGrid, 'moving'], [moveActs, 'moving'], [moveHint, 'moving'], [playBtn, 'moving']]) el.hidden = of !== k;
    size.textContent = k === 'moving' ? `1080 × 1080 MP4 or ${G.SIDE} × ${G.SIDE} GIF · ${M.SECONDS}-second loop, no sound` : '1080 × 1080 PNG';
    callout.hidden = true;
    draw(); drawThumbs();
  }
  const tabs = h('div', { class: 'seg calc-pc-mode' }, [['still', 'Still'], ['moving', 'Moving']].map(([k, name]) =>
    h('button', { type: 'button', class: k === mode ? 'on' : '', 'aria-pressed': String(k === mode), 'data-mode': k, onclick: () => { if (k !== mode) setMode(k); } }, name)));

  const swatches = BACKGROUNDS.map(([k, name]) => {
    const thumb = h('canvas', { width: '120', height: '120' });
    const b = h('button', { type: 'button', class: 'calc-pc-bg' + (k === bg ? ' on' : ''), 'aria-pressed': String(k === bg), 'data-bg': k, onclick: () => pick(k) }, thumb, h('span', {}, name));
    b.thumb = thumb;
    return b;
  });
  function pick(k) {
    bg = k; store.set('cd-calc-card-bg', k);
    for (const s of swatches) { const on = s.dataset.bg === k; s.classList.toggle('on', on); s.setAttribute('aria-pressed', String(on)); }
    draw();
  }
  // the colorways, as small chips: four of each one's colors and its name; the stones have a tab of their own
  const colorChips = PALETTES.map(([k, name, c, set = 'Neon']) => h('button', {
    type: 'button', class: 'calc-pc-col' + (k === pal ? ' on' : ''), 'aria-pressed': String(k === pal), 'data-col': k, 'data-set': set, onclick: () => pickColors(k),
  }, h('span', { class: 'calc-pc-dots', 'aria-hidden': 'true' }, [c.bg, c.signal, c.fill, c.accent].map((x) => h('i', { style: `background:${x}` }))), name));
  function pickColors(k) {
    pal = k; store.set('cd-calc-card-colors', k);
    forget();
    for (const s of colorChips) { const on = s.dataset.col === k; s.classList.toggle('on', on); s.setAttribute('aria-pressed', String(on)); }
    draw();
    drawThumbs();
  }

  const cols = h('div', { class: 'calc-pc-cols' });
  const setTabs = h('div', { class: 'seg calc-pc-sets' }, ['Neon', 'Stones'].map((s) => h('button', { type: 'button', 'data-set': s, onclick: () => showSet(s) }, s)));
  function showSet(s) {
    for (const b of setTabs.children) { const on = b.dataset.set === s; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    cols.replaceChildren(...colorChips.filter((c) => c.dataset.set === s));
  }
  showSet(colorChips.find((c) => c.dataset.col === pal).dataset.set);

  const postText = () => {
    const vals = picks.map((k) => `${label[k]} ${fmt(values[k])}`).join(' · ');
    const note = noteIn.value.trim();
    const t = `“${text}” = ${vals}${note ? `\n\n${note}` : ''}`;
    return t.length > 280 ? `${t.slice(0, 279)}…` : t;
  };
  const saveName = phone ? 'Save image' : 'Save PNG';
  const copy = (then = null) => {
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      toast(`Copying a picture doesn’t work in this window: use ${saveName}, then attach it.`);
      return false;
    }
    navigator.clipboard.write([new ClipboardItem({ 'image/png': pngNow() })])
      .then(() => (then ? then() : toast('Picture copied')))
      .catch(() => toast(`The picture could not be copied: use ${saveName}, then attach it.`));
    return true;
  };
  // Share to X (phone): the picture and the text to the share sheet, in the tap; the text is copied too
  const shareAll = () => {
    if (!file) { notReady(); return; }
    const t = postText();
    navigator.share({ files: [file], text: t }).then(() => toast('Shared'), sheetFailed);
    navigator.clipboard?.writeText(t).catch(() => {});
  };
  const download = async () => {
    if (phone && apple) {   // iPhone: the share sheet's Save Image puts it in Photos
      if (!file) { notReady(); return; }
      navigator.share({ files: [file] }).catch(sheetFailed);
      return;
    }
    const b = await pngNow();
    const a = h('a', { href: URL.createObjectURL(b), download: filename });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  // Post on X (computer): copy the picture, open X's draft with the text, and say how to paste it
  const callout = h('div', { class: 'calc-pc-callout', hidden: '' });
  const say = (strong, rest) => { callout.hidden = false; callout.replaceChildren(h('strong', {}, strong), h('span', {}, rest)); callout.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  const post = () => {
    const copying = copy(() => say(`Picture copied. In the X tab, click into the post and press ${PASTE}.`, ' The text is already there. Nothing is posted until you post it.'));
    // opens a browser tab (the Mac app hands new windows to the default browser); nothing is posted from here
    h('a', { href: `https://x.com/intent/post?text=${encodeURIComponent(postText())}`, target: '_blank', rel: 'noopener noreferrer' }).click();
    if (!copying) say('X opened with the text.', ` This window can’t copy a picture: use ${saveName}, then attach it in X.`);
  };
  const copyTextBtn = () => h('button', { type: 'button', class: 'btn', title: 'The phrase, its values and your note, as text', onclick: () => (navigator.clipboard ? navigator.clipboard.writeText(postText()) : Promise.reject()).then(() => toast('Text copied'), () => toast('The text could not be copied')) }, 'Copy text');

  // the moving card's own buttons. A computer makes the file and saves or posts it in one go; a phone makes it first,
  // because the share sheet only opens inside a tap
  const FILES = {
    video: ['mp4', 'video/mp4', (o) => V.makeVideo({ ...o, size: SIZE, frames: M.FRAMES, fps: M.FPS })],
    GIF: ['gif', 'image/gif', (o) => G.makeGif({ ...o, from: SIZE, seconds: M.SECONDS })],
  };
  const makeNow = async (kind, btn) => {
    if (making) return null;
    if (made[kind]) return made[kind];
    if (kind === 'video' && !V.canMakeVideo()) { say('This window can’t make videos.', ' Open the page in Chrome or Safari, up to date, or save a GIF.'); return null; }
    const [ext, type, make] = FILES[kind];
    const job = (making = { stop: false }), name = btn.textContent;
    btn.style.minWidth = `${btn.offsetWidth}px`;
    syncMoving();
    try {
      const b = await make({ paint: frameTo, progress: (k) => { btn.textContent = `Making… ${Math.round(k * 100)}%`; }, stopped: () => job.stop || !modal.isConnected });
      if (b && !job.stop) made[kind] = new File([b], `phrase-card-${slug(text)}-${move}.${ext}`, { type });
      else if (modal.isConnected) toast(`The card changed, so that ${kind} was dropped`);
    } catch (e) { toast(`The ${kind} could not be made: ${e?.message ?? e}`); }
    making = null; btn.textContent = name; btn.style.minWidth = '';
    syncMoving();
    return made[kind];
  };
  const saveFile = (f) => { const a = h('a', { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  const saveMade = async (kind, btn) => {
    const ready = made[kind], f = await makeNow(kind, btn);
    if (!f) return;
    if (!(phone && apple)) saveFile(f);
    else if (ready) navigator.share({ files: [f] }).catch(sheetFailed);   // the tap that made it is over: the next one saves it
  };
  const shareClip = () => {   // only once it is made, so it is still inside the tap
    const t = postText();
    navigator.share({ files: [made.video], text: t }).then(() => toast('Shared'), sheetFailed);
    navigator.clipboard?.writeText(t).catch(() => {});
  };
  const postClip = async () => {
    const f = await makeNow('video', postClipBtn);
    if (!f) return;
    saveFile(f);
    const x = h('a', { href: `https://x.com/intent/post?text=${encodeURIComponent(postText())}`, target: '_blank', rel: 'noopener noreferrer' }, 'Open X');
    const how = ' and drag the video into the post. The text is already there. Nothing is posted until you post it.';
    if (navigator.userActivation?.isActive === false) { say('Video saved to your Downloads.', [' ', x, how]); return; }   // a browser opens a tab only soon after a click
    x.click();
    say('Video saved to your Downloads. Go to the X tab', how);
  };
  const saveClipBtn = h('button', { type: 'button', class: 'btn', onclick: () => saveMade('video', saveClipBtn) }, 'Save video');
  const saveGifBtn = h('button', { type: 'button', class: 'btn', title: 'Smaller, for chats and email', onclick: () => saveMade('GIF', saveGifBtn) }, 'Save GIF');
  const postClipBtn = h('button', { type: 'button', class: 'btn primary', onclick: () => (!phone ? postClip() : made.video ? shareClip() : makeNow('video', postClipBtn)) }, 'Post on X');
  function syncMoving() {
    playBtn.className = 'calc-pc-play' + (playing ? '' : ' paused');
    playBtn.innerHTML = playing ? '<svg viewBox="0 0 24 24"><path d="M8 6v12M16 6v12"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8.5 5.5v13l10-6.5z" fill="currentColor"/></svg>';
    playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play'); playBtn.title = playing ? 'Pause' : 'Play';
    for (const b of [saveClipBtn, saveGifBtn, postClipBtn]) b.setAttribute('aria-disabled', String(!!making));   // not disabled: that would drop the focus, and Escape with it
    if (making || !phone) return;
    postClipBtn.textContent = made.video ? 'Share to X' : 'Make the video'; saveClipBtn.hidden = !made.video;
    if (apple) saveGifBtn.textContent = made.GIF ? 'Save GIF' : 'Make a GIF';
  }

  const close = () => { modal.remove(); forget(); };
  const stillGrid = h('div', { class: 'calc-pc-bgs' }, swatches), size = h('span', { class: 'calc-modal-dates' }, '1080 × 1080 PNG');
  const stillActs = h('div', { class: 'calc-pc-acts' }, phone
    ? [h('button', { type: 'button', class: 'btn primary', onclick: shareAll }, 'Share to X'),
      h('button', { type: 'button', class: 'btn', onclick: download }, saveName),
      h('button', { type: 'button', class: 'btn', onclick: () => copy() }, 'Copy image'), copyTextBtn()]
    : [h('button', { type: 'button', class: 'btn', onclick: download }, saveName),
      h('button', { type: 'button', class: 'btn', onclick: () => copy() }, 'Copy image'), copyTextBtn(),
      canShareFiles() ? h('button', { type: 'button', class: 'btn', title: 'Your computer’s share sheet', onclick: shareAll }, 'Share…') : null,
      h('button', { type: 'button', class: 'btn primary', onclick: post }, 'Post on X')]);
  const stillHint = h('p', { class: 'calc-pc-hint' }, phone
    ? 'Share to X opens the share sheet: pick X, and its draft opens with the picture and the text. The text is copied too, in case it’s missing there. Nothing is posted until you post it.'
    : `Post on X copies the picture and opens X in your browser with the phrase and values written in. Press ${PASTE} in the post to add the picture. Nothing is posted until you post it there.`);
  const moveActs = h('div', { class: 'calc-pc-acts', hidden: '' }, phone ? [postClipBtn, saveClipBtn, saveGifBtn, copyTextBtn()] : [saveClipBtn, saveGifBtn, copyTextBtn(), postClipBtn]);
  const moveHint = h('p', { class: 'calc-pc-hint', hidden: '' }, phone
    ? 'The video takes a few seconds to make. Then Share to X opens the share sheet: pick X, and its draft opens with the video and the text. The text is copied too, in case it’s missing there. Nothing is posted until you post it.'
    : 'Post on X saves the video to your Downloads and opens X in your browser with the phrase and values written in. Drag the video into the post. Nothing is posted until you post it there.');
  const modal = h('div', { class: 'overlay', onclick: (e) => { if (e.target === modal) close(); } },
    h('div', { class: 'modal calc-pc', role: 'dialog', 'aria-label': 'Phrase card', tabindex: '-1' },
      h('div', { class: 'calc-pc-head' }, h('h3', {}, 'Phrase card'), tabs),
      h('div', { class: 'calc-pc-body' },
        h('div', { class: 'calc-pc-preview' }, canvas, playBtn),
        h('div', { class: 'calc-pc-side' },
          h('div', { class: 'field' }, h('label', {}, 'On the card'), chips, h('p', { class: 'calc-cardchips-note' }, 'The first one is the big number. Click another name to make it the big one.')),
          h('div', { class: 'field' }, h('label', {}, 'Note'), noteIn),
          h('div', { class: 'field' }, h('div', { class: 'calc-pc-label' }, h('label', {}, 'Colors'), setTabs), cols),
          h('div', { class: 'field' }, h('label', {}, 'Background'), stillGrid, moveGrid),
          stillActs, moveActs, callout, stillHint, moveHint,
          from ? h('p', { class: 'calc-pc-hint calc-pc-from' }, `This phrase comes from ${from}. Make sure it’s one you want public before you post it.`) : null)),
      h('div', { class: 'modal-foot' }, size,
        h('div', { class: 'right' }, h('button', { type: 'button', class: 'btn', onclick: close }, 'Close')))));
  modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  root.append(modal);
  draw();
  noteIn.focus();
  if (store.get('cd-calc-card-mode', 'still') === 'moving') setMode('moving');
  // the thumbnails, one at a time, after the card itself is on screen; again in the new colors when they change
  let round = 0;
  function drawThumbs() {
    const mine = ++round, want = pal, order = mode === 'moving' ? M.MOVES.map(([k]) => k).filter((k) => k !== move) : [bg, ...BACKGROUNDS.map(([k]) => k).filter((k) => k !== bg)];
    const next = () => {
      const k = order.shift();
      if (!k || !modal.isConnected || mine !== round || want !== pal) return;
      if (mode === 'moving') { paintMove(spare, k, 0.3); stamp(k, spare.canvas); }
      else swatches.find((x) => x.dataset.bg === k).thumb.getContext('2d').drawImage(backdrop(k), 0, 0, 120, 120);
      setTimeout(next, 0);
    };
    setTimeout(next, 30);
  }
  drawThumbs();
}
