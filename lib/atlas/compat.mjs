// ============================================================
// Compatibility the North Indian way: Ashtakoota, the 36-point guna
// milan of the two natal Moons, and Mangal (Kuja) dosha counted from
// each chart's lagna, Moon and Venus. Sidereal (Lahiri) throughout.
//
// What every source read agrees on (Muhurta Chintamani vv. 21–34 with
// Mahidhar Sharma's tables; Drik Panchang; AstroSage; Prokerala; Raman's
// Muhurtha): the Varna, Tara, Graha Maitri, Bhakoot and Nadi rules, and
// the nakshatra lists behind Yoni, Gana and Nadi. Three things differ
// between tools, and the desk states its choice: the Vashya grid (the
// one with the 1.5 cells Drik Panchang describes), which way the Gana
// grid runs (Prokerala's, the classical direction), and four Yoni cells
// (Horse–Deer, Tiger–, Rat– and Buffalo–Lion). With these tables the
// published scores of Prokerala, AstroSage, RoxyAPI and Divine API come
// out exactly.
//
// Varna, Vashya and Gana score by role, the groom's side and the
// bride's. The desk records no gender, so both readings are computed.
// Doshas are scored the way the tools print them; the cancellations the
// texts give are listed as notes, never applied.
//
// Past the Moons (2026-11-28): how long each recorded birth time holds
// (the moments the Moon, the lagna and the navamsa lagna change sign or
// nakshatra, searched on the ephemeris), where each person's lagna,
// Moon and Venus fall in the other's chart (D1 and D9, from the lagna
// and from the Moon), and Jaimini's spouse markers: the other's lagna or
// Moon on the Upapada, the 7th from it, or the Darakaraka's sign.
// ============================================================
import { SIGNS, SIGN_LORDS } from '../engine/jyotish.js';
import { positions, ayanamsa, ascendant, norm360 } from '../engine/ephemeris.js';
import { GANA } from './nakshatra-meta.mjs';

const NAK_SPAN = 360 / 27;
const NAK_NAMES = [
  'Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu', 'Pushya', 'Ashlesha',
  'Magha', 'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha',
  'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha', 'Purva Bhadrapada',
  'Uttara Bhadrapada', 'Revati',
];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ord = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

// — Varna (1): the Moon sign's element; the groom's rank at least the bride's —
const VARNA = { 4: 'Brahmin', 3: 'Kshatriya', 2: 'Vaishya', 1: 'Shudra' };
const varnaRank = (sign) => [3, 2, 1, 4][sign % 4];   // fire, earth, air, water

// — Vashya (2): five groups, Sagittarius and Capricorn split at 15° —
const VASHYA_NAMES = ['Chatushpada', 'Manava', 'Jalachara', 'Vanachara', 'Keeta'];
function vashyaGroup(sign, deg) {
  if (sign === 8) return deg < 15 ? 1 : 0;   // Sagittarius: human, then four-legged
  if (sign === 9) return deg < 15 ? 0 : 2;   // Capricorn: four-legged, then water
  return [0, 0, 1, 2, 3, 1, 1, 4, null, null, 1, 2][sign];
}
// groom rows × bride columns, in VASHYA_NAMES order (AstroYogi / InstaAstro)
export const VASHYA = [
  [2, 1, 1, 1.5, 1],
  [1, 2, 1.5, 0, 1],
  [1, 1.5, 2, 1, 1],
  [0, 0, 0, 2, 0],
  [1, 1, 1, 0, 2],
];

// — Tara (3): counted both ways; the 3rd, 5th and 7th of each nine are the bad ones —
const TARAS = ['Janma', 'Sampat', 'Vipat', 'Kshema', 'Pratyari', 'Sadhaka', 'Vadha', 'Mitra', 'Parama Mitra'];
function tara(from, to) {
  const count = ((to - from + 27) % 27) + 1;
  const r = count % 9 || 9;
  return { count, name: TARAS[r - 1], good: r !== 3 && r !== 5 && r !== 7 };
}

