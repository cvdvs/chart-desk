// ============================================================
// The Tropical tab's layers: a chart for any moment and place (the
// solar return), annual profections, and synastry between two people.
//
// Houses are whole-sign from the tropical ascendant throughout, as in
// the natal tropical view. Aspects use the natal grid's rule from
// jyotish.js: the luminaries carry a 10° radius, everything else 7°,
// a pair allows the larger of its two radii, sextiles half of it.
// Profections follow the Hellenistic rule: the year's sign is the
// rising sign moved one sign per completed year, ruled traditionally.
// ============================================================
import { positions, ascendant, norm360 } from '../engine/ephemeris.js';
import { ASPECT_TYPES, SIGNS } from '../engine/jyotish.js';
import { solarReturn, sunTropical, TROPICAL_YEAR } from './varshaphal.mjs';

const BODIES = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
// traditional rulers, Aries → Pisces
const RULER = ['mars', 'venus', 'mercury', 'moon', 'sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'saturn', 'jupiter'];
const iso = (ms) => new Date(ms).toISOString();
const houseFrom = (sign, ascSign) => ((sign - ascSign + 12) % 12) + 1;

/** Tropical positions and angles for a moment and place, shaped like cast.tropical. */
export function tropicalAt(ut, lat, lon, { withAngles = true } = {}) {
  const P = positions(ut);
  const ang = withAngles ? ascendant(ut, lat, lon) : null;
  const ascSign = ang ? Math.floor(norm360(ang.asc.lon) / 30) : null;
  const entry = (key, src) => {
    const l = norm360(src.lon);
    const sign = Math.floor(l / 30);
    return {
      key, lon: l, sign, signName: SIGNS[sign], degInSign: l - sign * 30, retro: !!src.retro,
      speed: src.speed ?? 0, house: ascSign === null ? null : houseFrom(sign, ascSign),
    };
  };
  return {
    zodiac: 'tropical',
    ascendant: ang ? entry('asc', ang.asc) : null,
    mc: ang ? entry('mc', ang.mc) : null,
    bodies: [...BODIES.map((k) => entry(k, P.bodies[k])), entry('rahu', P.bodies.meanNode)],
  };
}

const birthYearOf = (cast) => Number(cast.meta.input.date.slice(0, 4));

/** The birthday whose tropical solar return is running at `now`. */
export function runningReturnYear(cast, now = Date.now()) {
  const birth = Date.parse(cast.meta.utc);
  const natal = cast.tropical.bodies.find((b) => b.key === 'sun').lon;
  // the nearest birthday's return, then one back if it is still to come: the
  // return can fall either side of the mean-year estimate
  let n = Math.max(1, Math.round((now - birth) / TROPICAL_YEAR));
  if (n > 1 && solarReturn(natal, birth + n * TROPICAL_YEAR, sunTropical) > now) n -= 1;
  return birthYearOf(cast) + n;
}

/** The tropical solar return for the birthday in `year`, at the birthplace, with that year's profection. */
export function tropicalReturn(cast, year) {
  const n = year - birthYearOf(cast);
  if (!Number.isInteger(n) || n < 1) throw new Error(`bad year: want one after the birth year ${birthYearOf(cast)}`);
  const b = cast.meta.input;
  const birth = Date.parse(cast.meta.utc);
  const natal = cast.tropical.bodies.find((x) => x.key === 'sun').lon;
  const start = solarReturn(natal, birth + n * TROPICAL_YEAR, sunTropical);
  const end = solarReturn(natal, birth + (n + 1) * TROPICAL_YEAR, sunTropical);
  const timeUnknown = !!cast.meta.timeUnknown;
  const chart = tropicalAt(new Date(start), b.lat, b.lon, { withAngles: !timeUnknown });
  const prof = timeUnknown ? null : (cast.tropical.ascendant.sign + n) % 12;
  return {
    year, completedYears: n, start: iso(start), end: iso(end),
    place: b.place ?? `${b.lat}, ${b.lon}`,
    chart,
    profection: prof === null ? null : { house: (n % 12) + 1, sign: SIGNS[prof], lordOfYear: RULER[prof] },
    caveats: timeUnknown
      ? ['no birth time: the natal Sun is only known to about half a degree, so the return moment is uncertain by up to ~12 hours; the return\'s angles and houses, and the profection, are withheld']
      : [],
  };
}

const radius = (key) => (key === 'sun' || key === 'moon' ? 10 : 7);
const sep = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

/** Aspects between two tropical charts, each pair once, tightest first. */
export function crossAspects(ta, tb) {
  // the North Node only: the South Node sits opposite it, so it would only
  // repeat every node aspect in mirror image
  const pts = (t) => [...t.bodies.filter((x) => x.key !== 'ketu'), ...(t.ascendant ? [t.ascendant, t.mc] : [])];
  const out = [];
  for (const x of pts(ta)) {
    for (const y of pts(tb)) {
      if ((x.key === 'asc' || x.key === 'mc') && (y.key === 'asc' || y.key === 'mc')) continue;
      const d = sep(x.lon, y.lon);
      for (const a of ASPECT_TYPES) {
        const allow = Math.max(radius(x.key), radius(y.key)) * (a.type === 'sextile' ? 0.5 : 1);
        const orb = Math.abs(d - a.angle);
        if (orb <= allow) out.push({ a: x.key, b: y.key, type: a.type, angle: a.angle, orb });
      }
    }
  }
  return out.sort((p, q) => p.orb - q.orb);
}

/** Synastry: the aspects between the two charts, and each one's bodies in the other's houses. */
export function synastry(castA, castB) {
  const A = castA.tropical, B = castB.tropical;
  const overlay = (from, into) => (into.ascendant
    ? from.bodies.filter((x) => x.key !== 'ketu').map((x) => ({ key: x.key, sign: x.signName, house: houseFrom(x.sign, into.ascendant.sign) }))
    : null);
  return {
    aspects: crossAspects(A, B),
    aInB: overlay(A, B),   // null when B has no birth time
    bInA: overlay(B, A),
    caveats: [
      castA.meta.timeUnknown ? 'the first person has no birth time: no angles, and no house overlay into their chart' : null,
      castB.meta.timeUnknown ? 'the second person has no birth time: no angles, and no house overlay into their chart' : null,
    ].filter(Boolean),
  };
}
