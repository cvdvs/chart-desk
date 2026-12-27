// ============================================================
// Sky — the planetarium page (#/sky). The sky over a place at a
// moment: stars, constellations, the Milky Way, the Sun, Moon and
// planets, Rahu and Ketu, the ecliptic with the zodiac in either
// system (sidereal Lahiri, tropical, or both) and the 27 nakshatras
// with their junction stars. Drag to look around, wheel or pinch to
// zoom, tap a body or a star for its details. Opens on now, over
// home: Ujjain, until "Make this my home" in the place panel keeps
// another place on this device.
//
// The drawing runs here, on astronomy-engine in the browser (the
// library the engines run on, so a planet's longitude here is the
// engine's own). From /api/sky?at= come the ayanamsa and the mean
// node, read for the moment on screen and carried forward at their
// steady rates while time runs (a time-lapse never floods the server),
// and each graha's stay in its sign and its stations for the panel.
//
// The star catalog (ui/sky/*.json) is built by scripts/build-sky-data.mjs
// from d3-celestial (BSD-3-Clause). Without it the page still draws
// the bodies and the zodiac, and says the catalog is missing.
//
// The constellation figures (ui/sky/figures.json, figures/*.webp) are
// glass-like pictures made for this project with an image generator,
// each pinned to its stars (figures.json says how). They lie faint over
// the sky; the one under the pointer brightens, and a click glides the
// view to it (on a touch screen: one tap shows it, a second goes there).
//
// Each sign's stretch of the zodiac band carries a soft tint of its own
// (SIGN_TINTS), following the zodiac picked in the toolbar. Zoomed in,
// the nakshatras' padas step the tints from firm to light, and get
// their edges and numbers along the band's south side.
// ============================================================
import {
  skyMath, D2R, R2D, unit, rotate, sphere, altAz, horVec, camera, project, unproject, aimAt,
  AYANAMSA_RATE, NODE_RATE, SIDEREAL_DAY,
} from './sky-math.js';

// Home: where the sky opens, and what the place panel's Home button goes back to. Until someone keeps
// a place of their own it is Ujjain, the city old Indian astronomy measured longitude from.
const UJJAIN = { name: 'Ujjain', lat: 23.18, lon: 75.78, tz: 'Asia/Kolkata' };
/** The home kept on this device; Ujjain when there is none, or when what was kept can't be used. */
export function homeFrom(kept) {
  const { name, lat, lon, tz } = kept ?? {};
  const within = (x, most) => Number.isFinite(x) && Math.abs(x) <= most;
  if (typeof name !== 'string' || !name || !within(lat, 90) || !within(lon, 180) || !tz) return UJJAIN;
  try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); } catch { return UJJAIN; }   // a time zone this browser doesn't know
  return { name, lat, lon, tz };
}
// the engine's spelling (lib/engine NAKSHATRAS; the suite checks they match)
export const NAKSHATRAS = ['Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu', 'Pushya', 'Ashlesha',
  'Magha', 'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha', 'Mula',
  'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha', 'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'];
// Each step: how far ‹ and › move the clock, and Play's pace at 1× (clock time a second). Up to
// an hour the sky turns as it does. From a day up Play shows the sky at one time of day (see play()), and
// the pace suits what moves at that scale: the Moon about a nakshatra a second on days, and a
// sign in about four seconds for the Sun on weeks, Mars on months, Jupiter on years.
const DAY_MS = 86400e3, MONTH_MS = 30.436875 * DAY_MS, YEAR_MS = 365.2425 * DAY_MS;
export const STEPS = [['1m', '1 min', 60e3, 60e3, 'minute'], ['10m', '10 min', 600e3, 600e3, 'minute'],
  ['1h', '1 hour', 3600e3, 3600e3, 'hour'], ['1d', '1 day', DAY_MS, DAY_MS, 'day'], ['1w', '1 week', 7 * DAY_MS, 7 * DAY_MS, 'week'],
  ['1mo', '1 month', 'month', MONTH_MS / 2, 'month'], ['1y', '1 year', 'year', YEAR_MS / 4, 'year']];
export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8];
// From a day up Play shows the sky at one time of day (see play()). On these steps it is the same clock time each
// day, so the stars turn with the seasons, about a degree a day. On years, and at speeds where that turn would take
// the sky round in under DRIFT_TURN seconds (a blur), it is the same star time, and the stars stand still.
export const DRIFT_STEPS = new Set(['1d', '1w', '1mo']);
const DRIFT_TURN = 10;
const SEASON_TURN = 2 * Math.PI / SIDEREAL_DAY - 2 * Math.PI / DAY_MS;   // the stars' turn with the seasons, radians a clock ms
/** Whether Play on this step and speed turns the stars with the seasons (else they stand still). */
export const drifts = (key, speed) => DRIFT_STEPS.has(key)
  && SEASON_TURN * (STEPS.find(([k]) => k === key) ?? STEPS[2])[3] * speed * DRIFT_TURN <= 2 * Math.PI;
/** The moment whose turn of the sky Play shows at `ms`, drifting from `from`: the same clock time each whole day,
 *  and between days the turn goes on at the seasons' pace (a sidereal day on or back is the same sky). */
export const driftTurn = (ms, from) => { const x = (ms - from) / DAY_MS; return ms + (Math.round(x) - x) * SIDEREAL_DAY; };
const speedLabel = (x) => (x === 0.25 ? '¼×' : x === 0.5 ? '½×' : `${x}×`);
/** One step on or back. A day, week, month or year keeps the clock time, and a month too short for the day ends on its last. */
export function stepFrom(ms, key, dir) {
  const s = STEPS.find(([k]) => k === key)?.[2] ?? 3600e3, d = new Date(ms);
  if (s === 'month' || s === 'year') {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + dir * (s === 'year' ? 12 : 1));
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  } else if (s >= DAY_MS) d.setDate(d.getDate() + dir * s / DAY_MS);
  else d.setTime(ms + dir * s);
  return +d;
}
/** Play's pace in words: "1 day a second", "20 minutes a second", "1 year every 4 seconds". */
export function paceWords(key, speed) {
  const [, , len, pace, unit] = STEPS.find(([k]) => k === key) ?? STEPS[2];
  const step = len === 'month' ? MONTH_MS : len === 'year' ? YEAR_MS : len;
  const n = key === '10m' ? 10 : 1;                     // units in one step
  const perSecond = (pace / step) * speed;              // steps a second: a power of two
  const many = (k) => `${k} ${unit}${k === 1 ? '' : 's'}`;
  return perSecond >= 1 ? `${many(n * perSecond)} a second` : `${many(n)} every ${1 / perSecond} seconds`;
}
// Play draws only as often as its motion shows: about half a pixel a frame for whatever moves
// fastest on screen, from 8 to 30 frames a second (radians a clock ms, clock ms a second, px a radian)
export const playFps = (turn, pace, px) => clamp(turn * pace * px / 0.5, 8, 30);
// where Play goes round to at the end of the desk's years: where it began, or far enough back for a half-minute's run
export const loopStart = (from, pace) => clamp(Math.min(from, LAST - 30 * pace), FIRST, LAST);
/** Room for labels on a W×H picture, in 4px cells: fits(x, y, w, h, slack, peek) takes a box's room if it is free.
 *  `slack`: the box is checked that far inside its edges (it still takes its whole room), and may run past the
 *  picture's edge: a label already there slides off with its point rather than jump to its other side. Infinity
 *  takes the room whatever is in it. `peek`: only says whether the room is free, and takes nothing. */
export function labelGrid(W, H) {
  const cell = 4, cols = Math.ceil(W / cell) + 1, rows = Math.ceil(H / cell) + 1;
  const used = new Uint8Array(cols * rows);
  return (x, y, w, hgt, slack = 0, peek = false) => {
    let c0 = Math.floor(x / cell), c1 = Math.floor((x + w) / cell), r0 = Math.floor(y / cell), r1 = Math.floor((y + hgt) / cell);
    if (c0 < 0 || r0 < 0 || c1 >= cols || r1 >= rows) {
      if (slack <= 0) return false;
      c0 = Math.max(c0, 0); r0 = Math.max(r0, 0); c1 = Math.min(c1, cols - 1); r1 = Math.min(r1, rows - 1);
      if (c0 > c1 || r0 > r1) return true;             // wholly off the picture: gone that way, not back on the other side
    }
    const a0 = Math.max(0, Math.floor((x + slack) / cell)), a1 = Math.min(cols - 1, Math.floor((x + w - slack) / cell));
    const b0 = Math.max(0, Math.floor((y + slack) / cell)), b1 = Math.min(rows - 1, Math.floor((y + hgt - slack) / cell));
    for (let r = b0; r <= b1; r++) for (let c = a0; c <= a1; c++) if (used[r * cols + c]) return false;
    if (!peek) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) used[r * cols + c] = 1;
    return true;
  };
}
export const HOLD_MS = 300;      // in Play a name waits this long before it moves (chooseSpot)
/** Which of its n spots a label takes this frame, in the order it likes them. room(j, slack, peek) is labelGrid's fits
 *  for spot j, and `was` what this gave the label on the last frame. A label keeps its spot until another truly
 *  covers it (a cell's slack) and goes back to one it likes better once that is free, else takes the first free one.
 *  With `hold` (Play) a move waits until its reason has lasted HOLD_MS: a name the Moon races past holds its place,
 *  drawn over for that moment, and one covered longer still moves (a cover back within the moment counts from when
 *  it began); a name aside goes back once its better spot has stayed free as long. { k: -1 } where there is no room. */
export function chooseSpot(n, room, was, now, hold) {
  if (was && was.k < n) {
    const { k } = was;
    let better = false;
    for (let j = 0; j < k && !better; j++) better = room(j, 0, true);
    const covered = !room(k, 4, true);
    if (!hold) {
      if (!better && !covered) { room(k, 4); return { k }; }
    } else {
      const lately = was.seen !== undefined && now - was.seen < HOLD_MS;   // covered a moment ago
      const cover = lately ? was.cover : covered ? now : undefined, seen = covered ? now : lately ? was.seen : undefined;
      const free = better ? was.free ?? now : undefined;
      if ((!covered || now - cover < HOLD_MS) && (!better || now - free < HOLD_MS)) {
        room(k, Infinity);
        return { k, cover, seen, free };
      }
    }
  }
  for (let j = 0; j < n; j++) if (room(j, 0)) return { k: j };
  return { k: -1 };
}
/** The planets' mean motion, degrees a day: in a fast Play the quickest are drawn faint, unnamed. */
const MOTION = { Moon: 13.18, Sun: 0.986, Mercury: 1.4, Venus: 1.2, Mars: 0.524, Jupiter: 0.083, Saturn: 0.034, Uranus: 0.012, Neptune: 0.006, Pluto: 0.004 };
const TOO_FAST = 150;                           // degrees a second: past this a body is a blur, not something to follow
const STAR_LIMIT = { bright: 3.5, normal: 5, all: 6.5 };
const TOGGLES = [
  ['lines', 'Constellation lines', true], ['figures', 'Constellation figures', true], ['cnames', 'Constellation names', true], ['snames', 'Star names', true],
  ['milky', 'Milky Way', true], ['deep', 'Pleiades and Andromeda', true], ['planets', 'Planets', true], ['outer', 'Uranus, Neptune, Pluto', false],
  ['nodes', 'Rahu and Ketu', true], ['ecliptic', 'Ecliptic', true], ['tints', 'Sign colors', true], ['nak', 'Nakshatras', true],
  ['equator', 'Celestial equator', false], ['grid', 'Altitude grid', false], ['ground', 'Ground', true],
  ['air', 'Daylight', true],
];
const KEY = { Sun: 'sun', Moon: 'moon', Mercury: 'mercury', Venus: 'venus', Mars: 'mars', Jupiter: 'jupiter',
  Saturn: 'saturn', Uranus: 'uranus', Neptune: 'neptune', Pluto: 'pluto' };
const OUTER = new Set(['Uranus', 'Neptune', 'Pluto']);
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const NAK = 360 / 27;
const FIRST = Date.UTC(1800, 0, 1), LAST = Date.UTC(2400, 0, 1) - 60e3;
const TAU = Math.PI * 2;
const TWINKLE_MAG = 4.2;                        // stars this bright twinkle at Now; fainter ones hold still
const GLINT_MS = 80;                            // the twinkle's step, about 12 a second: it changes slowly, so that is smooth
// The Pleiades (M45, Krittika's stars) sparkle in a blue haze, every one whatever the star setting, and the
// Andromeda Galaxy (M31) shows as a long soft glow at its size and tilt: all drawn here, no pictures.
// Alcyone, Atlas, Electra, Maia, Merope, Taygeta, Pleione, Celaeno, Asterope (Hipparcos numbers):
export const PLEIADES = [17702, 17847, 17499, 17573, 17608, 17531, 17851, 17489, 17579];
const PLEIADES_AT = [56.75, 24.12, 2.2];        // the cluster's middle (RA, Dec) and its halo's reach, degrees
// its haze, where the stars' light catches the dust about them: [RA, Dec, reach°, strength], Merope's the brightest
const PLEIADES_HAZE = [[56.58, 23.88, 0.5, 0.38], [56.47, 24.33, 0.36, 0.26], [56.85, 24.07, 0.4, 0.22], [56.24, 24.12, 0.32, 0.19], [56.32, 24.45, 0.26, 0.16]];
export const M31 = [10.6847, 41.269, 1.6, 0.5, 35];   // RA, Dec, half its length and width, its tilt from north through east (degrees)
// and its two small companions, M32 and M110: [RA, Dec, half-axes°, tilt°, strength]
const M31_KIN = [[10.674, 40.865, 0.075, 0.06, 170, 0.5], [10.092, 41.685, 0.19, 0.1, 170, 0.3]];
const FIG_ALPHA = 0.17, FIG_ALPHA_ON = 0.5;     // a constellation figure at rest, and under the pointer or picked
const FIG_FILL = 0.8;                           // a figure gone to fills this much of the shorter side
const GLIDE_MS = 650;                           // the glide to a figure (Reduce Motion: a jump)
const BAND = 9;                                 // the zodiac band's half-width, degrees of ecliptic latitude
const PADA = NAK / 4;                           // 3°20′, a quarter of a nakshatra
const TINT_ALPHA = 0.18;                        // a sign's tint along the ecliptic, times its strength below
const TINT_FADE = [[0, 0], [0.15, 0.2], [0.32, 0.68], [0.5, 1], [0.68, 0.68], [0.85, 0.2], [1, 0]];   // across the band
const PADA_STEP = [1, 0.78, 0.6, 0.44];         // zoomed in, a nakshatra's four padas: firm to light
const PADA_FOV = [80, 50];                      // the padas fade in between these fields of view
const PADA_NUM_FOV = 36;                        // and are numbered below this one
// each sign's tint, Aries to Pisces: [color, strength]. Aries red, Taurus green, Gemini a bright yellow, Cancer
// a soft light blue, Leo orange, Virgo brown, Libra white, Scorpio reddish brown, Sagittarius an orange-red near
// Aries, Capricorn a dark brown near black, Aquarius an icy bright blue (well apart from Cancer's), Pisces a deep
// purple. The strengths even them out on the night sky: dark colors need more.
export const SIGN_TINTS = [['#ff5547', 1], ['#4fcf7a', 1], ['#ffd83a', 1.5], ['#9fb8f5', 1.25], ['#ff8a1f', 1.1], ['#a0663a', 1.6],
  ['#f4f0e6', 0.95], ['#b75a3a', 1.3], ['#ff6233', 1], ['#3b2416', 2.6], ['#a0eeff', 1.35], ['#6a2fc8', 1.5]];