// — Yoni (4): each nakshatra's animal and sex (Muhurta Chintamani vv. 25–26) —
const ANIMALS = ['Horse', 'Elephant', 'Sheep', 'Serpent', 'Dog', 'Cat', 'Rat', 'Cow', 'Buffalo', 'Tiger', 'Deer', 'Monkey', 'Mongoose', 'Lion'];
const YONI = [
  [0, 'M'], [1, 'M'], [2, 'F'], [3, 'M'], [3, 'F'], [4, 'F'], [5, 'F'], [2, 'M'], [5, 'M'],
  [6, 'M'], [6, 'F'], [7, 'M'], [8, 'F'], [9, 'F'], [8, 'M'], [9, 'M'], [10, 'F'], [10, 'M'],
  [4, 'M'], [11, 'M'], [12, 'M'], [11, 'F'], [13, 'F'], [0, 'F'], [13, 'M'], [7, 'F'], [1, 'F'],
];
// symmetric, ANIMALS order; the seven 0 pairs are the classical sworn enemies (v. 26)
export const YONI_POINTS = [
  [4, 2, 2, 3, 2, 2, 2, 1, 0, 1, 3, 3, 2, 1],
  [2, 4, 3, 3, 2, 2, 2, 2, 3, 1, 2, 3, 2, 0],
  [2, 3, 4, 2, 1, 2, 1, 3, 3, 1, 2, 0, 3, 1],
  [3, 3, 2, 4, 2, 1, 1, 1, 1, 2, 2, 2, 0, 2],
  [2, 2, 1, 2, 4, 2, 1, 2, 2, 1, 0, 2, 1, 1],
  [2, 2, 2, 1, 2, 4, 0, 2, 2, 1, 3, 3, 2, 1],
  [2, 2, 1, 1, 1, 0, 4, 2, 2, 2, 2, 2, 1, 2],
  [1, 2, 3, 1, 2, 2, 2, 4, 3, 0, 3, 2, 2, 1],
  [0, 3, 3, 1, 2, 2, 2, 3, 4, 1, 2, 2, 2, 1],
  [1, 1, 1, 2, 1, 1, 2, 0, 1, 4, 1, 1, 2, 1],
  [3, 2, 2, 2, 0, 3, 2, 3, 2, 1, 4, 2, 2, 1],
  [3, 3, 0, 2, 2, 3, 2, 2, 2, 1, 2, 4, 3, 2],
  [2, 2, 3, 0, 1, 2, 1, 2, 2, 2, 2, 3, 4, 2],
  [1, 0, 1, 2, 1, 1, 2, 1, 1, 1, 1, 2, 2, 4],
];

// — Graha Maitri (5): the natural friendships of the two Moon-sign lords —
const NATURAL = {
  sun: { friends: ['moon', 'mars', 'jupiter'], enemies: ['venus', 'saturn'] },
  moon: { friends: ['sun', 'mercury'], enemies: [] },
  mars: { friends: ['sun', 'moon', 'jupiter'], enemies: ['mercury'] },
  mercury: { friends: ['sun', 'venus'], enemies: ['moon'] },
  jupiter: { friends: ['sun', 'moon', 'mars'], enemies: ['mercury', 'venus'] },
  venus: { friends: ['mercury', 'saturn'], enemies: ['sun', 'moon'] },
  saturn: { friends: ['mercury', 'venus'], enemies: ['sun', 'moon', 'mars'] },
};
const relation = (a, b) => (NATURAL[a].friends.includes(b) ? 'f' : NATURAL[a].enemies.includes(b) ? 'e' : 'n');
const MAITRI = { ff: 5, fn: 4, nf: 4, nn: 3, fe: 1, ef: 1, ne: 0.5, en: 0.5, ee: 0 };
const MAITRI_READS = { ff: 'mutual friends', fn: 'a friend and a neutral', nf: 'a friend and a neutral', nn: 'both neutral', fe: 'a friend one way, an enemy the other', ef: 'a friend one way, an enemy the other', ne: 'a neutral and an enemy', en: 'a neutral and an enemy', ee: 'mutual enemies' };
export function grahaMaitri(a, b) {
  if (a === b) return { points: 5, reads: 'the same lord' };
  const k = relation(a, b) + relation(b, a);
  return { points: MAITRI[k], reads: MAITRI_READS[k] };
}
const friendly = (a, b) => a === b || grahaMaitri(a, b).points >= 4;

