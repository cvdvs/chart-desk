// ============================================================
// The moving phrase cards: backgrounds that loop.
//
// Every pattern is a function of t, 0…1, one turn of the loop, and lands back
// exactly where it began, so the video repeats without a seam. The ones that
// come from calc-card.js start on the still card's own picture (frame 0 is the
// same field, the same marks), so a phrase keeps its look when it moves; and
// as there, the AQ value decides everything.
//
// calc-card.js loads it when Moving is first opened.
// ============================================================
import { SIZE, CELL, MONO, seeded, fieldMarks, glyph, rgb, sampler } from './calc-card.js';

export const SECONDS = 6, FPS = 30, FRAMES = SECONDS * FPS;

const TAU = Math.PI * 2;
const fract = (v) => v - Math.floor(v);
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (v) => v * v * (3 - 2 * v);
const ease = (v) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const pick = (list, r) => list[Math.floor(r * list.length)];

const mix = (a, b, k) => a.map((v, ch) => v + (b[ch] - v) * k);
const ramps = new WeakMap();
/** A colorway as one ramp, dark to bright, in 48 steps; the top only leans toward white, so it never outshines the phrase */
function rampOf(C) {
  if (!ramps.has(C)) {
    const c = [C.bg, C.dark, C.mid, C.deep, C.fill, C.signal].map(rgb);
    c.push(mix(c[5], rgb(C.text), 0.55));
    ramps.set(C, Array.from({ length: 48 }, (_, i) => { const p = (i / 47) * (c.length - 1), k = Math.min(c.length - 2, Math.floor(p)); return `rgb(${mix(c[k], c[k + 1], p - k).map(Math.round)})`; }));
  }
  return ramps.get(C);
}
const ground = (ctx, C) => { ctx.globalAlpha = 1; ctx.fillStyle = C.bg; ctx.fillRect(0, 0, SIZE, SIZE); };

// ————— two looping fields —————

/** calc-card's noise(), set in motion. At t = 0 it is that field, number for number; every point of its lattice then
 *  rides up and down in its own direction while each octave drifts around a small circle, and at t = 1 all are home.
 *  margin reads that many extra columns on each side. */
export function loopNoise(rows, cols, seed, { octaves = 5, base = 3, persistence = 0.55 } = {}, { drift = 60, margin = 0 } = {}) {
  const rnd = seeded(seed), more = seeded(seed + 1009), big = Math.max(rows, cols), wide = cols + 2 * margin;
  const levels = [];
  let amp = 1;
  for (let o = 0; o < octaves; o++) {
    const n = base * 2 ** o;
    const gh = Math.max(3, Math.floor((n * rows) / big) + 3), gw = Math.max(3, Math.floor((n * cols) / big) + 3);
    const g = Array.from({ length: gh * gw }, rnd);
    const r = (drift / SIZE) * (Math.max(gh, gw) - 1), pad = Math.ceil(2 * r + (margin / cols) * (gw - 1)) + 1, W = gw + 2 * pad, H = gh + 2 * pad;
    const home = new Float64Array(W * H), way = new Int8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const iy = y - pad, ix = x - pad, own = iy >= 0 && iy < gh && ix >= 0 && ix < gw;
      home[y * W + x] = own ? g[iy * gw + ix] : more();
      way[y * W + x] = more() < 0.5 ? -1 : 1;
    }
    levels.push({ gh, gw, pad, W, home, way, now: new Float64Array(W * H), amp, r, a: more() * TAU, spin: more() < 0.5 ? -1 : 1, x0: new Int32Array(wide), sx: new Float64Array(wide) });
    amp *= persistence;
  }
  const out = new Float64Array(rows * wide);
  const raw = (t) => {
    out.fill(0);
    for (const L of levels) {
      for (let i = 0; i < L.now.length; i++) { const p = fract(L.home[i] / 2 + L.way[i] * t); L.now[i] = p < 0.5 ? 2 * p : 2 - 2 * p; }
      const th = L.a + L.spin * TAU * t, dx = L.r * (Math.cos(th) - Math.cos(L.a)), dy = L.r * (Math.sin(th) - Math.sin(L.a));
      for (let x = 0; x < wide; x++) { const gx = ((x - margin + 0.5) / cols) * (L.gw - 1) + dx + L.pad; L.x0[x] = Math.floor(gx); L.sx[x] = smooth(gx - L.x0[x]); }
      for (let y = 0; y < rows; y++) {
        const gy = ((y + 0.5) / rows) * (L.gh - 1) + dy + L.pad, y0 = Math.floor(gy), sy = smooth(gy - y0), a = y0 * L.W, b = a + L.W;
        for (let x = 0; x < wide; x++) {
          const i = L.x0[x], s = L.sx[x];
          const top = L.now[a + i] + (L.now[a + i + 1] - L.now[a + i]) * s, bot = L.now[b + i] + (L.now[b + i + 1] - L.now[b + i]) * s;
          out[y * wide + x] += L.amp * (top + (bot - top) * sy);
        }
      }
    }
    return out;
  };
  const sorted = raw(0).filter((_, i) => i % wide >= margin && i % wide < wide - margin).sort();
  const lo = sorted[Math.floor(0.01 * (sorted.length - 1))], hi = sorted[Math.ceil(0.99 * (sorted.length - 1))];
  return (t) => { raw(t); for (let i = 0; i < out.length; i++) out[i] = clamp((out[i] - lo) / (hi - lo + 1e-9)); return out; };
}