// ————— loading: the library once per app session, the catalog once —————
let astro = null;
function loadAstronomy() {
  if (astro) return Promise.resolve(astro);
  if (window.Astronomy) return Promise.resolve((astro = window.Astronomy));
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = '/vendor/astronomy.browser.min.js';
    s.onload = () => (window.Astronomy ? ok((astro = window.Astronomy)) : no(new Error('The astronomy library loaded but did not start.')));
    s.onerror = () => no(new Error('Could not load the astronomy library (/vendor/astronomy.browser.min.js).'));
    document.head.append(s);
  });
}

let catalog;   // undefined: not tried yet · null: not installed · else the prepared data
let catalogLoad = null;
function loadCatalog() {
  catalogLoad ??= (async () => {
    const get = async (f) => {
      const r = await fetch(`/sky/${f}`);
      if (!r.ok) throw new Error(`${f}: ${r.status}`);
      return r.json();
    };
    try {
      const [stars, lines, names, milky] = await Promise.all(
        [get('stars.json'), get('lines.json'), get('names.json'), get('milkyway.json').catch(() => null)]);
      catalog = prepare(stars, lines, names, milky);
    } catch {
      catalog = null;
    }
    return catalog;
  })();
  return catalogLoad;
}

// ————— the constellation figures: the list once, each picture the first time it comes into view —————
let figures;   // undefined: not tried yet · null: none installed · else the prepared list
let figuresLoad = null;
let figureWake = null;   // the mounted page's redraw, for a picture that has just arrived
let carry = null;        // Play left running when the page closed: the next visit carries on from it
let leave = null;        // lets go of the last visit's page
function loadFigures() {
  figuresLoad ??= (async () => {
    try {
      const r = await fetch('/sky/figures.json');
      if (!r.ok) throw new Error(String(r.status));
      figures = (await r.json()).figures.filter((f) => f.map && f.center && f.size).map(prepFigure);
    } catch {
      figures = null;
    }
    return figures;
  })();
  return figuresLoad;
}

const FIG_GRID = 4;      // the picture is laid on the screen through a 4 × 4 grid of its points
const FIG_HIT = 40;      // how solid (0–255) the figure must be under the pointer to count as on it
/** One entry of figures.json → its points on the sky, ready to lay on the screen. */
function prepFigure(f) {
  const [w, h] = f.size;
  const ra = f.center[0] * D2R, dec = f.center[1] * D2R;
  const c = unit(f.center[0], f.center[1]);
  const east = [-Math.sin(ra), Math.cos(ra), 0];
  const north = [-Math.sin(dec) * Math.cos(ra), -Math.sin(dec) * Math.sin(ra), Math.cos(dec)];
  const [a, b, c0, d, e, f0] = f.map;
  // a spot on the picture (x, y from 0 to 1, from its top left) → its direction on the sky (J2000)
  const sky = (x, y, out = new Float64Array(3)) => {
    const E = a * x + b * y + c0, N = d * x + e * y + f0;
    for (let i = 0; i < 3; i++) out[i] = c[i] + E * east[i] + N * north[i];
    const k = Math.hypot(out[0], out[1], out[2]);
    for (let i = 0; i < 3; i++) out[i] /= k;
    return out;
  };
  // The grid, and once for all frames the least-squares step that turns wherever its points
  // land on the screen into the one affine transform that lays the picture there best.
  const G = FIG_GRID, n = G * G, grid = new Float64Array(n * 3), px = new Float64Array(n), py = new Float64Array(n);
  let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0;
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const k = j * G + i;
      grid.set(sky(i / (G - 1), j / (G - 1)), k * 3);
      px[k] = (i / (G - 1)) * w; py[k] = (j / (G - 1)) * h;
      sxx += px[k] * px[k]; sxy += px[k] * py[k]; syy += py[k] * py[k]; sx += px[k]; sy += py[k];
    }
  }
  const inv = invert3([sxx, sxy, sx, sxy, syy, sy, sx, sy, n]);
  const pinv = new Float64Array(3 * n);   // (AᵀA)⁻¹Aᵀ, A's rows being [x, y, 1]
  for (let r = 0; r < 3; r++) for (let k = 0; k < n; k++) pinv[r * n + k] = inv[r * 3] * px[k] + inv[r * 3 + 1] * py[k] + inv[r * 3 + 2];
  return { abbr: f.abbr, file: f.file, w, h, sky, grid, pinv, img: null, state: 0, mask: null, mw: 0, mh: 0, mid: null, reach: 0 };
}
function invert3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det,
    B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
    C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}
/** Fetch a figure's picture; when it is in, read its outline and wake the page. */
function loadPicture(f) {
  f.state = 1;
  const img = new Image();
  img.decoding = 'async';
  img.src = `/sky/figures/${f.file}`;
  img.decode().then(() => {
    f.img = img;
    readOutline(f);
    f.state = 2;
    figureWake?.();
  }, () => { f.state = -1; });
}
/**
 * A small map of where the figure is solid (for pointing at it, a little wider than the
 * figure so a thin limb is easy to reach), its visual middle and how far it reaches from
 * there (for the glide to it).
 */
function readOutline(f) {
  const s = 64 / Math.max(f.w, f.h);
  const mw = Math.max(1, Math.round(f.w * s)), mh = Math.max(1, Math.round(f.h * s));
  const cv = document.createElement('canvas');
  cv.width = mw; cv.height = mh;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(f.img, 0, 0, mw, mh);
  const px = cx.getImageData(0, 0, mw, mh).data;
  const solid = new Uint8Array(mw * mh);
  for (let i = 0; i < solid.length; i++) solid[i] = px[i * 4 + 3];
  const mask = new Uint8Array(mw * mh);
  let sx = 0, sy = 0, sw = 0;
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < mw && yy < mh && solid[yy * mw + xx] > m) m = solid[yy * mw + xx];
        }
      }
      mask[y * mw + x] = m;
      const a = solid[y * mw + x];
      if (a > 30) { sx += a * (x + 0.5); sy += a * (y + 0.5); sw += a; }
    }
  }
  const mid = sw ? f.sky(sx / sw / mw, sy / sw / mh) : f.sky(0.5, 0.5);
  let reach = 0;
  const t = new Float64Array(3);
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      if (solid[y * mw + x] <= 30) continue;
      f.sky((x + 0.5) / mw, (y + 0.5) / mh, t);
      reach = Math.max(reach, Math.acos(Math.max(-1, Math.min(1, t[0] * mid[0] + t[1] * mid[1] + t[2] * mid[2]))));
    }
  }
  Object.assign(f, { mask, mw, mh, mid, reach: reach || 0.2 });
}

// ————— the planets as small globes —————
// Each lit from the Sun's side and darker toward its edge. Mercury, Venus and Mars show their
// phase; Jupiter's and Saturn's belts lie across their poles, and Saturn's rings are drawn at
// the tilt they have at that moment (edge-on in 2025, opening again since).
const GLOBE = {   // lit: its color in sunlight · limb: at its edge · bands: [latitude from, to, color] · flat: its flattening
  Mercury: { lit: [206, 198, 188], limb: [104, 98, 92] },
  Venus: { lit: [252, 245, 224], limb: [204, 184, 136] },
  Mars: { lit: [238, 138, 90], limb: [140, 62, 36] },
  Jupiter: { lit: [242, 230, 208], limb: [150, 122, 94], flat: 0.065, pole: [268.057, 64.495],
    bands: [[45, 90, 'rgba(120,104,90,.5)'], [24, 31, 'rgba(160,118,82,.55)'], [7, 18, 'rgba(156,98,58,.85)'],
      [-20, -7, 'rgba(156,98,58,.85)'], [-33, -27, 'rgba(160,118,82,.55)'], [-90, -45, 'rgba(120,104,90,.5)']] },
  Saturn: { lit: [238, 222, 178], limb: [160, 132, 86], flat: 0.098, pole: [40.589, 83.537],
    bands: [[55, 90, 'rgba(150,140,110,.45)'], [16, 28, 'rgba(196,156,96,.5)'], [-28, -16, 'rgba(196,156,96,.5)'], [-90, -55, 'rgba(150,140,110,.45)']] },
  Uranus: { lit: [204, 238, 238], limb: [112, 172, 184] },
  Neptune: { lit: [132, 166, 240], limb: [50, 80, 172] },
  Pluto: { lit: [216, 198, 172], limb: [128, 110, 90] },
};
// Saturn's rings from the inside out, by distance over the outer edge (2.27 of Saturn's radius):
// the faint C ring, the bright B ring, the Cassini division, the A ring
const RING_STOPS = [[0, 'rgba(0,0,0,0)'], [0.545, 'rgba(0,0,0,0)'], [0.546, 'rgba(196,182,148,.35)'], [0.672, 'rgba(196,182,148,.45)'],
  [0.673, 'rgba(238,224,188,.95)'], [0.855, 'rgba(228,212,172,.95)'], [0.86, 'rgba(60,54,44,.3)'], [0.89, 'rgba(60,54,44,.3)'],
  [0.895, 'rgba(216,200,160,.88)'], [1, 'rgba(206,190,150,.8)']];

// B−V to a gentle tint: blue-white for hot stars, amber for cool ones
const BV = [[-0.3, [170, 191, 255]], [0, [214, 224, 255]], [0.4, [248, 247, 255]], [0.8, [255, 236, 210]], [1.3, [255, 210, 160]], [2, [255, 182, 120]]];
function bvColor(bv) {
  const x = Number.isFinite(bv) ? Math.max(-0.3, Math.min(2, bv)) : 0.6;
  let i = 0;
  while (i < BV.length - 2 && x > BV[i + 1][0]) i++;
  const [x0, c0] = BV[i], [x1, c1] = BV[i + 1];
  const t = (x - x0) / (x1 - x0);
  return `rgb(${c0.map((c, k) => Math.round(c + (c1[k] - c) * t)).join(',')})`;
}

/** Catalog JSON → unit vectors (J2000) ready to rotate each frame. */
function prepare(stars, lines, names, milky) {
  const list = stars.stars;   // [hip, raDeg, decDeg, mag, bv], brightest first
  const n = list.length;
  const vec = new Float64Array(n * 3), mag = new Float32Array(n), color = new Array(n), hip = new Int32Array(n);
  const tmp = new Float64Array(3);
  list.forEach(([id, ra, dec, m, bv], i) => {
    unit(ra, dec, tmp);
    vec.set(tmp, i * 3);
    mag[i] = m; color[i] = bvColor(bv); hip[i] = id;
  });
  const index = new Map();
  for (let i = 0; i < n; i++) index.set(hip[i], i);
  const flat = (pts) => {
    const out = new Float64Array(pts.length / 2 * 3);
    for (let i = 0; i < pts.length; i += 2) { unit(pts[i], pts[i + 1], tmp); out.set(tmp, i / 2 * 3); }
    return out;
  };
  const starNames = new Map(), starDesig = new Map();
  for (const [k, [nm, ds]] of Object.entries(names.stars)) {
    if (nm) starNames.set(Number(k), nm);
    if (ds) starDesig.set(Number(k), ds);
  }
  let mw = null;
  if (milky?.frame === 'galactic') {
    const bin = atob(milky.data);
    const grid = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) grid[i] = bin.charCodeAt(i);
    mw = { w: milky.w, h: milky.h, grid };
  }
  return {
    n, vec, mag, color, hip, index, starNames, starDesig, mw,
    source: stars.source ?? '',
    limit: stars.limit ?? null,
    lines: Object.entries(lines.lines).map(([abbr, runs]) => ({ abbr, runs: runs.map(flat) })),
    cons: names.constellations.map(([abbr, name, ra, dec]) => ({ abbr, name, v: unit(ra, dec) })),
    yogatara: new Map(Object.entries(names.yogatara ?? {}).map(([nak, id]) => [Number(id), nak])),
  };
}

// ————— small helpers —————
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap180 = (x) => ((x % 360) + 540) % 360 - 180;
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const lighten = (s, t = 0.45) => mix(hex(s), [255, 255, 255], t);
const norm360 = (x) => ((x % 360) + 360) % 360;
const TINTS = SIGN_TINTS.map(([c, w]) => [hex(c), w]);
// the sky's color by the Sun's altitude: [Sun altitude, zenith, horizon]
const SKY = [
  [-90, [5, 8, 15], [12, 19, 34]], [-18, [5, 8, 15], [12, 19, 34]], [-12, [11, 20, 40], [27, 38, 64]],
  [-6, [24, 40, 72], [72, 78, 104]], [0, [38, 66, 112], [198, 140, 104]], [8, [36, 80, 138], [111, 156, 204]],
  [90, [36, 80, 138], [111, 156, 204]],
];
function skyColors(sunAlt) {
  let i = 0;
  while (i < SKY.length - 2 && sunAlt > SKY[i + 1][0]) i++;
  const [a0, z0, h0] = SKY[i], [a1, z1, h1] = SKY[i + 1];
  const t = clamp((sunAlt - a0) / (a1 - a0), 0, 1);
  return { zenith: mix(z0, z1, t), horizon: mix(h0, h1, t) };
}
// A star's own twinkle, the same each time it is drawn (seeded by its catalog number): a slow
// swell of 3 to 8 seconds with a quicker ripple on it. Low stars shine through more air, so they
// twinkle more; near the zenith it is barely there.
const unitHash = (n) => {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const twinkler = (id, x, y, r, a, c, z) => ({
  x, y, r, a, c,
  p1: TAU * unitHash(id), f1: TAU * (0.12 + 0.2 * unitHash(id + 7919)),
  p2: TAU * unitHash(id + 104729), f2: TAU * (0.4 + 0.4 * unitHash(id + 1299709)),
  amp: 0.12 + 0.18 * (1 - clamp(z, 0, 1)),     // z is the sine of its altitude
});
const nakOf = (sid) => {
  const L = ((sid % 360) + 360) % 360;
  const i = Math.floor(L / NAK);
  return { name: NAKSHATRAS[i], pada: Math.floor((L - i * NAK) / (NAK / 4)) + 1 };
};
const compassOf = (az) => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(az / 22.5) % 16];
const DEV_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const dayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const dayOf = (ms) => dayFmt.format(ms);
const clockOf = (ms, tz) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', ...(tz ? { timeZone: tz } : {}) }).format(ms);
const dateOf = (ms, tz) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', ...(tz ? { timeZone: tz } : {}) }).format(ms);

/**
 * Mount the page into `main`. `ctx` carries the desk's helpers (h, api,
 * store, toast…) and its colors, so the sky speaks the desk's language.
 */