// — Gana (6): groom rows × bride columns: Deva, Manushya, Rakshasa (Prokerala's way round) —
const GANAS = ['Deva', 'Manushya', 'Rakshasa'];
export const GANA_POINTS = [
  [6, 6, 0],
  [5, 6, 0],
  [1, 0, 6],
];

// — Bhakoot (7): the two Moon signs counted from each other —
const BAD_BHAKOOT = { 2: '2nd and 12th', 12: '2nd and 12th', 5: '5th and 9th', 9: '5th and 9th', 6: '6th and 8th', 8: '6th and 8th' };

// — Nadi (8): Adi, Madhya, Antya, zigzagging through the 27 —
const nadiOf = (nak) => ['Adi', 'Madhya', 'Antya', 'Antya', 'Madhya', 'Adi'][nak % 6];

/** The Moon facts the kootas read, from a cast. */
function moonOf(cast) {
  const m = cast.vedic.planets.find((p) => p.body === 'moon');
  return { sign: m.sign, deg: m.degInSign, nak: m.nakshatra.index, lon: m.siderealLon, speed: m.speed, lord: SIGN_LORDS[m.sign] };
}

/** The eight kootas with G in the groom's place and B in the bride's. */
export function ashtakoota(G, B) {
  const vg = vashyaGroup(G.sign, G.deg), vb = vashyaGroup(B.sign, B.deg);
  const tb = tara(B.nak, G.nak), tg = tara(G.nak, B.nak);   // from the bride's star, from the groom's
  const [yg, sg] = YONI[G.nak], [yb, sb] = YONI[B.nak];
  const gm = grahaMaitri(G.lord, B.lord);
  const gg = GANAS.indexOf(GANA[G.nak]), gb = GANAS.indexOf(GANA[B.nak]);
  const d = ((G.sign - B.sign + 12) % 12) + 1;
  const ng = nadiOf(G.nak), nb = nadiOf(B.nak);
  const kootas = [
    {
      key: 'varna', name: 'Varna', max: 1, points: varnaRank(G.sign) >= varnaRank(B.sign) ? 1 : 0,
      groom: VARNA[varnaRank(G.sign)], bride: VARNA[varnaRank(B.sign)],
      note: varnaRank(G.sign) >= varnaRank(B.sign) ? 'the groom’s varna is the same or higher' : 'the groom’s varna is lower',
    },
    {
      key: 'vashya', name: 'Vashya', max: 2, points: VASHYA[vg][vb],
      groom: VASHYA_NAMES[vg], bride: VASHYA_NAMES[vb], note: vg === vb ? 'the same group' : '',
    },
    {
      key: 'tara', name: 'Tara', max: 3, points: (tb.good ? 1.5 : 0) + (tg.good ? 1.5 : 0),
      groom: NAK_NAMES[G.nak], bride: NAK_NAMES[B.nak],
      note: `${tb.name} (${ord(tb.count)} from the bride’s star) · ${tg.name} (${ord(tg.count)} from the groom’s)`,
    },
    {
      key: 'yoni', name: 'Yoni', max: 4, points: YONI_POINTS[yg][yb],
      groom: `${ANIMALS[yg]} (${sg})`, bride: `${ANIMALS[yb]} (${sb})`,
      note: yg === yb ? 'the same animal' : YONI_POINTS[yg][yb] === 0 ? 'sworn enemies' : '',
    },
    {
      key: 'maitri', name: 'Graha Maitri', max: 5, points: gm.points,
      groom: cap(G.lord), bride: cap(B.lord), note: gm.reads,
    },
    {
      key: 'gana', name: 'Gana', max: 6, points: GANA_POINTS[gg][gb],
      groom: GANAS[gg], bride: GANAS[gb], note: GANA_POINTS[gg][gb] === 0 ? 'Gana dosha' : '',
    },
    {
      key: 'bhakoot', name: 'Bhakoot', max: 7, points: BAD_BHAKOOT[d] ? 0 : 7,
      groom: SIGNS[G.sign], bride: SIGNS[B.sign],
      note: d === 1 ? 'the same sign' : BAD_BHAKOOT[d] ? `${BAD_BHAKOOT[d]} from each other · Bhakoot dosha`
        : d === 7 ? '7th from each other' : `${ord(Math.min(d, 14 - d))} and ${ord(Math.max(d, 14 - d))} from each other`,
    },
    {
      key: 'nadi', name: 'Nadi', max: 8, points: ng === nb ? 0 : 8,
      groom: ng, bride: nb, note: ng === nb ? `both ${ng} · Nadi dosha` : '',
    },
  ];
  return { total: kootas.reduce((s, k) => s + k.points, 0), kootas: kootas.map((k) => ({ ...k, theme: KOOTA_THEMES[k.key] })) };
}

