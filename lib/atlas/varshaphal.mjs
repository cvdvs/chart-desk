// ============================================================
// Varshaphal, the Tajika annual chart: the chart for the moment
// the Sun returns to its exact natal SIDEREAL longitude (Varsha
// Pravesh), cast for the birthplace, with the year's Muntha.
//
// The sidereal return lands later than the tropical one by about
// 20 minutes per year of age (the ayanamsa grows ~50″ a year), so
// at 30 it is ~10 hours later and the year's rising sign differs.
// `solarReturn` takes either Sun, so the tropical return shares it.
//
// "year" names the birthday that opens the annual chart: year Y is
// the return that begins the native's (Y − birth year + 1)th year,
// even when a late-December birthday's return falls on 1 January.
//
// The sidereal Sun here is the engine's own, and its return moments
// match Swiss Ephemeris's default sidereal Sun (and so Rao's JHora
// charts) within half a minute on his published examples. Tools that
// keep nutation in the sidereal Sun (Prokerala) land 4–7 minutes later.
//
// Within the year: the Mudda dasha (Hāyanaratna 7.9, Rao §30.3), and the
// five candidates for the year lord. Sources agree on the five and
// disagree on how to pick between them, so the desk lists, not picks.
// ============================================================
import { positions, ayanamsa, norm360 } from '../engine/ephemeris.js';
import { buildVedicChart, SIGNS, SIGN_LORDS } from '../engine/jyotish.js';

const DAY = 86400e3;
export const SIDEREAL_YEAR = 365.256363 * DAY;
export const TROPICAL_YEAR = 365.242190 * DAY;
const wrap180 = (d) => (((d % 360) + 540) % 360) - 180;
const iso = (ms) => new Date(ms).toISOString();

export const sunSidereal = (ms) => { const d = new Date(ms); return norm360(positions(d).bodies.sun.lon - ayanamsa(d)); };
export const sunTropical = (ms) => positions(new Date(ms)).bodies.sun.lon;

/** The moment near `guess` when the Sun (as `sunLon` measures it) is back at `target`, to the second. */
export function solarReturn(target, guess, sunLon = sunSidereal) {
  let a = guess - 4 * DAY, b = guess + 4 * DAY;
  const f = (t) => wrap180(sunLon(t) - target);
  if (!(f(a) < 0 && f(b) > 0)) throw new Error('solar return not found near the birthday');
  while (b - a > 1000) {
    const m = (a + b) / 2;
    if (f(m) < 0) a = m; else b = m;
  }
  return Math.round((a + b) / 2);
}

const birthYearOf = (cast) => Number(cast.meta.input.date.slice(0, 4));

// Vimshottari order from Ashwini's lord, and each lord's years (of 120)
const VIM = ['ketu', 'venus', 'sun', 'moon', 'mars', 'rahu', 'jupiter', 'saturn', 'mercury'];
const VIM_YEARS = { ketu: 7, venus: 20, sun: 6, moon: 10, mars: 7, rahu: 18, jupiter: 16, saturn: 19, mercury: 17 };

/**
 * The Mudda dasha in 360 parts of the year. The first lord is the natal
 * Moon's nakshatra lord moved on one lord per completed year; it runs only
 * the share of the nakshatra the Moon had left at birth (`unrun`), and the
 * share already run closes the year. A lord's full period is its
 * Vimshottari years × 3 parts (120 years → 360).
 */
export function muddaParts(nakIndex, completedYears, unrun) {
  const first = (nakIndex + completedYears) % 9;
  const lord0 = VIM[first];
  const out = [{ lord: lord0, parts: unrun * 3 * VIM_YEARS[lord0], part: unrun < 1 ? 'balance' : 'full' }];
  for (let k = 1; k < 9; k++) {
    const lord = VIM[(first + k) % 9];
    out.push({ lord, parts: 3 * VIM_YEARS[lord], part: 'full' });
  }
  if (unrun < 1) out.push({ lord: lord0, parts: (1 - unrun) * 3 * VIM_YEARS[lord0], part: 'rest' });
  return out;
}

// the tri-rasi lords of the year lagna's sign, by day and by night
// (Nilakanthi 1.60 = Hayanaratna 5.7's "Yavana" table = Rao's Table 73)
export const TRI_RASI = {
  day: ['sun', 'venus', 'saturn', 'venus', 'jupiter', 'moon', 'mercury', 'mars', 'saturn', 'mars', 'jupiter', 'moon'],
  night: ['jupiter', 'moon', 'mercury', 'mars', 'sun', 'venus', 'saturn', 'venus', 'saturn', 'mars', 'jupiter', 'moon'],
};

/** The year (birthday) whose annual chart is running at `now`. */
export function runningYear(cast, now = Date.now()) {
  const birth = Date.parse(cast.meta.utc);
  const natal = cast.vedic.planets.find((p) => p.body === 'sun').siderealLon;
  // the nearest birthday's return, then one back if it is still to come: the
  // return can fall either side of the mean-year estimate
  let n = Math.max(1, Math.round((now - birth) / SIDEREAL_YEAR));
  if (n > 1 && solarReturn(natal, birth + n * SIDEREAL_YEAR) > now) n -= 1;
  return birthYearOf(cast) + n;
}