export async function mountSky(main, ctx) {
  const { h, api, store, toast, SIGN_LIST, SIGN_GLYPHS, signColor, PLANET_COLOR, PLANET_GLYPH, PLANET_LABELS, SYMBOL_FONT, placeLabel, dms } = ctx;
  const SANS = getComputedStyle(document.documentElement).getPropertyValue('--sans').trim() || 'sans-serif';
  const fmtSign = (lon) => {
    const L = ((lon % 360) + 360) % 360;
    return `${SIGN_LIST[Math.floor(L / 30)]} ${dms(L % 30)}`;
  };

  // ————— remembered per device: the view, the layers, the zodiac, the step —————
  const saved = store.get('cd-sky', {});
  // first visit: facing south, a little higher on a tall phone screen
  const view = { az: saved.az ?? 180, alt: saved.alt ?? (innerHeight > innerWidth ? 42 : 30), fov: saved.fov ?? 100 };
  const F = Object.fromEntries(TOGGLES.map(([k, , d]) => [k, saved.filters?.[k] ?? d]));
  let zodiac = saved.zodiac ?? 'sidereal';
  let starSet = saved.stars ?? 'normal';
  let stepKey = saved.step ?? '1h';
  let speed = SPEEDS.includes(saved.speed) ? saved.speed : 1;
  let saveTimer = 0;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => store.set('cd-sky', { az: view.az, alt: view.alt, fov: view.fov, filters: F, zodiac, stars: starSet, step: stepKey, speed }), 300);
  };

  // ————— the moment and the place —————
  const T = { ms: Date.now(), live: true, playing: false };
  let held = null;             // from a day up in Play: the moment it began from (see play())
  let driftOn = false;         // and whether its stars keep the same clock time each day (else the same star time)
  let landing = null;          // Pause from a held sky: the planets' last ease onto its moment
  let playFrom = null;         // where Play began: at the end of the desk's years it goes round from here
  let dip = null;              // that turn: a moment of night while the clock goes back
  let fresh = false;           // the view moved while Play runs: its next frame draws at once
  let home = homeFrom(store.get('cd-sky-home', null));
  let place = { ...home };
  let birth = null;            // { name, timeUnknown, ms } since someone's birth sky was opened
  let anchor = null;           // the engine at a moment: { ms, ay, rahu, sky }
  let sel = null;              // what was tapped or found: { kind, … }
  let lastFrame = null;        // what the last draw computed, for picking
  let spotWas = new Map();     // where each label sat on the last frame, and since when it has wanted another (see draw())
  let leapt = false;           // the moment jumped (a step, a date, the turn round): its names are laid afresh
  let hoverFig = null;         // the figure under the mouse (its abbreviation)
  let armed = null;            // a figure tapped once on a touch screen: a second tap goes there

  // ————— the page —————
  const two = (n) => String(n).padStart(2, '0');
  const opt = (value, label, current) => h('option', { value, ...(value === current ? { selected: '' } : {}) }, label);
  const dayIn = h('input', { type: 'date', min: '1800-01-01', max: '2399-12-31', 'aria-label': 'Date', title: 'The date on this device’s clock' });
  const timeIn = h('input', { type: 'time', 'aria-label': 'Time', title: 'The time on this device’s clock' });
  const nowBtn = h('button', { class: 'btn sm', type: 'button', title: 'Back to the sky right now', onclick: () => goLive() }, 'Now');
  const backBtn = h('button', { class: 'btn sm sky-stepbtn', type: 'button', title: 'Step back', 'aria-label': 'Step back', onclick: () => step(-1) }, '‹');
  const fwdBtn = h('button', { class: 'btn sm sky-stepbtn', type: 'button', title: 'Step forward', 'aria-label': 'Step forward', onclick: () => step(1) }, '›');
  const stepSel = h('select', { 'aria-label': 'Step size', title: 'How far ‹ and › move the clock, and the scale Play runs at', onchange: () => { stepKey = stepSel.value; paceTitle(); save(); } },
    STEPS.map(([k, label]) => opt(k, label, stepKey)));
  const playBtn = h('button', { class: 'btn sm', type: 'button',
    title: 'Run the clock until Pause or Now. From a day up the sky is shown at one time of day. On days, weeks and months it is the same clock time, so the stars turn slowly with the seasons. On years, and at speeds where that turn would whirl the sky round in under 10 seconds, it is the same star time, so the stars stand still while the planets move.',
    onclick: () => (T.playing && !landing ? pause(true) : play()) }, 'Play');
  const speedSel = h('select', { 'aria-label': 'Play speed', onchange: () => { speed = Number(speedSel.value); paceTitle(); save(); } },
    SPEEDS.map((x) => opt(String(x), speedLabel(x), String(speed))));
  const paceTitle = () => { speedSel.title = `Play speed: ${paceWords(stepKey, speed)}`; };
  paceTitle();
  const zodiacSel = h('select', { 'aria-label': 'Zodiac', onchange: () => { zodiac = zodiacSel.value; save(); requestDraw(); } },
    opt('sidereal', 'Sidereal zodiac', zodiac), opt('tropical', 'Tropical zodiac', zodiac), opt('both', 'Both zodiacs', zodiac), opt('off', 'No zodiac', zodiac));
  const placeBtn = h('button', { class: 'btn sm sky-placebtn', type: 'button', 'aria-expanded': 'false', title: 'Place: a city or someone’s birth sky', onclick: () => toggle(placePanel, placeBtn) });
  const findSel = h('select', { 'aria-label': 'Find', onchange: () => { find(findSel.value); findSel.value = ''; } });
  const layersBtn = h('button', { class: 'btn sm', type: 'button', 'aria-expanded': 'false', onclick: () => toggle(layersPanel, layersBtn) }, 'Layers');
  // the moment first; on a phone the rest becomes one row that scrolls sideways
  const bar = h('div', { class: 'sky-bar' },
    h('div', { class: 'sky-group' }, dayIn, timeIn, nowBtn),
    h('div', { class: 'sky-more' },
      h('div', { class: 'sky-group' }, backBtn, stepSel, fwdBtn, playBtn, speedSel),
      h('div', { class: 'sky-group' }, zodiacSel, placeBtn, findSel, layersBtn)));

  // Three canvases, one picture: the sky and its stars below, the twinkling stars on their own
  // layer, and the planets, ground and labels on top (that one takes the pointer and the keys).
  // Only the middle one is repainted while the stars twinkle, so a frame costs a few hundred dots.
  const under = h('canvas', { class: 'sky-canvas sky-layer', 'aria-hidden': 'true' });
  const glints = h('canvas', { class: 'sky-canvas sky-layer', 'aria-hidden': 'true' });
  const canvas = h('canvas', { class: 'sky-canvas', tabindex: '0', role: 'img', 'aria-label': 'The sky. Drag to look around, scroll or pinch to zoom, tap a planet or a star for its details.' });
  const status = h('div', { class: 'sky-status' });
  const info = h('div', { class: 'sky-panel sky-info', hidden: '' });
  const layersPanel = h('div', { class: 'sky-panel sky-layers', hidden: '' });
  const placePanel = h('div', { class: 'sky-panel sky-places', hidden: '' });
  const stage = h('div', { class: 'sky-stage' }, under, glints, canvas, status, info, layersPanel, placePanel);
  const page = h('div', { class: 'sky-page' }, bar, stage);
  main.replaceChildren(page);

  const panels = [[layersPanel, layersBtn], [placePanel, placeBtn]];
  function closePanels() {
    for (const [p, b] of panels) { p.hidden = true; b.setAttribute('aria-expanded', 'false'); }
  }
  function toggle(panel, btn) {
    const open = panel.hidden;
    closePanels();
    if (open) info.hidden = true;               // one panel at a time (the picked body keeps its ring)
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open && panel === placePanel) placePanel.querySelector('input')?.focus();
  }

  try {
    await loadAstronomy();
  } catch (e) {
    stage.replaceChildren(h('p', { class: 'warnnote', style: 'margin:16px' }, e.message));
    return;
  }
  if (!page.isConnected) return;
  const M = skyMath(astro);

  // ————— the layers panel —————
  function drawLayers() {
    const box = (k, label) => {
      const c = h('input', { type: 'checkbox', ...(F[k] ? { checked: '' } : {}) });
      c.addEventListener('change', () => { F[k] = c.checked; save(); if (k === 'outer') fillFind(); requestDraw(); });
      return h('label', { class: 'sky-check' }, c, label);
    };
    const starPick = h('select', { 'aria-label': 'Stars' },
      opt('bright', 'Bright stars only', starSet), opt('normal', 'Most stars', starSet), opt('all', 'Every star in the catalog', starSet));
    starPick.addEventListener('change', () => { starSet = starPick.value; save(); requestDraw(); });
    const note = catalog === undefined ? 'Loading the star catalog…'
      : catalog ? `${catalog.n.toLocaleString('en-US')} stars, down to magnitude ${catalog.limit}. ${catalog.source}`
        : 'The star catalog is not installed: the Sun, Moon, planets and zodiac are drawn without stars.';
    layersPanel.replaceChildren(
      h('div', { class: 'sky-panelhead' }, h('h4', {}, 'Layers'), h('button', { class: 'sky-x', type: 'button', 'aria-label': 'Close', onclick: closePanels }, '×')),
      starPick,
      h('div', { class: 'sky-checks' }, TOGGLES.map(([k, label]) => box(k, label))),
      h('p', { class: 'sky-note' }, note),
    );
  }
  drawLayers();

  // ————— the place panel: home, any city, anyone's birth sky —————
  const placeHits = h('div', { class: 'sky-hits' });
  const placeQ = h('input', { type: 'search', placeholder: 'Search a city…', 'aria-label': 'Search a city', autocomplete: 'off' });
  let qTimer = 0;
  placeQ.addEventListener('input', () => {
    clearTimeout(qTimer);
    const q = placeQ.value.trim();
    if (q.length < 2) { placeHits.replaceChildren(); return; }
    qTimer = setTimeout(async () => {
      let hits = [];
      try { hits = await api(`/api/cities?q=${encodeURIComponent(q)}&limit=8`); } catch { /* an empty list says it */ }
      if (placeQ.value.trim() !== q) return;
      placeHits.replaceChildren(...(hits.length ? hits.map((c) => h('button', {
        class: 'sky-hit', type: 'button',
        onclick: () => { birth = null; setPlace({ name: c.name, lat: c.lat, lon: c.lon, tz: c.tz }); closePanels(); },
      }, placeLabel(c))) : [h('p', { class: 'sky-note' }, 'No city by that name in the desk’s list.')]));
    }, 180);
  });
  const people = () => [...(ctx.profiles?.() ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const personSel = h('select', { 'aria-label': 'Someone’s birth sky' },
    h('option', { value: '' }, 'Choose a person…'), people().map((p) => h('option', { value: p.slug }, p.name)));
  personSel.addEventListener('change', async () => {
    const slug = personSel.value;
    personSel.value = '';
    if (!slug) return;
    try {
      const c = await api(`/api/profiles/${slug}/chart`);
      const m = c.meta, inp = m.input ?? {};
      if (!Number.isFinite(inp.lat) || !Number.isFinite(inp.lon) || !m.utc) throw new Error('That chart has no birthplace or time to show.');
      const name = people().find((p) => p.slug === slug)?.name ?? slug, born = Date.parse(m.utc);
      if (born < FIRST || born > LAST) throw new Error('The sky here runs from 1800 to 2399.');
      stop();
      birth = { name, timeUnknown: !!m.timeUnknown, ms: born };
      setPlace({ name: typeof inp.place === 'string' && inp.place ? inp.place.split(',')[0] : `${inp.lat.toFixed(2)}, ${inp.lon.toFixed(2)}`, lat: inp.lat, lon: inp.lon, tz: inp.tz });
      setMoment(born);
      closePanels();
    } catch (e) { toast(e.message); }
  });
  const homeBtn = h('button', { class: 'btn sm', type: 'button', onclick: () => { birth = null; setPlace({ ...home }); closePanels(); } });
  const keepBtn = h('button', {
    class: 'btn sm', type: 'button', title: 'The sky opens here from now on, on this device',
    onclick: () => {
      home = { ...place };
      if (!store.set('cd-sky-home', home)) toast('This browser can’t keep it, so it is your home until you close this page.', 4000);
      syncHome(); homeBtn.focus();
    },
  }, 'Make this my home');
  function syncHome() {                          // nothing to keep while the place on screen is home already
    homeBtn.textContent = `Home: ${home.name}`;
    keepBtn.disabled = place.name === home.name && place.lat === home.lat && place.lon === home.lon;
  }
  placePanel.replaceChildren(
    h('div', { class: 'sky-panelhead' }, h('h4', {}, 'Place'), h('button', { class: 'sky-x', type: 'button', 'aria-label': 'Close', onclick: closePanels }, '×')),
    h('div', { class: 'sky-group' }, homeBtn, keepBtn),
    placeQ, placeHits,
    h('h4', {}, 'Birth sky'),
    personSel,
    h('p', { class: 'sky-note' }, 'The sky at that person’s birth moment, seen from their birthplace.'),
  );
  function setPlace(p) {
    place = p;
    placeBtn.textContent = p.name;
    syncHome();
    requestDraw();
    refreshInfo();
  }
  placeBtn.textContent = place.name;
  syncHome();

  // ————— find: turn the view toward something —————
  const conName = (c) => c.name.replace(/ (Caput|Cauda)$/, '');   // the Serpent's two halves are one constellation
  function fillFind() {
    const bodies = M.BODIES.filter((b) => F.outer || !OUTER.has(b));
    const group = (label, items) => (items.length ? h('optgroup', { label }, items) : null);
    const bright = catalog ? [...catalog.starNames.entries()]
      .map(([id, name]) => ({ id, name, i: catalog.index.get(id) }))
      .filter((s) => s.i !== undefined && catalog.mag[s.i] < 1.6)
      .sort((a, b) => a.name.localeCompare(b.name)) : [];
    const yoga = catalog ? NAKSHATRAS.map((nak) => [...catalog.yogatara.entries()].find(([, n]) => n === nak)).filter(Boolean) : [];
    findSel.replaceChildren(h('option', { value: '' }, 'Find…'),
      group('Sun, Moon, planets', [...bodies.map((b) => h('option', { value: `b:${b}` }, b)),
        h('option', { value: 'n:rahu' }, 'Rahu'), h('option', { value: 'n:ketu' }, 'Ketu')]),
      group('Nakshatra junction stars', yoga.map(([id, nak]) => h('option', { value: `s:${id}` }, `${nak} · ${catalog.starNames.get(id) ?? catalog.starDesig.get(id)}`))),
      group('Bright stars', bright.map((s) => h('option', { value: `s:${s.id}` }, s.name))),
      group('Constellations', catalog ? [...new Map(catalog.cons.map((c) => [c.abbr, c])).values()]   // Serpens has a label on each half
        .sort((a, b) => a.name.localeCompare(b.name)).map((c) => h('option', { value: `c:${c.abbr}` }, conName(c))) : []));
  }
  fillFind();
  function find(value) {
    if (!value) return;
    const fr = frameNow();
    const [kind, key] = value.split(':');
    if (kind === 'n' && !anchor) { toast('Still reading the nodes, one moment'); return; }
    const next = kind === 'b' ? { kind: 'body', name: key } : kind === 'n' ? { kind: 'node', name: key }
      : kind === 's' ? { kind: 'star', i: catalog.index.get(Number(key)) } : { kind: 'con', abbr: key };
    const v = selVec(fr, next);
    if (!v) return;
    stopGlide();
    sel = next; armed = null;
    view.fov = Math.min(view.fov, sel.kind === 'con' ? 80 : 70);
    // keep it clear of the detail panel: above the sheet on a phone, left of the card on a narrow screen
    const phone = W < 600, narrow = !phone && W < 1012;
    aim(v, narrow ? (W - 312) / 2 / W : 0.5, phone ? 0.27 : 0.5);
    if (altAz(v).alt < 0 && F.ground) toast('Below the horizon at this moment');
    closePanels(); save(); showInfo(); requestDraw();
  }
  /** Turn the view so the direction v lands at (fx, fy), as fractions of the canvas. */
  function aim(v, fx, fy) { Object.assign(view, aimAt(v, fx, fy, view.fov, W, H)); }

  // ————— time —————
  const stepMs = () => STEPS.find(([k]) => k === stepKey)?.[2] ?? 3600e3;
  const step = (dir) => setMoment(stepFrom(shownMs(), stepKey, dir));   // in Play, from the moment shown: the sky goes on from where it stands
  function setMoment(ms) {
    if (!Number.isFinite(ms)) return;
    if (landing) stop();
    held = null;                                 // while Play runs it holds the sky again from here
    dip = null;
    T.ms = clamp(ms, FIRST, LAST);
    T.live = false;
    leapt = true;
    if (T.playing) playFrom = T.ms;
    refreshEngine();
    requestDraw();
    refreshInfo();
  }
  function goLive() {
    stop();
    T.ms = Date.now(); T.live = true;
    if (birth) { birth = null; setPlace({ ...home }); }
    refreshEngine();
    requestDraw();
    refreshInfo();
    startLive();
  }
  // Play runs the clock at the step's pace times the speed (STEPS, SPEEDS). Up to an hour the sky
  // turns as it does. From a day up a whole turn a day would be a blur, so the sky is shown at one
  // time of day while the planets move through every moment between. On days, weeks and months
  // (drifts()) it is the same clock time as when Play began, so the stars turn slowly with the
  // seasons, a degree a day (smoothly: between one day and the next the turn goes on at that pace,
  // driftTurn()). On years and the fastest speeds, where that turn would be a blur, it is the same
  // star time, a whole number of sidereal days on (about 4 minutes earlier on the clock each day),
  // and the stars stand still. The date and time show that day's moment, and Pause lands on
  // it, so a stopped sky is always a real one.
  let rafPlay = 0, lastTick = 0, infoAt = 0;
  const LAND_MS = 220;
  const heldStep = () => { const s = stepMs(); return typeof s !== 'number' || s >= DAY_MS; };
  const pace = () => (STEPS.find(([k]) => k === stepKey) ?? STEPS[2])[3] * speed;   // clock ms a second
  const heldMs = () => {                         // that day's moment nearest the planets' own
    const P = driftOn ? DAY_MS : SIDEREAL_DAY;
    const ms = held + Math.round((T.ms - held) / P) * P;
    return ms > LAST ? ms - P : ms < FIRST ? ms + P : ms;
  };
  const turnMs = () => {                         // the moment whose turn the stars show: drifting, between days too
    if (!driftOn) return heldMs();
    const ms = driftTurn(T.ms, held);
    return ms > LAST ? ms - SIDEREAL_DAY : ms < FIRST ? ms + SIDEREAL_DAY : ms;
  };
  const shownMs = () => (held === null ? T.ms : heldMs());
  /** The frame on screen: from a day up in Play, the planets' moment under the stars' turn (turnMs). */
  const frameNow = () => M.frame(new Date(T.ms), place.lat, place.lon, held === null ? null : new Date(turnMs()));
  // Play runs until Pause or Now. At the end of the desk's years (2399) it goes round again from
  // where it began, through a moment of night. Leaving the page leaves it running: the next visit
  // carries on from the same moment (nothing runs while the page is closed or the window hidden).
  // It draws only as often as its motion shows, about half a pixel a frame for whatever moves
  // fastest on screen (the turning sky, or the Moon across held stars), from 8 to 30 frames a
  // second; a move of the view, a landing and the turn round draw every frame.
  const DIP_MS = 700;
  const loopTo = () => loopStart(playFrom ?? T.ms, pace());
  function playGap() {
    const scale = 1.5 * Math.min(W, H) / 2 / (2 * Math.tan(view.fov * Math.PI / 720));   // px a radian, toward the edges
    const turn = held === null ? 2 * Math.PI / SIDEREAL_DAY : MOTION.Moon * Math.PI / 180 / DAY_MS;   // radians a clock ms
    return 1000 / playFps(turn, pace(), scale);
  }
  function play() {
    if (T.playing) { landing = null; playBtn.textContent = 'Pause'; return; }   // pressed again while landing: carry on
    T.playing = true; T.live = false;
    playFrom ??= T.ms;
    playBtn.textContent = 'Pause';
    lastTick = performance.now();
    rafPlay = requestAnimationFrame(tick);
  }
  function tick(now) {
    if (!T.playing || !canvas.isConnected) return;
    rafPlay = requestAnimationFrame(tick);
    if (!fresh && !landing && !dip && now - lastTick < playGap() - 4) return;   // nothing has moved enough to show yet
    fresh = false;
    const dt = clamp(now - lastTick, 0, 250) / 1000;   // a stalled frame (a hidden tab) does not leap, nor a first one step back
    lastTick = now;
    if (landing) {                               // Pause from a held sky: the planets ease onto its moment
      const k = Math.min(1, (now - landing.t0) / LAND_MS);
      T.ms = landing.from + (landing.to - landing.from) * (1 - (1 - k) ** 3);
      if (k === 1) { stop(); return; }
    } else {
      const hold = heldStep(), drift = hold && drifts(stepKey, speed);
      if (hold && held === null) { held = T.ms; driftOn = drift; }    // a day or more: one time of day from here
      else if (!hold && held !== null) { T.ms = turnMs(); held = null; leapt = true; }   // back to turning, from the sky on screen
      else if (held !== null && drift !== driftOn) {     // to a step that drifts or stands still: on from the turn on screen
        const t = turnMs();
        held = drift ? T.ms - (T.ms - t) * DAY_MS / SIDEREAL_DAY : t;
        driftOn = drift;
      }
      if (dip && !dip.back && now - dip.t0 >= DIP_MS / 2) { T.ms = loopTo(); dip.back = true; underAt = 0; leapt = true; }   // in the dark: back to the start
      if (dip && now - dip.t0 >= DIP_MS) dip = null;
      T.ms = Math.min(T.ms + pace() * dt, LAST);
      if (T.ms === LAST && !dip) {
        if (calm.matches) { T.ms = loopTo(); underAt = 0; leapt = true; }
        else dip = { t0: now, back: false };
      }
    }
    draw();
    if (landing || now - infoAt >= 250) { infoAt = now; refreshInfo(); }   // the picked body's numbers: four times a second
    carry = landing ? null : { ms: T.ms, held, drift: driftOn, from: playFrom, place, birth };
  }
  /** Stop the clock; with `land`, a held sky first eases onto its moment (the Play button). */
  function pause(land = false) {
    if (!T.playing || landing) return;
    const to = held === null ? null : heldMs();
    if (land && to !== null && Math.abs(to - T.ms) > 60e3 && !calm.matches) {
      landing = { from: T.ms, to, t0: performance.now() };
      dip = null;
      carry = null;
      playBtn.textContent = 'Play';
      return;
    }
    stop();
  }
  function stop() {
    if (!T.playing) return;
    T.playing = false;
    cancelAnimationFrame(rafPlay);
    if (held !== null) { T.ms = heldMs(); held = null; }
    landing = null;
    dip = null;
    playFrom = null;
    carry = null;
    playBtn.textContent = 'Play';
    refreshEngine();
    requestDraw();
    refreshInfo();
  }
  let pickTimer = 0;                             // running while something typed waits to be read
  const pickField = () => {
    clearTimeout(pickTimer);
    pickTimer = setTimeout(() => {
      pickTimer = 0;
      const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayIn.value);
      if (!d || +d[1] < 1800 || +d[1] > 2399) { requestDraw(); return; }   // a year still being typed
      const [hh, mm] = /^\d{2}:\d{2}/.test(timeIn.value) ? timeIn.value.split(':').map(Number) : [12, 0];
      stop();
      setMoment(+new Date(+d[1], +d[2] - 1, +d[3], hh, mm));
    }, 250);
  };
  for (const f of [dayIn, timeIn]) {
    f.addEventListener('input', pickField); f.addEventListener('change', pickField);
    f.addEventListener('blur', () => requestDraw());   // a date left half typed goes back to the moment on screen
  }
  // the engine's reading for the panel (stays, stations) every half minute while live and in view
  const liveTimer = setInterval(() => {
    if (!canvas.isConnected) { leave?.(); return; }
    if (T.live && !T.playing && !document.hidden) { T.ms = Date.now(); refreshEngine(); requestDraw(); }
  }, 30e3);

  // ————— the live sky: at Now it keeps to the clock on its own, and the brighter stars twinkle —————
  // Real speed: the sky turns a quarter of a degree a minute, so it is redrawn only when a star
  // has moved about a third of a pixel at the current zoom (every few seconds when zoomed out,
  // and always on the minute, for the clock field). The twinkle repaints only its own layer,
  // around each star, about 12 times a second (GLINT_MS). Everything stops while the window or
  // tab is hidden, and Reduce Motion keeps the clock but drops the twinkle.
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const twinkling = () => T.live && !T.playing && !calm.matches;
  let liveRaf = 0, liveTimeout = 0, nextDrift = 0;
  const liveOn = () => canvas.isConnected && T.live && !T.playing && !document.hidden;
  function stopLive() {
    cancelAnimationFrame(liveRaf); clearTimeout(liveTimeout);
    liveRaf = liveTimeout = 0;
  }
  function startLive() {
    stopLive();
    if (!liveOn()) return;
    if (twinkling()) liveRaf = requestAnimationFrame(liveFrame);
    else liveTimeout = setTimeout(liveStep, clamp(nextDrift - Date.now(), 250, 60e3));
  }
  function liveFrame(now) {
    liveRaf = 0;
    if (!liveOn() || !twinkling()) { startLive(); return; }
    if (Date.now() >= nextDrift) { T.ms = Date.now(); draw(); }   // draw() paints the twinkle too
    else paintGlints(now);
    liveTimeout = setTimeout(nextGlint, GLINT_MS);   // a timer between frames: no frame-by-frame loop while idle
  }
  const nextGlint = () => { liveTimeout = 0; liveRaf = requestAnimationFrame(liveFrame); };
  function liveStep() {                       // Reduce Motion: the clock alone, in small steps
    liveTimeout = 0;
    if (!liveOn()) return;
    T.ms = Date.now(); draw();
    startLive();
  }
  const onVisible = () => {
    if (!canvas.isConnected) { dropLive(); return; }
    if (document.hidden) { stopLive(); return; }
    if (T.live && !T.playing) { T.ms = Date.now(); refreshEngine(); draw(); }
    startLive();
  };
  const onCalm = () => {
    if (!canvas.isConnected) { dropLive(); return; }
    draw(); startLive();
  };
  function dropLive() {
    stopLive();
    document.removeEventListener('visibilitychange', onVisible);
    calm.removeEventListener('change', onCalm);
  }
  document.addEventListener('visibilitychange', onVisible);
  calm.addEventListener('change', onCalm);
  leave?.();                                     // the last visit's page: its canvases are big, so they go at once
  leave = () => {
    leave = null;
    clearInterval(liveTimer);
    dropLive();
    for (const c of [under, canvas, glints]) c.width = c.height = 0;
  };

  // ————— the engine's numbers for the moment on screen —————
  let engineTimer = 0, engineSeq = 0;
  function refreshEngine() {
    clearTimeout(engineTimer);
    if (T.playing) return;                       // carried forward while time runs; read again on pause
    engineTimer = setTimeout(async () => {
      const ms = T.ms, seq = ++engineSeq;
      try {
        const sky = await api(`/api/sky?at=${encodeURIComponent(new Date(ms).toISOString())}`);
        if (seq !== engineSeq || !canvas.isConnected) return;
        anchor = { ms, ay: sky.ayanamsa.deg, rahu: sky.tropical.find((r) => r.key === 'rahu').lon, sky };
        requestDraw();
        refreshInfo();
      } catch { /* the drawing carries on with the last reading */ }
    }, 200);
  }
  // between readings, carried at their steady rates (precession; the node's regression)
  const ayAt = (ms) => (anchor ? anchor.ay + AYANAMSA_RATE * (ms - anchor.ms) / 86400e3 : null);
  const nodeLon = (which) => {
    if (!anchor) return null;
    const r = anchor.rahu + NODE_RATE * (T.ms - anchor.ms) / 86400e3;
    return ((which === 'ketu' ? r + 180 : r) % 360 + 360) % 360;
  };
  const exact = () => anchor && Math.abs(anchor.ms - T.ms) < 60e3;

  // ————— drawing —————
  let W = 0, H = 0, dpr = 1;
  const UNDER_MS = 1000;
  // how long the lower layer may stand in Play: drifting, until the seasons' turn has moved it about half a pixel
  const underGap = (cam) => (driftOn ? 1000 / clamp(SEASON_TURN * pace() * cam.scale * 1.3 / 0.5, 4, 30) - 4 : UNDER_MS);
  let underAt = 0, underFor = null, underLabels = [], underHits = [];   // the lower layer's last draw (see draw())
  const ug = under.getContext('2d'), og = canvas.getContext('2d'), tg = glints.getContext('2d');
  let g = ug;                                   // draw() moves to the top layer after the stars
  figureWake = () => { if (canvas.isConnected) requestDraw(); };
  const ro = new ResizeObserver(() => {
    if (!canvas.isConnected) { ro.disconnect(); return; }
    const r = canvas.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    for (const c of [under, glints, canvas]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    underAt = 0;
    draw();
  });
  ro.observe(canvas);
  let pending = false;
  function requestDraw() {
    if (T.playing) { fresh = true; underAt = 0; return; }   // a running clock draws both layers on its next frame
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; draw(); });
  }

  const p1 = new Float64Array(3), p2 = new Float64Array(3), tv = new Float64Array(3), tv2 = new Float64Array(3);
  const rawProject = (cam, v, out) => {     // no culling: for the horizon circle and the sky gradient
    const z = v[0] * cam.f[0] + v[1] * cam.f[1] + v[2] * cam.f[2];
    const k = (2 / Math.max(1e-6, 1 + z)) * cam.scale;
    out[0] = cam.cx + k * (v[0] * cam.r[0] + v[1] * cam.r[1] + v[2] * cam.r[2]);
    out[1] = cam.cy - k * (v[0] * cam.u[0] + v[1] * cam.u[1] + v[2] * cam.u[2]);
    return out;
  };

  /** A line through horizon-frame points (x,y,z triples), lifted where it goes behind the view. */
  function polyline(cam, pts) {
    g.beginPath();
    let pen = false, px = 0, py = 0;
    const jump = Math.max(cam.w, cam.h) * 0.6;
    for (let i = 0; i < pts.length; i += 3) {
      tv[0] = pts[i]; tv[1] = pts[i + 1]; tv[2] = pts[i + 2];
      const s = project(cam, tv, p1);
      if (!s) { pen = false; continue; }
      if (pen && Math.abs(s[0] - px) + Math.abs(s[1] - py) < jump) g.lineTo(s[0], s[1]);
      else g.moveTo(s[0], s[1]);
      pen = true; px = s[0]; py = s[1];
    }
    g.stroke();
  }
  /** Points along a circle of latitude of some frame, turned into the horizon frame. */
  function ring(rot, lat, stepDeg = 2) {
    const n = Math.floor(360 / stepDeg) + 1;
    const out = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { rotate(rot, unit(i * stepDeg, lat, tv2), p2); out.set(p2, i * 3); }
    return out;
  }
  function meridian(rot, lon, lat0, lat1, stepDeg = 1.5) {
    const n = Math.max(2, Math.ceil(Math.abs(lat1 - lat0) / stepDeg) + 1);
    const out = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { rotate(rot, unit(lon, lat0 + (lat1 - lat0) * (i / (n - 1)), tv2), p2); out.set(p2, i * 3); }
    return out;
  }
  // the signs' tints on the zodiac band, each fading toward the band's edges; zoomed in, the
  // nakshatras' padas step them from firm to light. A piece at a time, a pada wide at most, so
  // each piece's fade can run straight across the band wherever it curves on the screen.
  const tintPts = new Float64Array(12);
  function drawTints(cam, fr, off, ay, padaT, fade) {
    const cuts = [];
    for (let k = 0; k < 12; k++) cuts.push(norm360(off + 30 * k));
    const from = padaT > 0 ? ay : off;
    for (let k = 0; k < 108; k++) cuts.push(norm360(from + k * PADA));
    cuts.sort((x, y) => x - y);
    for (let i = 0; i < cuts.length; i++) {
      const a = cuts[i], b = i + 1 < cuts.length ? cuts[i + 1] : cuts[0] + 360;
      if (b - a < 1e-6) continue;
      const mid = (a + b) / 2, inZ = norm360(mid - off), k = Math.floor(inZ / 30) % 12;
      const [c, w] = TINTS[k];
      let alpha = TINT_ALPHA * w * fade;
      if (padaT > 0) alpha *= 1 + padaT * (PADA_STEP[Math.floor(norm360(mid - ay) / PADA) % 4] - 1);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, ok = true;
      for (let j = 0; j < 6; j++) {                 // a, middle, b along the north edge, then back along the south
        const lon = j === 0 || j === 5 ? a : j === 1 || j === 4 ? mid : b;
        rotate(fr.ectHor, unit(lon, j < 3 ? BAND : -BAND, tv2), tv);
        if (tv[0] * cam.f[0] + tv[1] * cam.f[1] + tv[2] * cam.f[2] < -0.4) { ok = false; break; }   // far round the back
        rawProject(cam, tv, p1);
        tintPts[2 * j] = p1[0]; tintPts[2 * j + 1] = p1[1];
        x0 = Math.min(x0, p1[0]); x1 = Math.max(x1, p1[0]); y0 = Math.min(y0, p1[1]); y1 = Math.max(y1, p1[1]);
      }
      if (!ok || x1 < 0 || x0 > W || y1 < 0 || y0 > H) continue;
      const grad = g.createLinearGradient(tintPts[2], tintPts[3], tintPts[8], tintPts[9]);   // across, through the middle
      for (const [t, f] of TINT_FADE) grad.addColorStop(t, rgb(c, +(alpha * f).toFixed(4)));
      g.fillStyle = grad;
      g.beginPath(); g.moveTo(tintPts[0], tintPts[1]);
      for (let j = 1; j < 6; j++) g.lineTo(tintPts[2 * j], tintPts[2 * j + 1]);
      g.closePath(); g.fill();
    }
  }
  const altRing = (alt) => {
    const out = new Float64Array(181 * 3);
    for (let i = 0; i <= 180; i++) { horVec(alt, i * 2, p2); out.set(p2, i * 3); }
    return out;
  };
  const azLine = (az) => {
    const out = new Float64Array(60 * 3);
    for (let i = 0; i < 60; i++) { horVec(i * 1.5, az, p2); out.set(p2, i * 3); }
    return out;
  };

  // labels go on a coarse grid in priority order, so none overlap
  const labeler = () => labelGrid(W, H);

  // the Milky Way: a soft glow read from its brightness map (galactic
  // coordinates), drawn at a quarter of the screen's resolution and scaled
  // up, which also softens its edges
  const mwCanvas = document.createElement('canvas');
  const mwCtx = mwCanvas.getContext('2d');
  let mwImg = null;
  const hv = new Float64Array(3), gv = new Float64Array(3);
  // Its picture is kept and laid again while the view, the sky's turn (within about 10″: the held
  // sky of a Play drifts only by precession), its fade and the ground are as they were, as they are
  // on every frame of a Play from a day up.
  const mwWas = new Float64Array(22), mwNow = new Float64Array(22);
  let mwHave = false;
  function milkyAsBefore(cam, R, fade) {
    mwNow[0] = cam.scale; mwNow[1] = cam.cx; mwNow[2] = cam.cy;
    for (let i = 0; i < 3; i++) {
      mwNow[3 + i] = cam.f[i]; mwNow[6 + i] = cam.r[i]; mwNow[9 + i] = cam.u[i];
      for (let j = 0; j < 3; j++) mwNow[12 + 3 * i + j] = R[i][j];
    }
    mwNow[21] = fade + (F.ground ? 10 : 0);
    let same = mwHave;
    const turned = T.playing && held !== null && driftOn ? 2.5e-3 : 5e-5;   // drifting with the seasons: a soft glow a pixel or two behind
    for (let i = 0; same && i < 22; i++) same = Math.abs(mwNow[i] - mwWas[i]) <= (i < 12 ? 0 : i < 21 ? turned : 0.004);
    if (!same) { mwWas.set(mwNow); mwHave = true; }
    return same;
  }
  function drawMilky(cam, fr, fade) {
    const { grid, w: gw, h: gh } = catalog.mw;
    const cellL = 360 / gw, cellB = 180 / gh;
    const S = 4, w = Math.ceil(W / S), hh = Math.ceil(H / S);
    if (mwCanvas.width !== w || mwCanvas.height !== hh || !mwImg) { mwCanvas.width = w; mwCanvas.height = hh; mwImg = mwCtx.createImageData(w, hh); mwHave = false; }
    const R = fr.horGal, peak = 0.5 * fade * 255;
    if (milkyAsBefore(cam, R, fade)) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'low'; g.drawImage(mwCanvas, 0, 0, w * S, hh * S); return; }
    const px = new Uint32Array(mwImg.data.buffer);
    for (let y = 0; y < hh; y++) {
      for (let x = 0; x < w; x++) {
        const o = y * w + x;
        unproject(cam, (x + 0.5) * S, (y + 0.5) * S, hv);
        if (F.ground && hv[2] < -0.03) { px[o] = 0; continue; }
        rotate(R, hv, gv);
        let l = Math.atan2(gv[1], gv[0]) * R2D;
        if (l < 0) l += 360;
        const b = Math.asin(clamp(gv[2], -1, 1)) * R2D;
        // bilinear, between cell centers
        const fx = l / cellL - 0.5, fy = (90 - b) / cellB - 0.5;
        let i0 = Math.floor(fx); const tx = fx - i0; i0 = (i0 + gw) % gw; const i1 = (i0 + 1) % gw;
        const jf = Math.floor(fy), ty = fy - jf, j0 = clamp(jf, 0, gh - 1), j1 = clamp(jf + 1, 0, gh - 1);
        const v = (grid[j0 * gw + i0] * (1 - tx) + grid[j0 * gw + i1] * tx) * (1 - ty) + (grid[j1 * gw + i0] * (1 - tx) + grid[j1 * gw + i1] * tx) * ty;
        if (v < 1) { px[o] = 0; continue; }
        const a = Math.round(Math.pow(v / 255, 0.75) * peak);
        px[o] = ((a << 24) | (255 << 16) | (214 << 8) | 196) >>> 0;   // rgba(196,214,255,a), little-endian
      }
    }
    mwCtx.putImageData(mwImg, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'low';             // plain bilinear: the glow is soft anyway, and it keeps a time-lapse smooth
    g.drawImage(mwCanvas, 0, 0, w * S, hh * S);
  }

  // ————— the constellation figures —————
  // Each picture is laid on the screen with one affine transform, the best fit to where a grid
  // of its points lands (one image draw per figure). Stereographic keeps shapes, so this holds
  // well; only a figure near the edge of a very wide view bends a little away from its stars.
  const figFrame = [];                          // this frame's figures on screen: { f, m } (picture px → screen)
  const fgv = new Float64Array(3), fgp = new Float64Array(3);
  const fsx = new Float64Array(FIG_GRID * FIG_GRID), fsy = new Float64Array(FIG_GRID * FIG_GRID);
  function drawFigures(cam, fr, fade) {
    const n = FIG_GRID * FIG_GRID;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    for (const f of figures) {
      const picked = sel?.kind === 'con' && sel.abbr === f.abbr;
      if (!F.figures && !picked) continue;
      let ok = true, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, top = -1;
      for (let k = 0; k < n; k++) {
        rotate(fr.eqjHor, f.grid.subarray(k * 3, k * 3 + 3), fgv);
        if (fgv[0] * cam.f[0] + fgv[1] * cam.f[1] + fgv[2] * cam.f[2] < Math.max(cam.limit, -0.3)) { ok = false; break; }   // round the back
        rawProject(cam, fgv, fgp);
        fsx[k] = fgp[0]; fsy[k] = fgp[1];
        if (fgp[0] < x0) x0 = fgp[0]; if (fgp[0] > x1) x1 = fgp[0];
        if (fgp[1] < y0) y0 = fgp[1]; if (fgp[1] > y1) y1 = fgp[1];
        if (fgv[2] > top) top = fgv[2];
      }
      if (!ok || x1 < 0 || y1 < 0 || x0 > W || y0 > H || (F.ground && top < -0.01)) continue;
      if (f.state === 0) loadPicture(f);
      if (f.state !== 2) continue;
      const m = [0, 0, 0, 0, 0, 0];             // screen x = m0·px + m1·py + m2, y = m3·px + m4·py + m5
      for (let k = 0; k < n; k++) {
        for (let r = 0; r < 3; r++) { m[r] += f.pinv[r * n + k] * fsx[k]; m[3 + r] += f.pinv[r * n + k] * fsy[k]; }
      }
      g.globalAlpha = (picked || hoverFig === f.abbr ? FIG_ALPHA_ON : FIG_ALPHA) * fade;
      g.setTransform(dpr * m[0], dpr * m[3], dpr * m[1], dpr * m[4], dpr * m[2], dpr * m[5]);
      g.drawImage(f.img, 0, 0, f.w, f.h);
      figFrame.push({ f, m });
    }
    g.globalAlpha = 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  /** The figure under a screen point, if any: the most solid one there. */
  function figureAt(x, y) {
    if (!F.figures || !figFrame.length || !lastFrame) return null;
    if (F.ground && unproject(lastFrame.cam, x, y, fgv)[2] < 0) return null;
    let best = null, most = 0;
    for (const { f, m } of figFrame) {
      const det = m[0] * m[4] - m[1] * m[3];
      if (!det) continue;
      const dx = x - m[2], dy = y - m[5];
      const px = (m[4] * dx - m[1] * dy) / det, py = (m[0] * dy - m[3] * dx) / det;
      if (px < 0 || py < 0 || px >= f.w || py >= f.h) continue;
      const a = f.mask[Math.floor((py / f.h) * f.mh) * f.mw + Math.floor((px / f.w) * f.mw)];
      if (a > most) { most = a; best = f; }
    }
    return most >= FIG_HIT ? best : null;
  }

  // ————— the twinkle: the brighter stars, on their own layer —————
  const twList = [];                            // this frame's twinkling stars, filled by draw()
  let glintsShown = false;
  function paintGlints(now, fresh = false) {
    tg.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (fresh) tg.clearRect(0, 0, W, H);        // the stars moved: wipe the layer
    else for (const s of twList) { const R = s.ray ? Math.max(s.ray * 2.1 + 2, s.r * 3.2 + 1) : s.r * 1.07 + 1.5; tg.clearRect(s.x - R, s.y - R, 2 * R, 2 * R); }   // else only around each star
    const t = now / 1000;
    for (const s of twList) {
      const n = 0.65 * Math.sin(s.f1 * t + s.p1) + 0.35 * Math.sin(s.f2 * t + s.p2);   // −1…1, slow
      if (s.ray) { sparkle(tg, s.x, s.y, s.r, s.a, s.c, s.ray, n, Math.max(0, Math.sin(s.f1 * 2.6 * t + s.p2)) ** 10); continue; }
      tg.globalAlpha = clamp(s.a * (1 + s.amp * n), 0.04, 1);
      tg.fillStyle = s.c;
      tg.beginPath(); tg.arc(s.x, s.y, s.r * (1 + 0.07 * n), 0, TAU); tg.fill();
    }
    tg.globalAlpha = 1;
    glintsShown = twList.length > 0;
  }

  // ————— the Pleiades and the Andromeda Galaxy —————
  const dv = new Float64Array(3), dq = new Float64Array(3), dh = new Float64Array(3);
  const dm = new Float64Array(3), da = new Float64Array(3), db = new Float64Array(3);
  let pleiadMask = null;                        // the cluster's stars in the catalog, drawn apart from the rest
  /** A soft glow on the sky: an ellipse with half-axes `a` and `b` degrees, `pa` degrees from north through
   *  east, its color stops laid out from the middle. Returns where it lies on screen, or null when it is not. */
  function glowAt(cam, fr, ra, dec, a, b, pa, stops) {
    unit(ra, dec, dv);
    const al = ra * D2R, dl = dec * D2R, t = pa * D2R;
    const nx = -Math.sin(dl) * Math.cos(al), ny = -Math.sin(dl) * Math.sin(al), nz = Math.cos(dl);   // north there
    const ex = -Math.sin(al), ey = Math.cos(al);                                                    // and east
    const off = (deg, cn, ce, out) => {            // the point `deg` from the middle toward north·cn + east·ce
      const c = Math.cos(deg * D2R), sn = Math.sin(deg * D2R);
      dq[0] = dv[0] * c + (nx * cn + ex * ce) * sn; dq[1] = dv[1] * c + (ny * cn + ey * ce) * sn; dq[2] = dv[2] * c + nz * cn * sn;
      return project(cam, rotate(fr.eqjHor, dq, dh), out);
    };
    const m = project(cam, rotate(fr.eqjHor, dv, dh), dm);
    const A = m && off(a, Math.cos(t), Math.sin(t), da), B = m && off(b, -Math.sin(t), Math.cos(t), db);
    if (!A || !B) return null;
    const ax = A[0] - m[0], ay = A[1] - m[1], bx = B[0] - m[0], by = B[1] - m[1];
    const reach = Math.max(Math.hypot(ax, ay), Math.hypot(bx, by));
    if (reach < 0.5 || m[0] < -reach || m[1] < -reach || m[0] > W + reach || m[1] > H + reach) return null;
    g.save();
    g.translate(m[0], m[1]); g.transform(ax, ay, bx, by, 0, 0);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [at, c] of stops) grd.addColorStop(at, c);
    g.fillStyle = grd;
    g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill();
    g.restore();
    return { x: m[0], y: m[1], down: Math.hypot(ay, by) };   // its middle, and how far it reaches down the screen
  }
  /** The Pleiades' blue halo and haze, and the Andromeda Galaxy's glow with its warm core, under the stars. */
  function drawDeep(cam, fr, fade, label) {
    const k = clamp((fade - 0.2) / 0.8, 0, 1);    // as the Milky Way: gone by day
    if (k <= 0) return;
    g.globalCompositeOperation = 'lighter';
    const deg = (px) => px / (cam.scale * D2R);   // so many screen px, in degrees on the sky there
    const wide = clamp(view.fov / 50, 1, 1.7);    // zoomed out, the faint parts brighter, so both still read
    const [pr, pd, pReach] = PLEIADES_AT, reach = Math.max(pReach, deg(30));
    const pl = glowAt(cam, fr, pr, pd, reach, reach, 0, [[0, `rgba(110,160,255,${0.42 * k})`], [0.35, `rgba(110,160,255,${0.2 * k})`], [1, 'rgba(110,160,255,0)']]);
    for (const [ra, dec, r, a] of PLEIADES_HAZE) glowAt(cam, fr, ra, dec, r, r * 0.75, 150, [[0, `rgba(170,205,255,${a * k})`], [1, 'rgba(170,205,255,0)']]);
    const [mr, md, mLen, mWid, mpa] = M31, ma = Math.max(mLen, deg(22)), mb = ma * mWid / mLen;
    const an = glowAt(cam, fr, mr, md, ma, mb, mpa, [[0, `rgba(255,240,220,${0.9 * k})`], [0.06, `rgba(244,232,236,${0.55 * k})`],
      [0.25, `rgba(210,208,246,${Math.min(0.5, 0.3 * wide) * k})`], [0.6, `rgba(190,195,240,${0.12 * wide * k})`], [1, 'rgba(190,195,240,0)']]);
    if (an) {                                      // its brighter inner disk, and its two companions
      glowAt(cam, fr, mr, md, ma * 0.47, mb * 0.4, mpa, [[0, `rgba(250,238,228,${0.35 * k})`], [1, 'rgba(250,238,228,0)']]);
      for (const [ra, dec, a, b, pa, x] of M31_KIN) glowAt(cam, fr, ra, dec, a, b, pa, [[0, `rgba(240,232,238,${x * k})`], [1, 'rgba(240,232,238,0)']]);
    }
    g.globalCompositeOperation = 'source-over';
    if (pl && view.fov > 25) label('Pleiades', pl.x, pl.y + pl.down * 0.62 + 6, { center: true, size: 11, color: `rgba(180,208,255,${0.55 + 0.35 * k})`, prio: 2.6 });
    if (an && view.fov <= 150) label('Andromeda Galaxy', an.x, an.y + an.down + 9, { center: true, size: 11, color: `rgba(214,210,244,${0.5 + 0.35 * k})`, prio: 2.7 });
  }
  /** A star with a sparkle: a pale blue glow and four soft rays about it; `n` (−1…1) its twinkle, and
   *  `flash` (0…1) a brief glint now and then, each star in its own time. */
  function sparkle(ctx, x, y, r, a, c, ray, n, flash = 0) {
    const L = ray * (1 + 0.3 * n + 0.8 * flash), w = Math.max(0.55, r * (0.38 + 0.12 * flash));
    ctx.globalAlpha = clamp(a * (1 + 0.25 * n + 0.2 * flash), 0.05, 1);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
    glow.addColorStop(0, 'rgba(170,205,255,0.5)'); glow.addColorStop(1, 'rgba(170,205,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 3.2, 0, TAU); ctx.fill();
    const rays = ctx.createRadialGradient(x, y, 0, x, y, L);
    rays.addColorStop(0, 'rgba(240,246,255,0.95)'); rays.addColorStop(0.4, 'rgba(180,212,255,0.5)'); rays.addColorStop(1, 'rgba(160,198,255,0)');
    ctx.fillStyle = rays;
    ctx.beginPath();
    ctx.moveTo(x, y - L); ctx.lineTo(x + w, y - w); ctx.lineTo(x + L, y); ctx.lineTo(x + w, y + w);
    ctx.lineTo(x, y + L); ctx.lineTo(x - w, y + w); ctx.lineTo(x - L, y); ctx.lineTo(x - w, y - w);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r * (1 + 0.07 * n), 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  function draw() {
    if (!W || !H || !canvas.isConnected) return;
    g = ug;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    twList.length = 0;
    const twinkles = twinkling() ? twList : null;   // this frame's twinkling stars go here, not on the sky layer
    const fr = frameNow();
    const cam = camera(view.az, view.alt, view.fov, W, H);
    const ay = ayAt(T.ms);
    const sunV = M.bodyVec(fr, 'Sun', new Float64Array(3));
    const sunAlt = altAz(sunV).alt;
    const air = F.air && held === null;                        // a held sky in Play is drawn as night: the Sun circles it
    const day = air ? clamp((sunAlt + 12) / 12, 0, 1) : 0;      // 0 night … 1 day
    const starFade = 1 - 0.8 * day;
    const fits = labeler();
    const labels = [];                                          // drawn last, on top
    const label = (text, x, y, o = {}) => labels.push({ text, x, y, size: 11, prio: 3, ...o });
    const hits = [];                                            // what a tap can land on
    const hidden = (v) => F.ground && v[2] < -0.004;            // under the ground

    // The lower layer: the sky, the Milky Way, the zodiac band, the figures and the stars. While
    // Play holds the sky still nothing on it moves but by precession, so it is drawn again about
    // once a second, or at once when the view, a layer or the moment changes; the frames between
    // lay only the top layer, with the lower layer's labels and tap targets as they were.
    if (T.playing && held !== null && underFor === held && performance.now() - underAt < underGap(cam)) {
      for (const L of underLabels) labels.push(L);
      for (const t of underHits) hits.push(t);
    } else {
      // the sky
      const col = air ? skyColors(sunAlt) : { zenith: [5, 8, 15], horizon: [12, 19, 34] };
      const Z = rawProject(cam, [0, 0, 1], new Float64Array(3));
      const Hz = rawProject(cam, horVec(0, view.az), new Float64Array(3));
      const R = Math.max(40, Math.hypot(Z[0] - Hz[0], Z[1] - Hz[1]));
      const grad = g.createRadialGradient(Z[0], Z[1], 0, Z[0], Z[1], R);
      grad.addColorStop(0, rgb(col.zenith)); grad.addColorStop(0.75, rgb(mix(col.zenith, col.horizon, 0.55))); grad.addColorStop(1, rgb(col.horizon));
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      if (air && sunAlt > -10) {                                  // the glow around a low Sun
        const s = project(cam, sunV, p1);
        if (s) {
          const rr = Math.min(W, H) * 0.45;
          const glow = g.createRadialGradient(s[0], s[1], 0, s[0], s[1], rr);
          glow.addColorStop(0, `rgba(255,214,150,${clamp((sunAlt + 10) / 10, 0, 1) * 0.35})`); glow.addColorStop(1, 'rgba(255,214,150,0)');
          g.fillStyle = glow; g.fillRect(0, 0, W, H);
        }
      }

      if (F.milky && catalog?.mw && starFade > 0.25) drawMilky(cam, fr, (starFade - 0.2) / 0.8);

      // the signs' tints on the zodiac band (and, zoomed in, the padas' steps), under the figures and every line
      const systems = (zodiac === 'both' ? ['sidereal', 'tropical'] : zodiac === 'off' ? [] : [zodiac])
        .filter((s) => s !== 'sidereal' || ay !== null);
      const padaT = F.nak && ay !== null ? clamp((PADA_FOV[0] - view.fov) / (PADA_FOV[0] - PADA_FOV[1]), 0, 1) : 0;
      if (systems.length && F.tints) drawTints(cam, fr, systems[0] === 'sidereal' ? ay : 0, ay, padaT, 0.4 + 0.6 * starFade);

      // the constellation figures, faint, under the lines and the stars
      figFrame.length = 0;
      if (F.figures || sel?.kind === 'con') {
        if (figures === undefined) loadFigures().then(() => figureWake?.());
        else if (figures) drawFigures(cam, fr, starFade);
      }

      // grid, equator
      g.lineWidth = 1;
      if (F.grid) {
        g.strokeStyle = 'rgba(160,190,230,.2)';
        for (const a of [15, 30, 45, 60, 75]) polyline(cam, altRing(a));
        for (let az = 0; az < 360; az += 30) polyline(cam, azLine(az));
      }
      if (F.equator) {
        g.strokeStyle = 'rgba(120,200,190,.6)'; g.lineWidth = 1.2; g.setLineDash([3, 4]);
        polyline(cam, ring(fr.eqdHor, 0));
        g.setLineDash([]); g.lineWidth = 1;
      }

      // the zodiac: the ecliptic, its band, the signs in either system, the nakshatras
      if (systems.length) {
        g.strokeStyle = 'rgba(232,214,170,.13)';
        polyline(cam, ring(fr.ectHor, 9)); polyline(cam, ring(fr.ectHor, -9));
      }
      if (F.ecliptic) {
        g.strokeStyle = 'rgba(240,214,150,.55)'; g.lineWidth = 1.2;
        polyline(cam, ring(fr.ectHor, 0));
        g.lineWidth = 1;
      }
      for (const sys of systems) {
        const sid = sys === 'sidereal', off = sid ? ay : 0;
        g.strokeStyle = sid ? 'rgba(240,214,150,.5)' : 'rgba(170,200,240,.5)';
        g.setLineDash(sid ? [] : [4, 4]);
        for (let k = 0; k < 12; k++) polyline(cam, meridian(fr.ectHor, off + 30 * k, -9, 9));
        g.setLineDash([]);
        for (let k = 0; k < 12; k++) {
          const v = M.eclVec(fr, off + 30 * k + 15, systems.length > 1 ? (sid ? 3.6 : -3.6) : 3.6, tv);
          if (hidden(v)) continue;
          const s = project(cam, v, p1);
          if (s) label('', s[0], s[1], { sym: SIGN_GLYPHS[k], size: 15, color: rgb(lighten(signColor(SIGN_LIST[k]), 0.35)), center: true, prio: 2,
            sub: systems.length > 1 ? `${SIGN_LIST[k]} · ${sid ? 'sid.' : 'trop.'}` : SIGN_LIST[k], subColor: sid ? 'rgba(240,226,190,.78)' : 'rgba(190,210,240,.75)' });
        }
      }
      if (F.nak && ay !== null) {
        g.strokeStyle = 'rgba(240,214,150,.32)';
        for (let k = 0; k < 27; k++) polyline(cam, meridian(fr.ectHor, ay + k * NAK, 5.6, 9));
        if (padaT > 0) {                              // zoomed in: the padas' edges along the band's south side
          g.strokeStyle = `rgba(240,214,150,${(0.3 * padaT).toFixed(3)})`;
          for (let k = 0; k < 108; k++) polyline(cam, meridian(fr.ectHor, ay + k * PADA, -9, -6.6));
        }
        if (view.fov < 150) {
          for (let k = 0; k < 27; k++) {
            const v = M.eclVec(fr, ay + k * NAK + NAK / 2, 7.4, tv);
            if (hidden(v)) continue;
            const s = project(cam, v, p1);
            if (s) label(NAKSHATRAS[k], s[0], s[1], { size: 10, color: 'rgba(236,222,186,.66)', center: true, prio: 4 });
          }
        }
        if (padaT > 0 && view.fov < PADA_NUM_FOV) {    // and closer still, their numbers
          for (let k = 0; k < 108; k++) {
            const v = M.eclVec(fr, ay + k * PADA + PADA / 2, -7.8, tv);
            if (hidden(v)) continue;
            const s = project(cam, v, p1);
            if (s) label(String((k % 4) + 1), s[0], s[1], { size: 9.5, color: 'rgba(236,222,186,.55)', center: true, prio: 4.2 });
          }
        }
      }

      // stars and constellations
      if (catalog) {
        if (F.deep) {
          drawDeep(cam, fr, starFade, label);
          pleiadMask ??= Uint8Array.from({ length: catalog.n }, (_, i) => (PLEIADES.includes(catalog.hip[i]) ? 1 : 0));
        }
        const pleiad = F.deep ? pleiadMask : null;
        const lim = STAR_LIMIT[starSet];
        const boost = clamp(Math.pow(90 / view.fov, 0.32), 0.8, 1.9);
        if (F.lines || sel?.kind === 'con') {
          for (const c of catalog.lines) {
            const on = sel?.kind === 'con' && sel.abbr === c.abbr;
            if (!F.lines && !on) continue;
            g.strokeStyle = on ? 'rgba(200,220,255,.9)' : `rgba(150,180,230,${0.36 * (0.45 + 0.55 * starFade)})`;
            g.lineWidth = on ? 1.6 : 1;
            for (const run of c.runs) {
              const pts = new Float64Array(run.length);
              for (let i = 0; i < run.length; i += 3) { rotate(fr.eqjHor, run.subarray(i, i + 3), p2); pts.set(p2, i); }
              polyline(cam, pts);
            }
          }
          g.lineWidth = 1;
        }
        const nameLim = view.fov > 120 ? 1.2 : view.fov > 70 ? 2.1 : view.fov > 35 ? 3.1 : 4.3;
        for (let i = 0; i < catalog.n; i++) {
          const m = catalog.mag[i];
          const nak = F.nak && catalog.yogatara.get(catalog.hip[i]);
          if (m > lim && !nak) continue;                         // a junction star shows whatever the star setting (Revati's is faint)
          if (pleiad && pleiad[i]) continue;                     // the Pleiades: below
          rotate(fr.eqjHor, catalog.vec.subarray(i * 3, i * 3 + 3), tv2);
          if (hidden(tv2)) continue;
          const s = project(cam, tv2, p1);
          if (!s || s[0] < -8 || s[1] < -8 || s[0] > W + 8 || s[1] > H + 8) continue;
          const r = clamp(0.5 * (lim + 1.4 - m), 0.45, 4.6) * boost;
          const a = clamp((0.38 + (lim - m) * 0.17) * starFade, 0.07, 1);
          const id = catalog.hip[i];
          if (twinkles && m <= TWINKLE_MAG && r >= 1) twinkles.push(twinkler(id, s[0], s[1], r, a, catalog.color[i], tv2[2]));
          else {
            g.globalAlpha = a;
            g.fillStyle = catalog.color[i];
            if (r < 0.95) g.fillRect(s[0] - r, s[1] - r, r * 2, r * 2);
            else { g.beginPath(); g.arc(s[0], s[1], r, 0, Math.PI * 2); g.fill(); }
            g.globalAlpha = 1;
          }
          if (nak) {                                             // a nakshatra's junction star
            g.strokeStyle = 'rgba(240,214,150,.75)';
            g.beginPath(); g.arc(s[0], s[1], r + 3.5, 0, Math.PI * 2); g.stroke();
          }
          hits.push({ x: s[0], y: s[1], r: Math.max(7, r + 5), sel: { kind: 'star', i }, prio: 2 });
          if (F.snames && (m < nameLim || nak)) {
            const nm = catalog.starNames.get(id) ?? (nak ? catalog.starDesig.get(id) : null);
            if (nm) label(nm, s[0], s[1], { gap: r + 3, color: `rgba(226,230,240,${0.8 * starFade + 0.12})`, prio: nak ? 2.5 : 3, sel: { kind: 'star', i } });
          }
        }
        // the Pleiades' stars, every one whatever the star setting, each a sparkle (twinkling at Now)
        if (pleiad) {
          const top = Math.max(lim, 5.5);
          for (const id of PLEIADES) {
            const i = catalog.index.get(id);
            if (i === undefined) continue;
            const m = catalog.mag[i];
            rotate(fr.eqjHor, catalog.vec.subarray(i * 3, i * 3 + 3), tv2);
            if (hidden(tv2)) continue;
            const s = project(cam, tv2, p1);
            if (!s || s[0] < -20 || s[1] < -20 || s[0] > W + 20 || s[1] > H + 20) continue;
            const r = clamp(0.5 * (top + 1.4 - m), 0.6, 4.6) * boost;
            const a = clamp((0.5 + (top - m) * 0.15) * starFade, 0.2, 1);
            const ray = (2 + 1.5 * (6.2 - m)) * boost;                 // its sparkle's reach, px
            if (twinkles) { const tw = twinkler(id, s[0], s[1], r, a, catalog.color[i], tv2[2]); tw.ray = ray; twinkles.push(tw); }
            else sparkle(g, s[0], s[1], r, a, catalog.color[i], ray, 0);
            const nak = F.nak && catalog.yogatara.get(id);
            if (nak) {
              g.strokeStyle = 'rgba(240,214,150,.75)';
              g.beginPath(); g.arc(s[0], s[1], r + 3.5, 0, Math.PI * 2); g.stroke();
            }
            hits.push({ x: s[0], y: s[1], r: Math.max(7, r + 5), sel: { kind: 'star', i }, prio: 2 });
            if (F.snames && (m < nameLim || nak || view.fov <= 12)) {   // close in, each by name
              const nm = catalog.starNames.get(id) ?? (nak ? catalog.starDesig.get(id) : null);
              if (nm) label(nm, s[0], s[1], { gap: r + 3, color: `rgba(226,230,240,${0.8 * starFade + 0.12})`, prio: nak ? 2.5 : 3, sel: { kind: 'star', i } });
            }
          }
        }
        if (F.cnames) {
          for (const c of catalog.cons) {
            rotate(fr.eqjHor, c.v, tv2);
            if (F.ground && tv2[2] < 0.02) continue;
            const s = project(cam, tv2, p1);
            const on = sel?.kind === 'con' && sel.abbr === c.abbr;
            if (s) label(c.name.toUpperCase(), s[0], s[1], { size: 10, color: on ? 'rgba(210,225,255,.95)' : `rgba(150,180,230,${0.58 * (0.5 + 0.5 * starFade)})`, center: true, spacing: '1.5px', prio: on ? 0.5 : 5 });
          }
        }
      }
      underLabels = labels.slice(); underHits = hits.slice();
      underAt = performance.now(); underFor = T.playing ? held : null;
    }

    // from here on the top layer, above the twinkling stars
    g = og;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);

    // Rahu, Ketu
    if (F.nodes && anchor) {
      for (const k of ['rahu', 'ketu']) {
        const v = M.eclVec(fr, nodeLon(k), 0, new Float64Array(3));
        if (hidden(v)) continue;
        const s = project(cam, v, p1);
        if (!s) continue;
        const c = rgb(lighten(PLANET_COLOR[k], 0.42));
        g.strokeStyle = c; g.lineWidth = 1.4;
        g.beginPath(); g.arc(s[0], s[1], 4.5, 0, Math.PI * 2); g.stroke();
        g.lineWidth = 1;
        label(PLANET_LABELS[k], s[0], s[1], { gap: 8, sym: PLANET_GLYPH[k], size: 12, color: c, prio: 1.3, sel: { kind: 'node', name: k } });   // a planet's name wins a tie
        hits.push({ x: s[0], y: s[1], r: 12, sel: { kind: 'node', name: k }, prio: 1.3 });
      }
    }

    // the planets, the Moon, the Sun (on top)
    let selReach = 0;                                           // a picked planet's size, for its ring
    const daysPerSecond = held !== null && T.playing ? pace() / DAY_MS : 0;   // across the held stars
    for (const b of ['Pluto', 'Neptune', 'Uranus', 'Saturn', 'Jupiter', 'Mars', 'Venus', 'Mercury', 'Moon', 'Sun']) {
      if (b !== 'Sun' && b !== 'Moon' && (!F.planets || (OUTER.has(b) && !F.outer))) continue;
      const v = b === 'Sun' ? sunV : M.bodyVec(fr, b, new Float64Array(3));
      if (hidden(v)) continue;
      const s = project(cam, v, p1);
      if (!s) continue;
      const fast = daysPerSecond * MOTION[b];                  // degrees a second
      const named = fast <= TOO_FAST;                            // too quick to follow: faint, and no name
      g.globalAlpha = named ? 1 : clamp(1 - (fast - TOO_FAST) / 600, 0.2, 1);
      const key = KEY[b], x = s[0], y = s[1];
      if (b === 'Sun') {
        const r = Math.max(6, 0.27 * D2R * cam.scale);
        const halo = g.createRadialGradient(x, y, r * 0.6, x, y, r * 4);
        halo.addColorStop(0, 'rgba(255,220,140,.55)'); halo.addColorStop(1, 'rgba(255,220,140,0)');
        g.fillStyle = halo; g.beginPath(); g.arc(x, y, r * 4, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#FBE3A0'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        if (named) label('Sun', x, y, { gap: r + 5, sym: PLANET_GLYPH.sun, size: 12, color: 'rgba(251,227,160,.95)', prio: 0, sel: { kind: 'body', name: b } });
        hits.push({ x, y, r: r + 8, sel: { kind: 'body', name: b }, prio: 0 });
      } else if (b === 'Moon') {
        const r = Math.max(6.5, 0.26 * D2R * cam.scale);
        drawMoon(cam, fr, v, sunV, x, y, r);
        if (named) label('Moon', x, y, { gap: r + 5, sym: PLANET_GLYPH.moon, size: 12, color: 'rgba(236,234,226,.95)', prio: 0, sel: { kind: 'body', name: b } });
        hits.push({ x, y, r: r + 8, sel: { kind: 'body', name: b }, prio: 0 });
      } else {
        let ill = null;
        try { ill = astro.Illumination(astro.Body[b], fr.time); } catch { /* drawn without a phase */ }
        const least = b === 'Saturn' ? 4.6 : b === 'Pluto' ? 2.6 : 3.2;   // Saturn big enough for its rings
        const r = clamp(4.2 - 0.55 * (ill?.mag ?? 1), least, 6.4) * clamp(Math.pow(90 / view.fov, 0.2), 0.9, 1.4);
        const reach = drawGlobe(cam, fr, b, v, sunV, x, y, r, ill);
        const c = lighten(PLANET_COLOR[key] ?? '#9A9A9A', 0.42);
        if (named) label(b, x, y, { gap: reach + (reach > r ? 7 : 4), sym: PLANET_GLYPH[key], size: 12, color: rgb(c, 0.95), prio: 1, sel: { kind: 'body', name: b } });
        hits.push({ x, y, r: reach + 8, sel: { kind: 'body', name: b }, prio: 1 });
        if (sel?.kind === 'body' && sel.name === b) selReach = reach;
      }
    }
    g.globalAlpha = 1;

    // the ground, the horizon, the compass
    drawGround(cam, day, label);

    // the ring around what was picked
    const pickedR = Math.max(13, selReach + 5);
    if (sel && sel.kind !== 'con') {
      const v = selVec(fr, sel);
      const s = v && project(cam, v, p1);
      if (s) { g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.5; g.beginPath(); g.arc(s[0], s[1], pickedR, 0, Math.PI * 2); g.stroke(); g.lineWidth = 1; }
    }

    // the labels, in priority order, none overlapping and none over a planet. A label keeps the spot it had on
    // the last frame until another truly covers it (a cell's slack), or goes back to a side it likes better once
    // that is free, so a moving sky does not flip it from side to side or blink it as the room around it comes
    // and goes by a pixel. In Play either move waits a moment (chooseSpot): a name the Moon races past holds its place.
    for (const t of hits) if (t.prio < 2) { const q = Math.max(2, t.r - 8); fits(t.x - q, t.y - q, 2 * q, 2 * q); }   // a hit is its dot plus 8px
    labels.sort((a, b) => a.prio - b.prio);
    const spotNow = new Map(), labelT = performance.now(), holding = T.playing && !leapt;
    leapt = false;
    g.textBaseline = 'alphabetic';
    const spaced = 'letterSpacing' in g;
    for (const L of labels) {
      const textFont = `${L.weight ?? 400} ${L.size}px ${SANS}`, symFont = `${L.size + 1}px ${SYMBOL_FONT}`;
      g.font = textFont;
      if (spaced) g.letterSpacing = L.spacing ?? '0px';
      const tw = L.text ? g.measureText(L.text).width : 0;
      if (spaced) g.letterSpacing = '0px';
      g.font = symFont;
      const sw = L.sym ? g.measureText(L.sym).width : 0;
      const gap = L.sym && L.text ? 3 : 0;
      const w = sw + gap + tw;
      let subW = 0;
      if (L.sub) { g.font = `9.5px ${SANS}`; subW = g.measureText(L.sub).width; }
      // a centered label sits on its point; a point's label tries its right, left, top, then bottom
      const picked = L.sel && sel && L.sel.kind === sel.kind && L.sel.name === sel.name && L.sel.i === sel.i;
      const off = picked ? Math.max(L.gap, pickedR + 4) : L.gap;     // clear of the ring round what is picked (above it, the tails of p and y too)
      const spots = L.center ? [[L.x - w / 2, L.y + L.size * 0.35]]
        : [[L.x + off, L.y + L.size * 0.35], [L.x - off - w, L.y + L.size * 0.35],
          [L.x - w / 2, L.y - off + (picked ? -3 : 2)], [L.x - w / 2, L.y + off + L.size * 0.75]];
      const room = (j, slack, peek) => fits(L.center ? Math.min(spots[j][0], L.x - subW / 2) : spots[j][0], spots[j][1] - L.size,
        L.center ? Math.max(w, subW) : w, L.size + (L.sub ? 15 : 3), slack, peek);
      const key = `${L.text}|${L.sym ?? ''}|${L.sub ?? ''}|${L.prio}`;   // a star and a nakshatra can share a name
      const spot = chooseSpot(spots.length, room, spotNow.has(key) ? undefined : spotWas.get(key), labelT, holding);
      if (spot.k < 0) continue;
      spotNow.set(key, spot);
      const [x, y] = spots[spot.k];
      g.fillStyle = L.color;
      if (L.sym) { g.font = symFont; g.fillText(L.sym, x, y); }
      if (L.text) {
        g.font = textFont;
        if (spaced) g.letterSpacing = L.spacing ?? '0px';
        g.fillText(L.text, x + sw + gap, y);
        if (spaced) g.letterSpacing = '0px';
      }
      if (L.sub) { g.font = `9.5px ${SANS}`; g.fillStyle = L.subColor; g.fillText(L.sub, L.x - subW / 2, y + 12); }
    }

    spotWas = spotNow;

    // Play going round from the end of the desk's years: a moment of night over the whole picture
    if (dip) {
      g.fillStyle = `rgba(5,8,15,${Math.sin(Math.PI * clamp((performance.now() - dip.t0) / DIP_MS, 0, 1))})`;
      g.fillRect(0, 0, W, H);
    }

    lastFrame = { cam, fr, hits };
    syncFields(day, fr);

    if (twinkles) paintGlints(performance.now(), true);
    else if (glintsShown) { tg.setTransform(1, 0, 0, 1, 0, 0); tg.clearRect(0, 0, glints.width, glints.height); glintsShown = false; }
    // live: the next redraw, once the turning sky has moved a star about a third of a pixel
    // (1.3 for the stretch toward the edges of the view), and on the minute for the clock field
    const pxPerMs = (TAU / SIDEREAL_DAY) * cam.scale * 1.3;
    const now = Date.now();
    nextDrift = now + Math.min(clamp(0.35 / pxPerMs, 250, 5000), 60e3 - (now % 60e3) + 20);
  }

  /** The Moon with its phase: the lit side turned toward the Sun. */
  function drawMoon(cam, fr, v, sunV, x, y, r) {
    const ph = M.moonPhase(fr);
    // a small step from the Moon toward the Sun across the sky finds the lit side on screen
    for (let i = 0; i < 3; i++) tv2[i] = v[i] + 0.02 * (sunV[i] - v[i]);
    const n = Math.hypot(tv2[0], tv2[1], tv2[2]);
    for (let i = 0; i < 3; i++) tv2[i] /= n;
    const t = project(cam, tv2, p2);
    const ang = t ? Math.atan2(t[1] - y, t[0] - x) : 0;
    g.save();
    g.translate(x, y); g.rotate(ang);
    g.fillStyle = 'rgba(58,62,72,.92)';
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    const k = 2 * ph.fraction - 1;                              // −1 new, 0 half, +1 full
    g.fillStyle = '#ECEAE2';
    g.beginPath();
    g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);           // the lit limb, toward the Sun
    g.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k < 0);   // back along the terminator
    g.fill();
    g.restore();
  }

  /** Which way on screen the sky direction w lies from the body at v (drawn at x, y), as an angle. */
  function towardOnScreen(cam, v, w, x, y) {
    for (let i = 0; i < 3; i++) tv2[i] = v[i] + 0.02 * (w[i] - v[i]);
    const n = Math.hypot(tv2[0], tv2[1], tv2[2]);
    for (let i = 0; i < 3; i++) tv2[i] /= n;
    const t = project(cam, tv2, p2);
    return t ? Math.atan2(t[1] - y, t[0] - x) : 0;
  }

  /** A planet as a small globe (see GLOBE). Returns how far it reaches from its middle: Saturn's rings reach past it. */
  const pv = new Float64Array(3), pw = new Float64Array(3);
  function drawGlobe(cam, fr, b, v, sunV, x, y, r, ill) {
    const G = GLOBE[b] ?? GLOBE.Mercury;
    const lit = ill?.phase_fraction ?? 1, phase = (ill?.phase_angle ?? 0) * D2R;
    const sun = towardOnScreen(cam, v, sunV, x, y);
    const up = G.pole ? towardOnScreen(cam, v, rotate(fr.eqjHor, unit(G.pole[0], G.pole[1], pv), pw), x, y) : -Math.PI / 2;
    const tilt = b === 'Saturn' ? (ill?.ring_tilt ?? 0) * D2R : 0;
    const sq = 1 - (G.flat ?? 0) * Math.cos(tilt) ** 2;           // its flattening, as seen
    if (ill && ill.mag < 0.5) {                                    // the bright ones glow a little
      const halo = g.createRadialGradient(x, y, r * 0.8, x, y, r * 2.8);
      halo.addColorStop(0, rgb(G.lit, clamp((0.5 - ill.mag) * 0.06, 0, 0.3))); halo.addColorStop(1, rgb(G.lit, 0));
      g.fillStyle = halo; g.beginPath(); g.arc(x, y, r * 2.8, 0, TAU); g.fill();
    }
    g.save();
    g.translate(x, y);
    g.rotate(up + Math.PI / 2);                                    // its north up
    const sa = sun - up - Math.PI / 2;                             // the Sun's way, in that frame
    const rings = b === 'Saturn' ? saturnRings(r, tilt) : null;
    rings?.(false);                                                // the far half, behind the globe
    g.save();
    if (lit < 0.985) {                                             // only the sunlit part shows
      const k = 2 * lit - 1, R = r * 1.05;
      g.rotate(sa);
      g.beginPath();
      g.arc(0, 0, R, -Math.PI / 2, Math.PI / 2, false);
      g.ellipse(0, 0, Math.abs(k) * R, R, 0, Math.PI / 2, -Math.PI / 2, k < 0);
      g.rotate(-sa);
      g.clip();
    }
    const off = r * (0.15 + 0.5 * Math.sin(phase));               // the brightest spot leans toward the Sun
    const body = g.createRadialGradient(Math.cos(sa) * off, Math.sin(sa) * off, 0, 0, 0, r * 1.05);
    body.addColorStop(0, rgb(mix(G.lit, [255, 255, 255], 0.3)));
    body.addColorStop(0.55, rgb(G.lit));
    body.addColorStop(1, rgb(G.limb));
    g.fillStyle = body;
    g.beginPath(); g.ellipse(0, 0, r, r * sq, 0, 0, TAU); g.fill();
    if (G.bands) {
      g.clip();
      for (const [lo, hi, c] of G.bands) {
        const y0 = -r * sq * Math.sin(hi * D2R), y1 = -r * sq * Math.sin(lo * D2R);
        g.fillStyle = c; g.fillRect(-r, y0, 2 * r, y1 - y0);
      }
      const limb = g.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.02);
      limb.addColorStop(0, 'rgba(0,0,0,0)'); limb.addColorStop(1, 'rgba(0,0,0,.42)');
      g.fillStyle = limb; g.fillRect(-r, -r, 2 * r, 2 * r);
    }
    g.restore();
    rings?.(true);                                                 // the near half, in front of it
    g.restore();
    if (!rings) return r;
    const A = 2.27 * r, along = up + Math.PI / 2, thin = A * Math.abs(Math.sin(tilt));
    return Math.max(r, Math.hypot(A * Math.cos(along), thin * Math.sin(along)));
  }
  /**
   * Saturn's rings in the globe's frame (north up), one half at a time. The library's tilt is
   * positive while we see the rings' south face; the half nearer us then lies toward the north pole.
   */
  function saturnRings(r, tilt) {
    const A = 2.27 * r, s = Math.abs(Math.sin(tilt)), nearNorth = tilt > 0;
    return (near) => {
      if (A * s < 0.6) {                                           // edge-on: a hairline across the globe
        if (!near) return;
        g.strokeStyle = 'rgba(226,212,178,.85)'; g.lineWidth = 0.9;
        g.beginPath(); g.moveTo(-A, 0); g.lineTo(A, 0); g.stroke();
        g.lineWidth = 1;
        return;
      }
      g.save();
      g.beginPath();
      g.rect(-A - 2, near === nearNorth ? -A - 2 : 0, 2 * A + 4, A + 2);
      g.clip();
      g.scale(1, Math.max(s, 0.6 / A));                            // never thinner than about a pixel
      const rg = g.createRadialGradient(0, 0, 0, 0, 0, A);
      for (const [t, c] of RING_STOPS) rg.addColorStop(t, c);
      g.fillStyle = rg;
      g.beginPath(); g.arc(0, 0, A, 0, TAU); g.fill();
      g.restore();
    };
  }

  /** The ground below the horizon. The horizon projects to a circle; the zenith tells which side is sky. */
  function drawGround(cam, day, label) {
    const a = rawProject(cam, horVec(0, view.az - 90), new Float64Array(3));
    const b = rawProject(cam, horVec(0, view.az), new Float64Array(3));
    const c = rawProject(cam, horVec(0, view.az + 90), new Float64Array(3));
    const Z = rawProject(cam, [0, 0, 1], new Float64Array(3));
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    const fill = F.ground ? rgb(mix([9, 11, 10], [34, 40, 33], day), 0.97) : null;
    g.strokeStyle = 'rgba(200,210,190,.4)';
    if (Math.abs(d) < 1e-6) {                                    // looking level: the horizon is a straight line
      if (fill) { g.fillStyle = fill; g.fillRect(0, cam.cy, W, H - cam.cy); }
      g.beginPath(); g.moveTo(0, cam.cy); g.lineTo(W, cam.cy); g.stroke();
    } else {
      const s1 = a[0] ** 2 + a[1] ** 2, s2 = b[0] ** 2 + b[1] ** 2, s3 = c[0] ** 2 + c[1] ** 2;
      const ux = (s1 * (b[1] - c[1]) + s2 * (c[1] - a[1]) + s3 * (a[1] - b[1])) / d;
      const uy = (s1 * (c[0] - b[0]) + s2 * (a[0] - c[0]) + s3 * (b[0] - a[0])) / d;
      const rr = Math.hypot(a[0] - ux, a[1] - uy);
      const zenithInside = Math.hypot(Z[0] - ux, Z[1] - uy) < rr;
      if (fill) {
        g.fillStyle = fill;
        g.beginPath();
        if (zenithInside) { g.rect(0, 0, W, H); g.arc(ux, uy, rr, 0, Math.PI * 2, true); }   // the ground is outside the circle
        else g.arc(ux, uy, rr, 0, Math.PI * 2);
        g.fill('evenodd');
      }
      g.beginPath(); g.arc(ux, uy, rr, 0, Math.PI * 2); g.stroke();
    }
    COMPASS.forEach((name, i) => {
      const s = project(cam, horVec(-2.4, i * 45), p1);
      if (s) label(name, s[0], s[1], { size: 11, weight: 600, color: name.length === 1 ? 'rgba(236,232,214,.92)' : 'rgba(236,232,214,.55)', center: true, prio: -1 });
    });
  }

  function selVec(fr, s) {
    if (s.kind === 'body') return M.bodyVec(fr, s.name, new Float64Array(3));
    if (s.kind === 'node') return anchor ? M.eclVec(fr, nodeLon(s.name), 0, new Float64Array(3)) : null;
    if (s.kind === 'star' && catalog && s.i !== undefined) return rotate(fr.eqjHor, catalog.vec.subarray(s.i * 3, s.i * 3 + 3), new Float64Array(3));
    if (s.kind === 'con' && catalog) {
      const c = catalog.cons.find((x) => x.abbr === s.abbr);
      return c ? rotate(fr.eqjHor, c.v, new Float64Array(3)) : null;
    }
    return null;
  }

  // ————— the fields and the status line follow the moment —————
  function syncFields(day, fr) {
    const d = new Date(shownMs());
    if (!pickTimer && document.activeElement !== dayIn) dayIn.value = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
    if (!pickTimer && document.activeElement !== timeIn) timeIn.value = `${two(d.getHours())}:${two(d.getMinutes())}`;
    nowBtn.classList.toggle('primary', !T.live);
    const ay = ayAt(T.ms);
    const ph = M.moonPhase(fr);
    // the fields show this device's clock: from another time zone, both clocks are named, with their days when those differ
    const ms = shownMs(), far = place.tz && place.tz !== DEV_TZ, days = far && dateOf(ms) !== dateOf(ms, place.tz);
    const at = (tz) => `${clockOf(ms, tz)}${days ? ` on ${dateOf(ms, tz)}` : ''}`;
    const there = far && at() !== at(place.tz) ? ` · ${at(place.tz)} there, ${at()} here` : '';
    const born = birth && Math.abs(shownMs() - birth.ms) < 60e3;   // a step or a new date leaves the birth moment
    status.textContent = [
      born ? `${birth.name}’s birth sky${birth.timeUnknown ? ' (birth time unknown: noon)' : ''}` : (T.live ? 'Now' : null),
      T.playing && !landing ? `Playing ${paceWords(stepKey, speed)}${held === null ? '' : driftOn ? `, the sky at ${two(d.getHours())}:${two(d.getMinutes())} each day` : ', the stars held still'}` : null,
      `${place.name}${there}`,
      ay !== null ? `Lahiri ayanamsa ${dms(ay)}` : null,
      `Moon ${Math.round(ph.fraction * 100)}% lit, ${ph.waxing ? 'waxing' : 'waning'}`,
      day > 0.5 ? 'daylight: the stars are drawn faint' : null,
    ].filter(Boolean).join(' · ');
  }

  // ————— the detail panel —————
  // kept current while it is open: a new moment, a new place, a fresh engine reading
  function refreshInfo() { if (sel && !info.hidden) showInfo(); }
  function showInfo() {
    if (!sel) { info.hidden = true; return; }
    const fr = frameNow();
    const v = selVec(fr, sel);
    if (!v) { info.hidden = true; return; }
    const pos = altAz(v);
    const ay = ayAt(T.ms);
    const rows = [];
    const row = (k, val, sub) => rows.push(h('div', { class: 'sky-row' }, h('span', { class: 'sky-k' }, k), h('span', { class: 'sky-v' }, val, sub ? h('small', {}, sub) : null)));
    const where = `${pos.alt >= 0 ? '' : 'below the horizon · '}altitude ${pos.alt.toFixed(1)}°, azimuth ${pos.az.toFixed(0)}° ${compassOf(pos.az)}`;
    const stayLine = (r) => (r?.stay?.until ? `until ${dayOf(Date.parse(r.stay.until))}, then ${r.stay.to}` : null);
    const zodiacRows = (trop, vr, tr) => {
      if (ay !== null) { const sid = trop - ay, nk = nakOf(sid); row('Sidereal', `${fmtSign(sid)} · ${nk.name} pada ${nk.pada}`, stayLine(vr)); }
      row('Tropical', fmtSign(trop), stayLine(tr));
    };
    let title = '', glyph = '', color = 'var(--ink)';
    if (sel.kind === 'body' || sel.kind === 'node') {
      const key = sel.kind === 'node' ? sel.name : KEY[sel.name];
      title = PLANET_LABELS[key] ?? sel.name;
      glyph = PLANET_GLYPH[key] ?? '';
      color = PLANET_COLOR[key] ?? 'var(--ink)';
      const vr = exact() ? anchor.sky.vedic.find((r) => r.key === key) : null;
      const tr = exact() ? anchor.sky.tropical.find((r) => r.key === key) : null;
      zodiacRows(sel.kind === 'node' ? nodeLon(key) : M.geoLon(fr, sel.name), vr, tr);
      const r = vr ?? tr;
      if (sel.kind === 'body' && r?.retro) row('Motion', `retrograde${r.directOn ? `, direct from ${dayOf(Date.parse(r.directOn))}` : ''}`);
      else if (sel.kind === 'body' && r?.nextRetro) row('Motion', `direct, retrograde from ${dayOf(Date.parse(r.nextRetro))}`);
      if (!exact()) row('Stays', T.playing ? 'read when the clock stops' : 'reading…');
      if (sel.kind === 'body') {
        const eq = astro.Equator(astro.Body[sel.name], fr.time, fr.obs, false, true);
        row('Constellation', astro.Constellation(eq.ra, eq.dec).name);
      }
      row('In the sky', where);
      if (sel.kind === 'body') {
        const rs = M.riseSet(fr, sel.name);
        const tz = place.tz && place.tz !== DEV_TZ ? place.tz : null;
        const t = (x) => (x ? clockOf(+x, tz) : 'none within a day');
        row(tz ? 'Next rise, set (local there)' : 'Next rise, set', `${t(rs.rise)}, ${t(rs.set)}`);
        if (sel.name === 'Moon') { const ph = M.moonPhase(fr); row('Phase', `${Math.round(ph.fraction * 100)}% lit, ${ph.waxing ? 'waxing' : 'waning'}`); }
        const mg = M.magnitude(fr, sel.name);
        if (mg !== null && sel.name !== 'Sun') row('Brightness', `magnitude ${mg.toFixed(1)}`);
      }
    } else if (sel.kind === 'star') {
      const id = catalog.hip[sel.i];
      const nm = catalog.starNames.get(id), ds = catalog.starDesig.get(id);
      title = nm ?? ds ?? `HIP ${id}`;
      glyph = '✦';
      color = catalog.color[sel.i];
      const nak = catalog.yogatara.get(id);
      if (nak) row('Nakshatra', `the junction star (yogatara) of ${nak}`);
      if (nm && ds) row('Designation', ds);
      zodiacRows(M.eclOf(fr, v).lon, null, null);
      const eq = sphere(catalog.vec.subarray(sel.i * 3, sel.i * 3 + 3));
      row('Constellation', astro.Constellation(eq.lon / 15, eq.lat).name);
      row('Brightness', `magnitude ${catalog.mag[sel.i].toFixed(2)}`);
      row('In the sky', where);
      row('Catalog', `Hipparcos ${id}`);
    } else if (sel.kind === 'con') {
      const con = catalog.cons.find((x) => x.abbr === sel.abbr);
      title = con ? conName(con) : sel.abbr;
      zodiacRows(M.eclOf(fr, v).lon, null, null);
      row('In the sky', where);
      if (armed === sel.abbr) rows.push(h('p', { class: 'sky-note' }, 'Tap the figure again to go there.'));
    }
    info.replaceChildren(
      h('div', { class: 'sky-panelhead' },
        glyph ? h('span', { class: 'sky-glyph', style: `color:${color};font-family:${SYMBOL_FONT}` }, glyph) : null,
        h('h4', {}, title),
        h('button', { class: 'sky-x', type: 'button', 'aria-label': 'Close', onclick: () => { sel = null; showInfo(); requestDraw(); } }, '×')),
      ...rows);
    info.hidden = false;
  }

  // ————— looking around: drag, wheel, pinch, keys, tap —————
  const pointers = new Map();
  let drag = null, pinch = null;
  const currentCam = () => camera(view.az, view.alt, view.fov, W, H);
  canvas.addEventListener('pointerdown', (e) => {
    stopGlide();
    canvas.style.cursor = '';
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (pointers.size === 1) drag = { x0: e.offsetX, y0: e.offsetY, t0: performance.now(), moved: 0, dir: unproject(currentCam(), e.offsetX, e.offsetY) };
    else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), fov0: view.fov };
      drag = null;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) { if (e.pointerType !== 'touch') hoverAt(e.offsetX, e.offsetY); return; }
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      view.fov = clamp(pinch.fov0 * pinch.d0 / Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), 4, 200);
      save(); requestDraw();
      return;
    }
    if (!drag) return;
    drag.moved = Math.max(drag.moved, Math.abs(e.offsetX - drag.x0) + Math.abs(e.offsetY - drag.y0));
    // turn the view so the bit of sky that was grabbed stays under the pointer
    const a0 = altAz(drag.dir), a1 = altAz(unproject(currentCam(), e.offsetX, e.offsetY));
    view.az = (view.az + (Math.abs(a0.alt) > 84 ? 0 : clamp(wrap180(a0.az - a1.az), -25, 25)) + 360) % 360;
    view.alt = clamp(view.alt + (a0.alt - a1.alt), -20, 90);
    save(); requestDraw();
  });
  const up = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (drag && drag.moved < 6 && performance.now() - drag.t0 < 500) pick(e.offsetX, e.offsetY, e.pointerType === 'touch');
    if (pointers.size < 2) pinch = null;
    drag = null;
    if (!pointers.size && e.pointerType !== 'touch') hoverAt(e.offsetX, e.offsetY);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { if (!pointers.size) setHover(null); });
  // the mouse over a figure brightens it (only its layer's look changes, so the redraw is one frame)
  function hoverAt(x, y) { setHover(figureAt(x, y)?.abbr ?? null); }
  function setHover(abbr) {
    canvas.style.cursor = abbr ? 'pointer' : '';
    if (abbr === hoverFig) return;
    hoverFig = abbr;
    requestDraw();
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    stopGlide();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    view.fov = clamp(view.fov * Math.exp(dy * (e.ctrlKey ? 0.01 : 0.0012)), 4, 200);
    save(); requestDraw();
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const s = view.fov / 18;
    const keys = {
      ArrowLeft: () => { view.az = (view.az - s + 360) % 360; }, ArrowRight: () => { view.az = (view.az + s) % 360; },
      ArrowUp: () => { view.alt = clamp(view.alt + s, -20, 90); }, ArrowDown: () => { view.alt = clamp(view.alt - s, -20, 90); },
      '+': () => { view.fov = clamp(view.fov / 1.25, 4, 200); }, '=': () => { view.fov = clamp(view.fov / 1.25, 4, 200); },
      '-': () => { view.fov = clamp(view.fov * 1.25, 4, 200); },
      Escape: () => { sel = null; armed = null; closePanels(); showInfo(); },
    };
    if (!keys[e.key]) return;
    e.preventDefault(); stopGlide(); keys[e.key](); save(); requestDraw();
  });
  // A tap or click: a planet or a node first, then a star, then a figure. Over a figure a star
  // counts only right on its dot (a tap on the figure's body is for the figure). A click on a
  // figure goes there; on a touch screen the first tap picks it and the second goes there.
  function pick(x, y, touch = false) {
    const fig = figureAt(x, y);
    let best = null, bestScore = Infinity;
    for (const t of lastFrame?.hits ?? []) {
      const d = Math.hypot(t.x - x, t.y - y);
      if (d > (fig && t.sel.kind === 'star' ? Math.max(4, t.r - 3) : t.r)) continue;
      const score = d + t.prio * 6;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    closePanels();
    if (!best && fig) {
      const again = armed === fig.abbr && sel?.kind === 'con' && sel.abbr === fig.abbr;
      sel = { kind: 'con', abbr: fig.abbr };
      armed = touch && !again ? fig.abbr : null;
      showInfo();
      if (armed) requestDraw();
      else glideTo(fig);
      return;
    }
    armed = null;
    sel = best ? best.sel : null;
    showInfo(); requestDraw();
  }

  // ————— the glide to a figure: centered, filling most of the view —————
  let glide = 0;
  function stopGlide() { if (glide) { cancelAnimationFrame(glide); glide = 0; save(); } }
  function glideTo(f) {
    stopGlide();
    const fr = frameNow();
    const v = rotate(fr.eqjHor, f.mid, new Float64Array(3));
    // the zoom at which its reach fills FIG_FILL of the shorter side (stereographic: r = 2·scale·tan(θ/2))
    const fov = clamp(4 * Math.atan(Math.tan(f.reach / 2) / FIG_FILL) * R2D, 20, 100);
    const from = { az: view.az, alt: view.alt, fov: view.fov };
    view.fov = fov;
    const phone = W < 600, narrow = !phone && W < 1012;  // clear of the detail panel, as find() does
    aim(v, narrow ? (W - 312) / 2 / W : 0.5, phone ? 0.27 : 0.5);
    const to = { az: view.az, alt: view.alt, fov: view.fov };
    Object.assign(view, from);
    if (altAz(v).alt < 0 && F.ground) toast('Below the horizon at this moment');
    if (calm.matches) { Object.assign(view, to); save(); requestDraw(); return; }
    const t0 = performance.now(), turn = wrap180(to.az - from.az);
    const frame = (now) => {
      if (!canvas.isConnected) { glide = 0; return; }
      const k = clamp((now - t0) / GLIDE_MS, 0, 1);
      const s = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;   // ease in and out
      view.az = (from.az + turn * s + 360) % 360;
      view.alt = from.alt + (to.alt - from.alt) * s;
      view.fov = from.fov * (to.fov / from.fov) ** s;
      if (!T.playing) draw(); else requestDraw();
      if (k < 1) glide = requestAnimationFrame(frame);
      else { glide = 0; save(); }
    };
    glide = requestAnimationFrame(frame);
  }

  // ————— start —————
  const back = carry;                            // Play left running on the last visit carries on from there
  carry = null;
  if (back) {
    held = back.held; driftOn = back.drift; playFrom = back.from; birth = back.birth;
    T.ms = back.ms; T.live = false;
    setPlace(back.place);
  }
  refreshEngine();
  requestDraw();
  if (back) play(); else startLive();
  loadCatalog().then(() => { if (!page.isConnected) return; drawLayers(); fillFind(); requestDraw(); });
}