// — what each koota is read for, in the plain glosses the common tools print —
export const KOOTA_THEMES = {
  varna: 'ego and work', vashya: 'attraction and who leads', tara: 'fortune and well-being',
  yoni: 'intimacy and instinct', maitri: 'how the minds get along', gana: 'temperament',
  bhakoot: 'love and shared prosperity', nadi: 'health and children',
};

/** Where the two Moons agree (full points), partly agree, and rub (no points). */
export function kootaGroups(kootas) {
  return {
    agree: kootas.filter((k) => k.points === k.max),
    partly: kootas.filter((k) => k.points > 0 && k.points < k.max),
    rub: kootas.filter((k) => k.points === 0),
  };
}

// — Mangal dosha: Mars in the 1st, 2nd, 4th, 7th, 8th or 12th from the lagna, Moon or Venus —
const MANGAL_HOUSES = new Set([1, 2, 4, 7, 8, 12]);
// Raman: Mars in these signs in these houses raises no dosha
const MANGAL_SIGN_EXCEPT = { 2: [2, 5], 12: [1, 6], 4: [0, 7], 7: [9, 3], 8: [8, 11] };
export const MANGAL_FROM = { lagna: 'the lagna', moon: 'the Moon', venus: 'Venus' };
export const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

function mangalOf(cast, name) {
  const P = (b) => cast.vedic.planets.find((p) => p.body === b);
  const mars = P('mars'), jup = P('jupiter'), moon = P('moon'), venus = P('venus');
  const at = (refSign) => {
    if (refSign === null) return null;
    const house = ((mars.sign - refSign + 12) % 12) + 1;
    return { house, dosha: MANGAL_HOUSES.has(house) };
  };
  const out = {
    lagna: cast.meta.timeUnknown ? null : at(cast.vedic.ascendant.sign),
    moon: at(moon.sign),
    venus: at(venus.sign),
  };
  out.from = ['lagna', 'moon', 'venus'].filter((k) => out[k]?.dosha);
  out.present = out.from.length > 0;
  // the cancellations the texts give, listed for the reader to weigh
  out.notes = [];
  if (out.present) {
    const mSign = SIGNS[mars.sign];
    if (mars.sign === 4 || mars.sign === 10) out.notes.push(`${name}’s Mars is in ${mSign}, where Raman says it raises no dosha in any house`);
    for (const k of out.from) {
      const hs = out[k].house;
      if (MANGAL_SIGN_EXCEPT[hs]?.includes(mars.sign)) out.notes.push(`${name}’s Mars is in ${mSign} in the ${ord(hs)} from ${MANGAL_FROM[k]}, which Raman exempts`);
    }
    if (mars.sign === jup.sign) out.notes.push(`${name}’s Mars is joined by Jupiter (Raman)`);
    if (mars.sign === moon.sign) out.notes.push(`${name}’s Mars is joined by the Moon (Raman)`);
    const fromJup = ((mars.sign - jup.sign + 12) % 12) + 1;
    if ([5, 7, 9].includes(fromJup)) out.notes.push(`Jupiter aspects ${name}’s Mars, its ${ord(fromJup)}-house aspect (AstroSage, Prokerala)`);
  }
  return out;
}