/** Gradient noise that repeats every px × py × pz cells */
function gradientNoise(seed) {
  const rnd = seeded(seed), p = new Uint8Array(512), order = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  for (let i = 0; i < 512; i++) p[i] = order[i & 255];
  const fade = (v) => v * v * v * (v * (v * 6 - 15) + 10);
  const dot = (h, x, y, z) => { const k = h & 15, u = k < 8 ? x : y, v = k < 4 ? y : k === 12 || k === 14 ? x : z; return (k & 1 ? -u : u) + (k & 2 ? -v : v); };
  return (x, y, z, px, py, pz) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z;
    const x0 = mod(X, px), x1 = (x0 + 1) % px, y0 = mod(Y, py), y1 = (y0 + 1) % py, z0 = mod(Z, pz), z1 = (z0 + 1) % pz;
    const u = fade(fx), v = fade(fy), w = fade(fz);
    const A = p[x0] + y0, B = p[x1] + y0, C = p[x0] + y1, D = p[x1] + y1;
    const near = (zz, dz) => {
      const a = dot(p[p[A] + zz], fx, fy, dz), b = dot(p[p[B] + zz], fx - 1, fy, dz), c = dot(p[p[C] + zz], fx, fy - 1, dz), d = dot(p[p[D] + zz], fx - 1, fy - 1, dz);
      return a + (b - a) * u + (c + (d - c) * u - (a + (b - a) * u)) * v;
    };
    const f = near(z0, fz), b = near(z1, fz - 1);
    return f + (b - f) * w;
  };
}

/** A smooth current that loops: noise bent by itself and carried across the square, or only stirred in place. Gives a
 *  reader for any point, 0…1 */
function flow(seed, { cells = 2.6, bend = 0.9, turns = 2, carry = 1, stir = 0, step = 27, detail = 0.3 } = {}) {
  const N = gradientNoise(seed + 71), rnd = seeded(seed + 73), P = Math.ceil(cells), g = SIZE / step + 1;
  const [cx, cy] = pick([[1, 0], [0, 1], [-1, 0], [0, -1]], rnd()).map((v) => v * carry * P);
  const grid = new Float32Array(g * g);
  const raw = (t) => {
    const z = turns * t, ox = cx * t + stir * (Math.cos(TAU * t) - 1), oy = cy * t + stir * Math.sin(TAU * t);
    for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
      const x = ((i * step) / SIZE) * cells, y = ((j * step) / SIZE) * cells;
      const bx = N(x + 0.37, y + 0.71, z + 0.5, P, P, turns), by = N(x + 0.83, y + 0.19, z + 1.3, P, P, turns);
      const u = x + bend * bx + ox, v = y + bend * by + oy;
      grid[j * g + i] = N(u, v, z, P, P, turns) + detail * N(2 * u + 0.4, 2 * v + 0.6, z + 0.7, 2 * P, 2 * P, turns);
    }
    return grid;
  };
  const all = Float32Array.from([0, 0.2, 0.4, 0.6, 0.8].flatMap((t) => Array.from(raw(t)))).sort();
  const lo = all[Math.floor(0.03 * all.length)], hi = all[Math.floor(0.97 * all.length)];
  const read = sampler(grid, g);
  return (t) => { raw(t); for (let i = 0; i < grid.length; i++) grid[i] = clamp((grid[i] - lo) / (hi - lo)); return read; };
}

// ————— the still backgrounds, moving —————

// the glyph field: every cell keeps its own marks and the land moves over them, a few turning into others; the match
// blocks step around a small rectangle of cells
function moveField({ seed }) {
  const n = SIZE / CELL, lw = Math.max(1, CELL * 0.085), { marks, blocks } = fieldMarks(seed, n, n);
  const field = loopNoise(n, n, seed, { base: 3 }, { drift: 45 });
  const more = seeded(seed + 1021), SMALL = ['slash', 'plus', 'xs'], BIG = ['cross', 'ring', 'square', 'sqdot', 'quad'];
  const cells = Array.from(field(0), (v, i) => ({
    dot: v >= 0.36 && v < 0.45 ? marks[i] === 'dot' : more() < 0.5,
    small: SMALL.includes(marks[i]) ? marks[i] : pick(SMALL, more()),
    big: [BIG.includes(marks[i]) ? marks[i] : pick(BIG, more()), ...Array.from({ length: Math.floor(more() * 4) }, () => pick(BIG, more()))],
    at: more(),
  }));
  const paths = [];
  blocks.forEach(([x, y, w, h], i) => {
    const last = blocks[i - 1], notch = last && y === last[1] + last[3] && x + w === last[0] + last[2];   // an L moves as one
    paths.push(notch ? paths[i - 1] : { dx: (more() < 0.5 ? -1 : 1) * (1 + Math.floor(more() * 3)), dy: (more() < 0.5 ? -1 : 1) * (1 + Math.floor(more() * 2)), wait: more() * 0.42 });
  });
  const walk = ({ dx, dy, wait }, t) => {   // right, down, left, up: four eased steps with a rest between them
    const u = Math.max(0, 4 * t - wait), leg = Math.min(3, Math.floor(u)), k = ease(clamp((u - leg) / 0.55));
    const [a, b] = [[[0, 0], [1, 0]], [[1, 0], [1, 1]], [[1, 1], [0, 1]], [[0, 1], [0, 0]]][leg];
    return [dx * (a[0] + (b[0] - a[0]) * k), dy * (a[1] + (b[1] - a[1]) * k)];
  };
  return (ctx, t, C) => {
    ground(ctx, C);
    ctx.fillStyle = ctx.strokeStyle = C.signal;
    const f = field(t);
    for (let i = 0; i < f.length; i++) {
      const v = f[i], c = cells[i];
      const k = v < 0.36 ? null : v < 0.45 ? (c.dot ? 'dot' : null) : v < 0.54 ? c.small : c.big[Math.floor(c.big.length * t + c.at) % c.big.length];
      if (k) glyph(ctx, k, (i % n) * CELL, Math.floor(i / n) * CELL, CELL, lw);
    }
    ctx.fillStyle = C.block;
    blocks.forEach(([x, y, w, h], i) => { const [dx, dy] = walk(paths[i], t); ctx.fillRect((x + dx) * CELL, (y + dy) * CELL, w * CELL, h * CELL); });
  };
}