/** The annual chart for the birthday in `year`. */
export function varshaphal(cast, year) {
  const birthYear = birthYearOf(cast);
  const n = year - birthYear;
  if (!Number.isInteger(n) || n < 1) throw new Error(`bad year: want one after the birth year ${birthYear}`);
  const b = cast.meta.input;
  const birth = Date.parse(cast.meta.utc);
  const natalSun = cast.vedic.planets.find((p) => p.body === 'sun').siderealLon;
  const start = solarReturn(natalSun, birth + n * SIDEREAL_YEAR);
  const end = solarReturn(natalSun, birth + (n + 1) * SIDEREAL_YEAR);
  const chart = buildVedicChart({ utDate: new Date(start), latDeg: b.lat, lonDeg: b.lon });
  const timeUnknown = !!cast.meta.timeUnknown;
  const row = (x) => ({
    body: x.body, sign: x.signName, degInSign: x.degInSign, nakshatra: x.nakshatra,
    house: timeUnknown ? null : x.house, retro: !!x.retro,
  });
  const munthaSign = timeUnknown ? null : (cast.vedic.ascendant.sign + n) % 12;

  // the Mudda dasha: shares of this year, return to return
  const moon = cast.nakshatras.moon;
  let acc = 0;
  const mudda = timeUnknown ? null : {
    periods: muddaParts(moon.index, n, 1 - moon.fractionTraversed).map((x) => {
      const from = start + (acc / 360) * (end - start);
      acc += x.parts;
      return { lord: x.lord, start: iso(from), end: iso(acc >= 360 - 1e-6 ? end : start + (acc / 360) * (end - start)), part: x.part };
    }),
    note: 'The first lord is the natal Moon’s nakshatra lord moved on one lord a year. It runs what the Moon had left of its nakshatra at birth, and the share already run closes the year. Periods are shares of this year, return to return, in proportion to the Vimshottari years. Some tools use a 360- or 365.25-day year or start with a full period, so their dates can differ by a few days.',
  };

  // day or night at the return: the Sun above or below the horizon here
  const sunAt = chart.planets.find((p) => p.body === 'sun');
  const moonAt = chart.planets.find((p) => p.body === 'moon');
  const fromAsc = norm360(sunAt.siderealLon - chart.ascendant.siderealLon);
  const day = fromAsc > 180;   // the half of the ecliptic from the descendant up through the MC
  const atHorizon = Math.min(fromAsc, Math.abs(fromAsc - 180), 360 - fromAsc) < 1;
  const yearLords = timeUnknown ? null : {
    day,
    candidates: [
      { office: 'muntha', label: 'Lord of the Muntha', lord: SIGN_LORDS[munthaSign] },
      { office: 'natal-lagna', label: 'Lord of the natal lagna', lord: SIGN_LORDS[cast.vedic.ascendant.sign] },
      { office: 'year-lagna', label: 'Lord of the year lagna', lord: SIGN_LORDS[chart.ascendant.sign] },
      { office: 'tri-rasi', label: `Tri-rasi lord of the year lagna (${day ? 'day' : 'night'})`, lord: TRI_RASI[day ? 'day' : 'night'][chart.ascendant.sign] },
      { office: 'day-night', label: day ? 'Lord of the Sun’s sign (a day return)' : 'Lord of the Moon’s sign (a night return)', lord: SIGN_LORDS[day ? sunAt.sign : moonAt.sign] },
    ],
    note: 'Every source names these five. The year lord is the strongest of them that aspects the year lagna, but the texts differ on strength, on aspects and on what to do when none qualifies, so the desk lists the five and does not pick.',
  };
  return {
    year, completedYears: n,
    start: iso(start), end: iso(end),
    place: b.place ?? `${b.lat}, ${b.lon}`,
    ayanamsa: { name: 'Lahiri', deg: chart.ayanamsa?.deg ?? ayanamsa(new Date(start)) },
    lagna: timeUnknown ? null : {
      sign: chart.ascendant.signName, degInSign: chart.ascendant.degInSign,
      nakshatra: chart.ascendant.nakshatra, lord: SIGN_LORDS[chart.ascendant.sign],
    },
    planets: [...chart.planets.filter((p) => !['uranus', 'neptune', 'pluto'].includes(p.body)), chart.nodes.rahu, chart.nodes.ketu].map(row),
    muntha: munthaSign === null ? null : {
      sign: SIGNS[munthaSign], lord: SIGN_LORDS[munthaSign],
      house: ((munthaSign - chart.ascendant.sign + 12) % 12) + 1,
    },
    mudda,
    yearLords,
    chart,
    caveats: timeUnknown
      ? ['no birth time: the natal Sun is only known to about half a degree, so the return moment is uncertain by up to ~12 hours; the year lagna, houses, Muntha, Mudda dasha and year-lord candidates are withheld']
      : atHorizon
        ? ['the return falls within minutes of sunrise or sunset, so day or night (and with it two of the five year-lord candidates) depends on how sunrise is counted']
        : [],
  };
}