/** Where a noon cast's Moon could be: up to half a day either side. */
function noonMoonRange(cast, name) {
  if (!cast.meta.timeUnknown) return null;
  const m = moonOf(cast);
  const half = Math.abs(m.speed) * 0.5;
  const lo = (m.lon - half + 360) % 360, hi = (m.lon + half) % 360;
  const naks = [...new Set([Math.floor(lo / NAK_SPAN), m.nak, Math.floor(hi / NAK_SPAN)])].map((i) => NAK_NAMES[i]);
  const signs = [...new Set([Math.floor(lo / 30), m.sign, Math.floor(hi / 30)])].map((i) => SIGNS[i]);
  if (naks.length === 1 && signs.length === 1) {
    return `${name} has no birth time, but the Moon stays in ${naks[0]} (${signs[0]}) all that day, so the score holds`;
  }
  return `${name} has no birth time, and across that day the Moon moves through ${naks.join(' and ')}`
    + (signs.length > 1 ? ` (${signs.join(' into ')})` : '')
    + ': the kootas read from the noon Moon, and could differ';
}

// — how long a recorded birth time holds —
const MIN = 60e3;
const NAV = 10 / 3;   // one navamsa, 3°20′
const wrap180 = (d) => (((d % 360) + 540) % 360) - 180;
const moonLonAt = (t) => { const d = new Date(t); return norm360(positions(d).bodies.moon.lon - ayanamsa(d)); };
const ascLonAt = (lat, lon) => (t) => { const d = new Date(t); return norm360(ascendant(d, lat, lon).asc.lon - ayanamsa(d)); };

/** The moment the forward-moving longitude lonAt(t) reaches `target`, from t0 + a first guess (Newton steps). */
function reach(lonAt, target, t0, guess) {
  let t = t0 + guess;
  for (let i = 0; i < 20; i++) {
    const rate = wrap180(lonAt(t + MIN) - lonAt(t)) / MIN;
    const step = wrap180(lonAt(t) - target) / rate;
    t -= step;
    if (Math.abs(step) < 15e3) break;
  }
  return t;
}

/** When a point entered its span [lo, hi) and when it leaves it, around the birth moment t0. */
const ahead = (a, b) => (((b - a) % 360) + 360) % 360;   // degrees forward from a to b
function crossings(lonAt, t0, lo, hi) {
  const l0 = lonAt(t0);
  const rate = wrap180(lonAt(t0 + MIN) - l0) / MIN;
  return {
    from: reach(lonAt, lo, t0, -ahead(lo, l0) / rate),
    to: reach(lonAt, hi % 360, t0, ahead(l0, hi) / rate),
  };
}

/** A moment as the person's own clock reads it, and how many days off the birth date. */
function clockOf(t, meta) {
  const tz = meta.input.tz;
  const fmt = tz
    ? new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    : new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(fmt.formatToParts(new Date(tz ? t : t + (meta.offsetMinutes ?? 0) * MIN)).map((x) => [x.type, x.value]));
  return { time: `${p.hour}:${p.minute}`, day: Math.round((Date.parse(`${p.year}-${p.month}-${p.day}`) - Date.parse(meta.input.date)) / 86400e3) };
}

/** A window as clock times, rounded inward to the minute. */
function windowOf(lonAt, cast, lo, hi) {
  const t0 = Date.parse(cast.meta.utc);
  const { from, to } = crossings(lonAt, t0, lo, hi);
  const f = Math.ceil(from / MIN) * MIN, e = Math.floor(to / MIN) * MIN;
  return {
    from: new Date(f).toISOString(), to: new Date(e).toISOString(),
    fromClock: clockOf(f, cast.meta), toClock: clockOf(e, cast.meta),
    minutesBefore: Math.round((t0 - f) / MIN), minutesAfter: Math.round((e - t0) / MIN),
  };
}