function moveSonar({ seed }) {
  const cell = 12, n = SIZE / cell, full = cell - 1;
  const field = loopNoise(n, n, seed, { base: 2, octaves: 5, persistence: 0.5 }, { drift: 70 });
  const rnd = seeded(seed + 3), more = seeded(seed + 1013), lit = new Float64Array(n * n), hue = new Float64Array(n * n);
  field(0).forEach((v, i) => {   // the still picture's own specks, then one for every other cell
    const edge = v >= 0.49 && v < 0.56;
    lit[i] = edge ? rnd() : more(); hue[i] = edge && lit[i] < 0.4 ? rnd() : more();
  });
  return (ctx, t, C) => {
    ground(ctx, C);
    const f = field(t), specks = [[], []];
    ctx.fillStyle = C.fill;
    for (let i = 0; i < f.length; i++) {
      const v = f[i];
      if (v < 0.49) continue;
      const x = (i % n) * cell, y = Math.floor(i / n) * cell;
      if (v >= 0.7) ctx.fillRect(x, y, full, full);
      else if (v >= 0.56) { const s = Math.max(1, Math.round(full * (0.25 + (0.75 * (v - 0.56)) / 0.14))), o = (full - s) / 2; ctx.fillRect(x + o, y + o, s, s); }
      else if (fract(lit[i] + 2 * t) < 0.4) specks[hue[i] < 0.5 ? 0 : 1].push(x, y);
    }
    [C.accent, C.deep].forEach((c, k) => { ctx.fillStyle = c; for (let i = 0; i < specks[k].length; i += 2) ctx.fillRect(specks[k][i], specks[k][i + 1], full, full); });
  };
}

function moveBenday({ seed }) {
  const g = 30, field = loopNoise(g, g, seed + 41, { base: 2, octaves: 3, persistence: 0.5 }, { drift: 110 });
  const cuts = [0.3, 0.48, 0.64, 0.8], step = 6, n = SIZE / step, pitch = 18;
  const small = document.createElement('canvas');
  small.width = small.height = n;
  const sctx = small.getContext('2d'), img = sctx.createImageData(n, n), px = new Uint32Array(img.data.buffer);
  const band = (v) => (v < 0.48 ? (v < 0.3 ? 0 : 1) : v < 0.64 ? 2 : v < 0.8 ? 3 : 4);
  return (ctx, t, C) => {
    const at = sampler(field(t), g);
    const fills = [C.bg, C.dark, C.mid, C.fill, C.deep].map((c) => { const [r, gg, b] = rgb(c); return ((255 << 24) | (b << 16) | (gg << 8) | r) >>> 0; });
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) px[y * n + x] = fills[band(at(x * step + step / 2, y * step + step / 2))];
    sctx.putImageData(img, 0, 0);
    ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = false; ctx.drawImage(small, 0, 0, SIZE, SIZE); ctx.imageSmoothingEnabled = true;
    const paths = [C.dark, C.deep, C.fill, C.signal, C.signal, C.accent].map((c) => [c, new Path2D()]);
    for (let y = pitch / 2; y < SIZE; y += pitch) for (let x = pitch / 2; x < SIZE; x += pitch) {
      const v = at(x, y), b = band(v), edge = Math.min(...cuts.map((c) => Math.abs(v - c)));
      const lo = b ? cuts[b - 1] : 0, hi = b < cuts.length ? cuts[b] : 1, k = (v - lo) / (hi - lo);
      const r = edge < 0.018 ? 5 : 2.2 + 4.2 * k, p = paths[edge < 0.018 ? 5 : b][1];
      p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU);
    }
    for (const [c, p] of paths) { ctx.fillStyle = c; ctx.fill(p); }
  };
}