/** The span of Moon longitudes the kootas read the same: its nakshatra, its sign, and Vashya's 15° split. */
function scoreSpan(lon) {
  const nakLo = Math.floor(lon / NAK_SPAN) * NAK_SPAN, signLo = Math.floor(lon / 30) * 30;
  let lo = Math.max(nakLo, signLo), hi = Math.min(nakLo + NAK_SPAN, signLo + 30);
  const sign = signLo / 30, half = lon - signLo < 15;
  if (sign === 8 || sign === 9) { if (half) hi = Math.min(hi, signLo + 15); else lo = Math.max(lo, signLo + 15); }
  const where = sign === 8 || sign === 9 ? `the ${half ? 'first' : 'second'} half of ${SIGNS[sign]}` : SIGNS[sign];
  return { lo, hi, while: `${NAK_NAMES[Math.floor(lon / NAK_SPAN)]}, ${where}` };
}

/** How long each read holds around the recorded time: the score, the lagna, the navamsa lagna and Moon. */
function timingOf(cast, name) {
  if (cast.meta.timeUnknown) return { name, time: null, note: noonMoonRange(cast, name) };
  const { lat, lon, time } = cast.meta.input;
  const moon = moonOf(cast).lon, asc = cast.vedic.ascendant.siderealLon, ascAt = ascLonAt(lat, lon);
  const span = scoreSpan(moon);
  const step = (x, w) => Math.floor(x / w) * w;
  return {
    name, time,
    score: { ...windowOf(moonLonAt, cast, span.lo, span.hi), while: span.while },
    lagna: windowOf(ascAt, cast, step(asc, 30), step(asc, 30) + 30),
    navLagna: windowOf(ascAt, cast, step(asc, NAV), step(asc, NAV) + NAV),
    navMoon: windowOf(moonLonAt, cast, step(moon, NAV), step(moon, NAV) + NAV),
  };
}

// — the two charts read against each other —
const planet = (cast, body) => cast.vedic.planets.find((p) => p.body === body);
const houseOf = (sign, from) => (sign === null || from === null ? null : ((sign - from + 12) % 12) + 1);

/** Lagna, Moon and Venus in D1 and D9. No birth time: the lagna and the navamsa Moon move too fast to guess. */
function pointsOf(cast) {
  const none = !!cast.meta.timeUnknown, D9 = cast.vedic.vargas.D9;
  return {
    lagna: { d1: none ? null : cast.vedic.ascendant.sign, d9: none ? null : D9.asc.sign },
    moon: { d1: planet(cast, 'moon').sign, d9: none ? null : D9.moon.sign },
    venus: { d1: planet(cast, 'venus').sign, d9: D9.venus.sign },
  };
}

/** X's lagna, Moon and Venus in Y's chart: houses counted whole-sign from Y's lagna and Y's Moon. */
export function placements(X, Y) {
  const x = pointsOf(X), y = pointsOf(Y);
  const at = (sign, chart) => ({
    sign, signName: sign === null ? null : SIGNS[sign],
    fromLagna: houseOf(sign, y.lagna[chart]), fromMoon: houseOf(sign, y.moon[chart]),
  });
  return [['lagna', 'Lagna'], ['moon', 'Moon'], ['venus', 'Venus']].map(([key, label]) => ({
    key, label, d1: at(x[key].d1, 'd1'), d9: at(x[key].d9, 'd9'),
  }));
}