// the stripes of the whorl run along their own spiral, and sway a little as they go
function moveWhorl({ seed }) {
  const rnd = seeded(seed + 31);
  const side = Math.floor(rnd() * 4), along = 0.1 + rnd() * 0.8, inset = 0.03 + rnd() * 0.07;
  const [cx, cy] = [[along, inset], [1 - inset, along], [along, 1 - inset], [inset, along]][side].map((v) => v * SIZE);
  const arms = 1 + Math.floor(rnd() * 2), dir = rnd() < 0.5 ? -1 : 1, period = 38 + rnd() * 22, warp = 0.3 + rnd() * 0.5;
  const g = 24, at = sampler(loopNoise(g, g, seed + 37, { base: 2, octaves: 3, persistence: 0.5 })(0).slice(), g);
  const sway = sampler(loopNoise(g, g, seed + 1037, { base: 2, octaves: 2, persistence: 0.4 })(0).slice(), g);
  const PH = 1024, GL = 64, soft = period / (2 * Math.PI * 4);
  const phase = new Uint16Array(SIZE * SIZE), glow = new Uint8Array(SIZE * SIZE), bend = new Int16Array(SIZE * SIZE);
  for (let y = 0, i = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i++) {
    const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
    phase[i] = Math.floor(fract((dir * arms * Math.atan2(dy, dx)) / TAU + (r + (at(x, y) - 0.5) * warp * period * 2.2) / period) * PH);
    glow[i] = Math.min(GL - 1, Math.floor(Math.exp(-r / (SIZE * 0.55)) * GL));
    bend[i] = Math.round((sway(x, y) - 0.5) * 2 * PH * 0.55);
  }
  const lut = new Uint32Array(PH * GL);
  let of = null, img = null, px = null;
  const tint = (C) => {
    const off = rgb(C.bg), haze = rgb(C.dark), mid = rgb(C.deep), hot = rgb(C.signal);
    for (let k = 0; k < GL; k++) for (let p = 0; p < PH; p++) {
      const gl = (k + 0.5) / GL, on = clamp(0.5 + (Math.sin((TAU * p) / PH) - 0.25) * soft);
      const c = [0, 1, 2].map((ch) => {
        const lit = gl > 0.5 ? mid[ch] + (hot[ch] - mid[ch]) * (gl - 0.5) * 2 : haze[ch] + (mid[ch] - haze[ch]) * gl * 2, dark = off[ch] + (haze[ch] - off[ch]) * gl * 0.45;
        return Math.round(dark + (lit - dark) * on);
      });
      lut[k * PH + p] = ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
    }
    of = C;
  };
  return (ctx, t, C) => {
    if (of !== C) tint(C);
    if (!img) { img = ctx.createImageData(SIZE, SIZE); px = new Uint32Array(img.data.buffer); }
    const run = Math.round(-4 * PH * t), k = Math.round(Math.sin(TAU * t) * 256);
    for (let i = 0; i < px.length; i++) px[i] = lut[(glow[i] << 10) | ((phase[i] + run + ((bend[i] * k) >> 8)) & 1023)];
    ctx.putImageData(img, 0, 0);
  };
}

// every band of light slides on its own swell, the ones next to each other nearly together
function moveSlice({ seed }) {
  const pad = 160, WW = SIZE + 2 * pad, REACH = 560, wide = WW + 2 * REACH, rows = SIZE / 8, cols = WW / 8, margin = REACH / 8, across = cols + 2 * margin;
  const f = loopNoise(rows, cols, seed, { base: 2, octaves: 3, persistence: 0.45 }, { drift: 0, margin })(0).slice();
  const rnd = seeded(seed), more = seeded(seed + 1049), bands = [];
  for (let y = 0; y < SIZE;) {   // the still picture's own bands, in its own order
    const h = Math.min(SIZE - y, 1 + Math.floor(rnd() * 5)), L = 60 + Math.floor(rnd() * 360), shift = -pad + 10 + Math.floor(rnd() * (2 * pad - 20)), dark = rnd() < 0.4;
    bands.push({ y, h, L, shift, dark, swing: 90 + more() * 150, at: 0.16 * Math.sin(y / 150 + seed) + 0.1 * more() });
    y += h;
  }
  let of = null;
  const strip = document.createElement('canvas');
  strip.width = wide; strip.height = SIZE;
  const print = (C) => {   // the bands, tinted and smeared once per colorway, with room on both sides
    const at = [0, 0.42, 0.6, 0.78, 1], hues = C.slice.map(rgb), sctx = strip.getContext('2d'), img = sctx.createImageData(wide, SIZE), pre = new Float64Array(wide + 2 * 420 + 1);
    const lut = Array.from({ length: 1025 }, (_, i) => { const t = i / 1024, k = Math.max(1, at.findIndex((a) => t <= a)); return hues[k].map((v, ch) => hues[k - 1][ch] + ((v - hues[k - 1][ch]) * (t - at[k - 1])) / (at[k] - at[k - 1])); });
    const line = new Uint16Array(wide);
    for (const b of bands) {
      const fy = clamp(((b.y + b.h / 2) / SIZE) * rows - 0.5, 0, rows - 1.001), y0 = Math.floor(fy), sy = fy - y0;
      for (let x = 0; x < wide; x++) {
        const fx = clamp((x + 0.5) / 8 - 0.5, 0, across - 1.001), x0 = Math.floor(fx), sx = fx - x0, i = y0 * across + x0;
        const top = f[i] + (f[i + 1] - f[i]) * sx, bot = f[i + across] + (f[i + across + 1] - f[i + across]) * sx;
        line[x] = Math.round(clamp((top + (bot - top) * sy - 0.18) / 0.82) ** 1.6 * 1024);
      }
      const lo = Math.floor(b.L / 2), hi = b.L - lo;
      for (let ch = 0; ch < 3; ch++) {
        for (let q = 0; q < wide + 2 * b.L; q++) pre[q + 1] = pre[q] + lut[line[clamp(q - b.L, 0, wide - 1)]][ch];
        for (let x = 0; x < wide; x++) { const v = (pre[x + hi + b.L] - pre[x - lo + b.L]) / b.L; for (let j = 0; j < b.h; j++) img.data[((b.y + j) * wide + x) * 4 + ch] = v * (b.dark && j === b.h - 1 ? 0.25 : 1); }
      }
    }
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    sctx.putImageData(img, 0, 0);
    of = C;
  };
  return (ctx, t, C) => {
    if (of !== C) print(C);
    ctx.globalAlpha = 1;
    for (const b of bands) ctx.drawImage(strip, REACH + pad - b.shift - b.swing * (Math.sin(TAU * (t + b.at)) - Math.sin(TAU * b.at)), b.y, SIZE, b.h, 0, b.y, SIZE, b.h);
  };
}