/** X's lagna and Moon against Y's Upapada, the 7th from it and the sign of Y's Darakaraka (D1). */
export function spouseMarkers(X, Y, nameX, nameY) {
  if (Y.meta.timeUnknown) return { refs: null, hits: [], withheld: `${nameY} has no birth time, so there is no Upapada or Darakaraka to check against` };
  const ul = Y.vedic.upapada.ul.sign, ul7 = (ul + 6) % 12;
  const dk = Y.vedic.karakas.ranked.find((k) => k.karaka === 'DK').body;
  const dkSign = dk === 'rahu' || dk === 'ketu' ? Y.vedic.nodes[dk].sign : planet(Y, dk).sign;
  const refs = [
    ['ul', `${nameY}’s Upapada`, ul],
    ['ul7', `the 7th from ${nameY}’s Upapada`, ul7],
    ['dk', `the sign of ${nameY}’s Darakaraka, ${cap(dk)}`, dkSign],
  ];
  const hits = [];
  for (const [point, label, sign] of [['lagna', 'lagna', X.meta.timeUnknown ? null : X.vedic.ascendant.sign], ['moon', 'Moon', planet(X, 'moon').sign]]) {
    if (sign === null) continue;
    for (const [ref, refLabel, refSign] of refs) {
      if (sign === refSign) hits.push({ point, ref, sign, text: `${nameX}’s ${label} is in ${SIGNS[sign]}, ${refLabel}` });
    }
  }
  return {
    refs: { ul: { sign: ul, signName: SIGNS[ul] }, ul7: { sign: ul7, signName: SIGNS[ul7] }, dk: { body: dk, sign: dkSign, signName: SIGNS[dkSign] } },
    hits, withheld: null, timeUnknown: !!X.meta.timeUnknown,
  };
}

/** Who sits in the groom's place: a man and a woman fix it; anything else reads both ways round. */
export function rolesOf(gA, gB, nameA, nameB) {
  if (gA === 'male' && gB === 'female') return { groom: 'a', why: `${nameA} is a man and ${nameB} a woman` };
  if (gA === 'female' && gB === 'male') return { groom: 'b', why: `${nameB} is a man and ${nameA} a woman` };
  const unset = [[gA, nameA], [gB, nameB]].filter(([g]) => !g).map(([, n]) => n);
  return {
    groom: null,
    why: unset.length
      ? `${andList(unset)} ${unset.length > 1 ? 'have' : 'has'} no gender set, so both readings are shown`
      : 'the classical tables score a man and a woman, so for this pair both readings are shown',
  };
}

/** Ashtakoota both ways round, Mangal dosha for each, and the notes the texts give. */
export function compatibility(castA, castB, nameA = 'The first person', nameB = 'The second person', genders = {}) {
  const A = moonOf(castA), B = moonOf(castB);
  const readings = [{ groom: 'a', ...ashtakoota(A, B) }, { groom: 'b', ...ashtakoota(B, A) }];
  const notes = [];
  const nadiSame = nadiOf(A.nak) === nadiOf(B.nak);
  const bhakootBad = readings[0].kootas.find((k) => k.key === 'bhakoot').points === 0;
  const taraClean = readings[0].kootas.find((k) => k.key === 'tara').points === 3;
  const lordsAre = grahaMaitri(A.lord, B.lord).reads;
  const clean = !nadiSame && taraClean ? 'Nadi and Tara are both clean' : nadiSame && !taraClean ? 'neither Nadi nor Tara is clean'
    : nadiSame ? 'Tara is clean but Nadi is not' : 'Nadi is clean but Tara is not';
  if (nadiSame) {
    if ((A.nak === B.nak && A.sign !== B.sign) || (A.sign === B.sign && A.nak !== B.nak)) {
      notes.push('Nadi dosha: the same nakshatra in different signs, or the same sign with different nakshatras, cancels it (Jyotirnibandha)');
    }
    const narada = ['Rohini', 'Ardra', 'Magha', 'Pushya', 'Vishakha', 'Shravana', 'Bharani', 'Uttara Bhadrapada'];
    const piyusha = ['Rohini', 'Ardra', 'Mrigashira', 'Krittika', 'Pushya', 'Shravana', 'Revati', 'Uttara Bhadrapada'];
    for (const [list, src] of [[narada, 'Narada Samhita'], [piyusha, 'the Piyushadhara commentary']]) {
      const hit = [...new Set([NAK_NAMES[A.nak], NAK_NAMES[B.nak]])].filter((n) => list.includes(n));
      if (hit.length) notes.push(`Nadi dosha: ${src} lists ${hit.join(' and ')} among the nakshatras free of it`);
    }
    if (A.lord === B.lord) notes.push(`Nadi dosha: both Moon signs are ruled by ${cap(A.lord)}, which Muhurta Ganapati counts as cancelling it`);
    else if (friendly(A.lord, B.lord)) notes.push(`Nadi dosha: Muhurta Ganapati cancels it when the Moon-sign lords are friends; here ${cap(A.lord)} and ${cap(B.lord)} are ${lordsAre}`);
  }
  if (bhakootBad) {
    if (A.lord === B.lord) notes.push(`Bhakoot dosha: both Moon signs are ruled by ${cap(A.lord)}, which cancels it (Muhurta Chintamani 32)`);
    else if (friendly(A.lord, B.lord)) {
      notes.push(`Bhakoot dosha: Muhurta Chintamani (32–33) and Raman cancel it when the Moon-sign lords are friends, and the commentary asks for a clean Nadi and Tara as well. Here ${cap(A.lord)} and ${cap(B.lord)} are ${lordsAre}, and ${clean}`);
    }
  }
  if (readings.some((r) => r.kootas.find((k) => k.key === 'gana').points === 0) && friendly(A.lord, B.lord)) {
    notes.push(A.lord === B.lord
      ? `Gana dosha: both Moon signs are ruled by ${cap(A.lord)}, which removes it (Muhurta Chintamani 33)`
      : `Gana dosha: Muhurta Chintamani (33) removes it when the Moon-sign lords are friends; here ${cap(A.lord)} and ${cap(B.lord)} are ${lordsAre}`);
  }
  const ma = mangalOf(castA, nameA), mb = mangalOf(castB, nameB);
  const match = ma.present && mb.present
    ? 'Both charts carry it. Raman, Prokerala and others read that as the two cancelling out.'
    : ma.present || mb.present
      ? `${ma.present ? nameA : nameB} carries it, from ${andList((ma.present ? ma : mb).from.map((k) => MANGAL_FROM[k]))}; ${ma.present ? nameB : nameA} does not.`
      : 'Neither chart carries it.';
  return {
    readings,
    roles: rolesOf(genders.a, genders.b, nameA, nameB),
    mangal: {
      a: ma, b: mb, match,
      rule: 'Mars in the 1st, 2nd, 4th, 7th, 8th or 12th, counted whole-sign from the lagna, the Moon and Venus (Drik Panchang, AstroSage, Prokerala). North Indian practice often leaves out the 2nd and South Indian the 1st. Cancellations are listed, never applied.',
    },
    notes,
    standard: 'Ashtakoota from the sidereal (Lahiri) Moons. Scored as Prokerala and AstroSage print it: a dosha scores 0 and no cancellation is applied, so the texts’ cancellations are listed instead. Tools differ on the Vashya grid, on which way the Gana grid runs and on four Yoni pairs, so a score elsewhere can differ by a point or two.',
    timing: {
      a: timingOf(castA, nameA), b: timingOf(castB, nameB),
      rule: 'Each window is the stretch of clock time around the recorded birth in which that point keeps its sign (and, for the score, its nakshatra and Vashya half). A birth outside it reads differently.',
    },
    cross: {
      aInB: placements(castA, castB), bInA: placements(castB, castA),
      rule: 'Houses counted whole-sign from the other person’s lagna and Moon, in the birth chart (D1) and the navamsa (D9). The 1st is the same sign; the 7th, opposite, is the house of partnership; the 6th, 8th and 12th are the dusthanas. With no birth time the lagna and the navamsa Moon are left out.',
    },
    spouse: {
      aOnB: spouseMarkers(castA, castB, nameA, nameB), bOnA: spouseMarkers(castB, castA, nameB, nameA),
      rule: 'Jaimini’s markers of the spouse: the Upapada (the arudha of the 12th house), the sign 7th from it, and the Darakaraka (the planet with the lowest degree, in the desk’s 8-karaka scheme). The other person’s lagna or Moon on one of them is the classical link, counted in D1. Texture, not a verdict.',
    },
  };
}