function moveAtlas({ seed, digits }) {
  const cell = 20, n = SIZE / cell, field = loopNoise(n, n, seed + 43, { base: 2, octaves: 4, persistence: 0.5 }, { drift: 70 });
  const more = seeded(seed + 1043), tick = Array.from({ length: n * n }, () => (more() < 0.3 ? [2 + Math.floor(more() * 4), more()] : null));
  const cuts = [0.34, 0.55, 0.72, 0.86];
  let of = null, sheet = null;   // every digit in every region's ink, drawn once per colorway
  const print = (C) => {
    const fills = [C.bg, C.dark, C.mid, C.deep, C.signal], inks = [C.deep, C.signal, C.fill, C.text, C.bg];
    sheet = document.createElement('canvas'); sheet.width = 10 * cell; sheet.height = 5 * cell;
    const s = sheet.getContext('2d');
    s.font = `600 15px ${MONO}`; s.textAlign = 'center'; s.textBaseline = 'middle';
    for (let b = 0; b < 5; b++) for (let k = 0; k < 10; k++) {
      s.globalAlpha = 1; s.fillStyle = fills[b]; s.fillRect(k * cell, b * cell, cell, cell);
      s.globalAlpha = b === 0 ? 0.45 : 0.9; s.fillStyle = inks[b]; s.fillText(String(k), k * cell + cell / 2, b * cell + cell / 2 + 1);
    }
    of = C;
  };
  return (ctx, t, C) => {
    if (of !== C) print(C);
    const f = field(t);
    ctx.globalAlpha = 1;
    for (let i = 0; i < f.length; i++) {
      const v = f[i], b = v < 0.55 ? (v < 0.34 ? 0 : 1) : v < 0.72 ? 2 : v < 0.86 ? 3 : 4, k = tick[i], turn = k ? Math.floor(k[0] * t + k[1]) % k[0] : 0;
      const d = (Number(digits[i % digits.length]) + turn * 3) % 10;
      ctx.drawImage(sheet, d * cell, b * cell, cell, cell, (i % n) * cell, Math.floor(i / n) * cell, cell, cell);
    }
  };
}

// the digits stay in their cells and the light falls through them
function moveRain({ seed, digits }) {
  const rnd = seeded(seed + 11), more = seeded(seed + 1011);
  const step = 27, n = Math.ceil(SIZE / step);
  const cols = [];
  let k = 0;
  for (let c = 0; c < n; c++) {
    const drops = Array.from({ length: rnd() < 0.5 ? 3 : 2 }, () => ({ head: Math.floor(rnd() * (n + 8)) - 2, len: 4 + Math.floor(rnd() * 12) }));
    const cells = [];
    for (let r = 0; r < n; r++) {
      const on = drops.some((d) => d.head - r >= 0 && d.head - r < d.len && (d.head === r || 0.9 * (1 - (d.head - r) / d.len) >= 0.05)), stray = rnd() < 0.06;
      cells.push({ d: on || stray ? digits[k++ % digits.length] : pick(digits, more()), stray, flips: more() < 0.25 ? 3 + Math.floor(more() * 5) : 0, at: more() });
    }
    // a lap is longer than the square, so a drop is gone before it's back; one more waits below the edge, so it stays as dense
    const lap = n + 18 + Math.floor(more() * 14), len = 4 + Math.floor(more() * 12);
    if (more() < 0.85) drops.push({ head: n + len + Math.floor(more() * (lap - n - len)), len });
    cols.push({ drops, cells, lap });
  }
  return (ctx, t, C) => {
    ground(ctx, C);
    ctx.font = `600 21px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    cols.forEach(({ drops, cells, lap }, c) => cells.forEach((q, r) => {
      let a = 0, head = false;
      for (const d of drops) {
        const dd = mod(d.head + lap * t - r, lap);   // how far the head is past this cell
        if (dd < d.len) { const aa = dd < 1 ? 1 : 0.9 * (1 - dd / d.len); if (aa > a) { a = aa; head = dd < 1; } }
      }
      if (a < 0.05) { if (!q.stray) return; a = 0.14; head = false; }
      ctx.globalAlpha = a; ctx.fillStyle = head ? C.text : a > 0.45 ? C.signal : C.deep;
      const turn = q.flips ? Math.floor(q.flips * t + q.at) % q.flips : 0;
      ctx.fillText(String((Number(q.d) + turn * 7) % 10), c * step + step / 2, r * step + step / 2);
    }));
    ctx.globalAlpha = 1;
  };
}

// ————— new ones —————

function moveMosaic({ seed }) {
  const cell = CELL, n = SIZE / cell, current = flow(seed), more = seeded(seed + 79), hot = Array.from({ length: n * n }, () => more() < 0.09);
  return (ctx, t, C) => {
    ground(ctx, C);
    const at = current(t), hues = rampOf(C);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = at((x + 0.5) * cell, (y + 0.5) * cell);
      ctx.fillStyle = hot[y * n + x] && v > 0.62 && v < 0.9 ? C.accent : hues[Math.floor(v * (hues.length - 1))];
      ctx.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
    }
  };
}

const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21].map((v) => (v + 0.5) / 64);
function moveFlare({ seed }) {
  const cell = 12, n = SIZE / cell, N = gradientNoise(seed + 83), more = seeded(seed + 89);
  const sparks = Array.from({ length: 70 }, () => ({ x: more() * n, at: more(), laps: 1 + Math.floor(more() * 2), sway: 1 + more() * 4, turn: more(), top: more() * 0.8 }));
  return (ctx, t, C) => {
    ground(ctx, C);
    const steps = [C.dark, C.deep, C.signal, C.text], lists = steps.map(() => []);
    for (let x = 0; x < n; x++) {
      const tall = 0.5 + 0.5 * N((x / n) * 5, 0.5, 3 * t, 5, 1, 3);
      for (let y = 0; y < n; y++) {
        const up = 1 - y / n;   // 0 at the bottom edge
        const lick = N((x / n) * 5 + 0.6 * N((x / n) * 5, (y / n) * 4 + 4 * t, 2 * t, 5, 4, 2), (y / n) * 3 + 3 * 2 * t, 2 * t, 5, 3, 2) + 0.5 * N((x / n) * 10, (y / n) * 6 + 12 * t, 2 * t, 10, 6, 2);
        const heat = 1.05 - up * (2.3 - 1.1 * tall) + lick * 0.62;
        if (heat <= 0) continue;
        const v = Math.min(3.999, heat * 3.2), k = Math.floor(v + BAYER[(y & 7) * 8 + (x & 7)]);
        if (k > 0) lists[Math.min(3, k - 1)].push(x, y);
      }
    }
    lists.forEach((l, k) => { ctx.fillStyle = steps[k]; for (let i = 0; i < l.length; i += 2) ctx.fillRect(l[i] * cell, l[i + 1] * cell, cell - 1, cell - 1); });
    for (const s of sparks) {
      const k = fract(s.at + s.laps * t), y = Math.floor(n * (1 - k * (1 - s.top * 0.6))), x = Math.floor(mod(s.x + s.sway * Math.sin(TAU * (k * 1.5 + s.turn)), n));
      if (k > 0.94) continue;
      ctx.fillStyle = k < 0.55 ? C.accent : k < 0.8 ? C.signal : C.deep;
      ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
    }
  };
}

function moveQuilt({ seed }) {
  const cell = 54, n = SIZE / cell, current = flow(seed + 1, { cells: 2.4 }), more = seeded(seed + 97);
  const lean = Array.from({ length: n * n }, () => more() < 0.5);
  return (ctx, t, C) => {
    ground(ctx, C);
    const at = current(t), hues = rampOf(C), top = hues.length - 1;
    const tri = (v, ax, ay, bx, by, cx, cy) => { ctx.fillStyle = ctx.strokeStyle = hues[Math.floor(clamp(v) * top)]; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    ctx.lineWidth = 0.7;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const l = x * cell, r = l + cell, u = y * cell, d = u + cell, q = cell / 3;
      if (lean[y * n + x]) { tri(at(l + q, d - q) - 0.06, l, u, l, d, r, d); tri(at(r - q, u + q) + 0.06, l, u, r, u, r, d); }
      else { tri(at(l + q, u + q) + 0.06, l, u, r, u, l, d); tri(at(r - q, d - q) - 0.06, r, u, r, d, l, d); }
    }
  };
}

function moveSplit({ seed }) {
  const current = flow(seed + 2, { cells: 2.2, bend: 1.1 });
  return (ctx, t, C) => {
    ground(ctx, C);
    const at = current(t), hues = rampOf(C), top = hues.length - 1;
    const tile = (x, y, s) => {
      const q = s / 4, v = [at(x + q, y + q), at(x + 3 * q, y + q), at(x + q, y + 3 * q), at(x + 3 * q, y + 3 * q), at(x + 2 * q, y + 2 * q)];
      if (s > 27 && Math.max(...v) - Math.min(...v) > 0.16) { const h = s / 2; tile(x, y, h); tile(x + h, y, h); tile(x, y + h, h); tile(x + h, y + h, h); return; }
      ctx.fillStyle = hues[Math.floor(v[4] * top)]; ctx.fillRect(x + 1.5, y + 1.5, s - 3, s - 3);
    };
    for (let y = 0; y < SIZE; y += 216) for (let x = 0; x < SIZE; x += 216) tile(x, y, 216);
  };
}

function moveSparks({ seed }) {
  const step = 27, n = SIZE / step, current = flow(seed + 3, { cells: 2.6, detail: 0.2 }), more = seeded(seed + 103);
  const hot = Array.from({ length: n * n }, () => more());
  return (ctx, t, C) => {
    ground(ctx, C);
    const at = current(t), lists = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const px = (x + 0.5) * step, py = (y + 0.5) * step, v = at(px, py), front = Math.max(0, 1 - Math.abs(v - 0.55) / 0.14);
      const spark = hot[i] < 0.16 && front > 0.25, r = 2.4 + 5.2 * clamp(v * 1.2 - 0.25) + 3.4 * smooth(front) * (spark ? 1.25 : 1);
      const p = lists[spark ? 3 : front > 0.35 ? 2 : v > 0.55 ? 1 : 0];
      p.moveTo(px + r, py); p.arc(px, py, r, 0, TAU);
    }
    [C.deep, C.fill, C.signal, C.accent].forEach((c, k) => { ctx.fillStyle = c; ctx.fill(lists[k]); });
  };
}

// lines of equal level, as on a weather map (marching squares)
function moveIsobars({ seed }) {
  const step = 12, g = SIZE / step, current = flow(seed + 4, { cells: 2.2, bend: 0.8, turns: 1, carry: 0, stir: 0.1, step, detail: 0.12 });
  const levels = Array.from({ length: 11 }, (_, i) => 0.06 + i * 0.088);
  return (ctx, t, C) => {
    ground(ctx, C);
    const at = current(t), v = new Float32Array((g + 1) ** 2), hues = rampOf(C);
    for (let y = 0; y <= g; y++) for (let x = 0; x <= g; x++) v[y * (g + 1) + x] = at(x * step, y * step);
    ctx.lineCap = ctx.lineJoin = 'round';
    levels.forEach((lv, li) => {
      ctx.beginPath();
      for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) {
        const i = y * (g + 1) + x, a = v[i], b = v[i + 1], c = v[i + g + 2], d = v[i + g + 1];
        const cs = (a > lv) | ((b > lv) << 1) | ((c > lv) << 2) | ((d > lv) << 3);
        if (cs === 0 || cs === 15) continue;
        const X = x * step, Y = y * step;
        const N = [X + (step * (lv - a)) / (b - a), Y], E = [X + step, Y + (step * (lv - b)) / (c - b)], S = [X + (step * (lv - d)) / (c - d), Y + step], W = [X, Y + (step * (lv - a)) / (d - a)];
        const seg = (p, q) => { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
        if (cs === 1 || cs === 14) seg(W, N); else if (cs === 2 || cs === 13) seg(N, E); else if (cs === 3 || cs === 12) seg(W, E); else if (cs === 4 || cs === 11) seg(E, S);
        else if (cs === 6 || cs === 9) seg(N, S); else if (cs === 7 || cs === 8) seg(W, S); else if (cs === 5) { seg(W, S); seg(N, E); } else { seg(W, N); seg(E, S); }
      }
      ctx.strokeStyle = li === 5 ? C.accent : hues[Math.floor((0.34 + 0.6 * (li / levels.length)) * (hues.length - 1))];
      ctx.lineWidth = li === 5 ? 6 : 4; ctx.stroke();
    });
  };
}

// rings around the window, each one of the phrase's values said over and over, turning against its neighbors. Every pixel
// looks its color up in a printed strip of its ring: drawing a thousand turned digits a frame is slow in some browsers
function moveDial({ seed, nums }) {
  const rnd = seeded(seed + 109), first = Math.floor(rnd() * 4), GAP = 43, IN = 268, Q = 4, rings = [];   // Q: strip pixels to one of the card's
  for (let r = IN, k = 0; r < 790; r += GAP, k++) {
    const unit = [...String(nums[k % nums.length]), '·'], m = Math.max(3, Math.floor((TAU * r) / (unit.length * 21)));   // said m times around
    rings.push({ r, unit, m, wide: Math.round((TAU * r * Q) / m), way: k % 2 ? 1 : -1, laps: 1 + Math.floor(rnd() * 3), at: rnd(), tone: [0, 1, 0, 2][(k + first) % 4] });
  }
  const W = Math.max(...rings.map((q) => q.wide)), H = rings.length * GAP * Q, NONE = 255;
  const ring = new Uint8Array(SIZE * SIZE).fill(NONE), row = new Int32Array(SIZE * SIZE), along = new Uint16Array(SIZE * SIZE);
  for (let y = 0, i = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i++) {
    const dx = x + 0.5 - SIZE / 2, dy = y + 0.5 - SIZE / 2, far = Math.hypot(dx, dy), k = Math.floor((far - IN + GAP / 2) / GAP);
    if (k < 0) continue;   // under the window
    ring[i] = k; row[i] = (k * GAP * Q + Math.min(GAP * Q - 1, Math.floor((rings[k].r + GAP / 2 - far) * Q))) * W;
    along[i] = Math.floor(fract((Math.atan2(dy, dx) * rings[k].m) / TAU) * rings[k].wide);
  }
  let of = null, ink = null, img = null, px = null;
  const print = (C) => {   // at half the strips' size, then enlarged: that softens the edges, so the digits turn smoothly
    const [a, b] = [2, 1].map((d) => { const c = document.createElement('canvas'); c.width = Math.ceil(W / d); c.height = H / d; return c; }), s = a.getContext('2d'), z = b.getContext('2d');
    s.fillStyle = C.bg; s.fillRect(0, 0, a.width, a.height);
    s.font = `600 54px ${MONO}`; s.textAlign = 'center'; s.textBaseline = 'middle';
    rings.forEach(({ unit, wide, tone }, k) => unit.forEach((ch, j) => { s.fillStyle = ch === '·' ? C.accent : [C.signal, C.fill, C.deep][tone]; s.fillText(ch, ((j + 0.5) * wide) / unit.length / 2, (k + 0.5) * GAP * 2); }));
    z.drawImage(a, 0, 0, a.width * 2, H);
    ink = new Uint32Array(z.getImageData(0, 0, W, H).data.buffer);
    of = C;
  };
  return (ctx, t, C) => {
    if (of !== C) print(C);
    if (!img) { img = ctx.createImageData(SIZE, SIZE); px = new Uint32Array(img.data.buffer); }
    const run = rings.map(({ wide, way, laps, at }) => Math.floor(fract(at - way * laps * t) * wide)), wide = rings.map((q) => q.wide), back = ink[0];
    for (let i = 0; i < px.length; i++) {
      const k = ring[i];
      if (k === NONE) { px[i] = back; continue; }
      const u = along[i] + run[k];
      px[i] = ink[row[i] + (u >= wide[k] ? u - wide[k] : u)];
    }
    ctx.putImageData(img, 0, 0);
  };
}

// a month of moons: each one waxes and wanes, a little after the one beside it
function moveMoons({ seed }) {
  const step = 54, n = SIZE / step, R = 19, rnd = seeded(seed + 127), a = rnd() * TAU, long = 760 + rnd() * 420, bow = 0.25 + rnd() * 0.5, side = rnd() * SIZE;
  return (ctx, t, C) => {
    ground(ctx, C);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const px = (x + 0.5) * step, py = (y + 0.5) * step;
      const p = fract(t - (px * Math.cos(a) + py * Math.sin(a)) / long - bow * Math.sin((px * Math.sin(a) - py * Math.cos(a) + side) / 330) * 0.5), k = Math.cos(TAU * p);   // 0 new, ½ full
      ctx.fillStyle = C.dark; ctx.beginPath(); ctx.arc(px, py, R, 0, TAU); ctx.fill();
      ctx.fillStyle = Math.abs(p - 0.5) < 0.045 ? C.accent : p < 0.5 ? C.signal : C.fill;
      ctx.beginPath();
      if (p < 0.5) { ctx.arc(px, py, R, -Math.PI / 2, Math.PI / 2); ctx.ellipse(px, py, Math.abs(k) * R, R, 0, Math.PI / 2, -Math.PI / 2, k > 0); }
      else { ctx.arc(px, py, R, Math.PI / 2, -Math.PI / 2); ctx.ellipse(px, py, Math.abs(k) * R, R, 0, -Math.PI / 2, Math.PI / 2, k > 0); }
      ctx.fill();
    }
  };
}

// the phrase on a departure board: a wave passes, each letter turns over into its AQ number, and the next one turns it back
function moveFlip({ seed, text }) {
  const n = SIZE / CELL, rnd = seeded(seed + 113), said = [...String(text).toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim()];
  const line = said.length ? [...said, ' ', ' '] : ['0', ' '], shift = 3 + Math.floor(rnd() * 5), dir = pick([[1, 1], [-1, 1], [1, 0.35], [-1, 0.35]], rnd());
  const cells = Array.from({ length: n * n }, (_, i) => {
    const x = i % n, y = Math.floor(i / n), ch = line[mod(x + y * shift, line.length)];
    return { ch: ch.toUpperCase(), num: ch === ' ' ? '' : String(parseInt(ch, 36)), at: ((dir[0] > 0 ? x : n - 1 - x) * Math.abs(dir[0]) + y * dir[1]) / (n * (1 + dir[1])) * 0.46 + rnd() * 0.025 };
  });
  return (ctx, t, C) => {
    ground(ctx, C);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    cells.forEach((q, i) => {
      const x = (i % n) * CELL, y = Math.floor(i / n) * CELL;
      if (!q.num) return;
      const D = 0.045, a = fract(t - q.at), side = a < 0.5 ? 1 : 0, k = clamp((a % 0.5) / D);   // two turns a loop: to its number, and back
      const squash = Math.abs(Math.cos(Math.PI * k)), num = k < 0.5 ? !side : side, busy = k < 1;
      ctx.fillStyle = C.line; ctx.globalAlpha = 0.6; ctx.fillRect(x + 2, y + 2, CELL - 4, CELL - 4); ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, Math.max(0.05, squash), x + CELL / 2, y + CELL / 2 + 1);
      ctx.font = `${num ? 650 : 500} ${num ? 21 : 23}px ${MONO}`; ctx.fillStyle = busy ? C.accent : num ? C.signal : C.fill;
      ctx.fillText(num ? q.num : q.ch, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    });
  };
}

const MOVE = { field: moveField, sonar: moveSonar, benday: moveBenday, whorl: moveWhorl, slice: moveSlice, atlas: moveAtlas, rain: moveRain, mosaic: moveMosaic,
  flare: moveFlare, quilt: moveQuilt, split: moveSplit, sparks: moveSparks, isobars: moveIsobars, moons: moveMoons, dial: moveDial, flip: moveFlip };
export const MOVES = Object.keys(MOVE).map((k) => [k, k[0].toUpperCase() + k.slice(1)]);

/** A pattern made ready for one phrase: call it with a canvas, a moment of the loop (0…1) and a colorway */
export const makeMove = (kind, phrase) => MOVE[kind](phrase);
