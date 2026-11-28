// ============================================================
// Transits (gochara): where the grahas are on a given day, read
// from the natal Moon and the natal lagna (whole-sign counting),
// plus Sade Sati: Saturn's passage through the 12th, 1st and 2nd
// signs from the natal Moon, about seven and a half years.
//
// Positions come from the live sky (skyNow), so every row also
// carries when the graha leaves its sign. Sade Sati is dated from
// Saturn's actual sign changes, retrograde re-entries included:
// it starts at the first entry into the 12th from the Moon and
// ends at the last exit from the 2nd.
// ============================================================
import { skyNow, ingresses } from './sky.mjs';
import { SIGNS } from '../engine/jyotish.js';

const YEAR = 365.25 * 86400e3;
const houseFrom = (sign, from) => ((sign - from + 12) % 12) + 1;
const PHASE = { 12: 'rising', 1: 'peak', 2: 'setting' };

/** Saturn's sidereal sign over a span, as back-to-back segments (cached by decade:
 *  Saturn's sign changes are the same for everyone). */
const segCache = new Map();
function saturnSegments(fromMs, toMs) {
  const y0 = Math.floor(new Date(fromMs).getUTCFullYear() / 10) * 10;
  const y1 = Math.ceil(new Date(toMs).getUTCFullYear() / 10) * 10;
  const key = `${y0}-${y1}`;
  if (segCache.has(key)) return segCache.get(key);
  const a = Date.UTC(y0, 0, 1), b = Date.UTC(y1, 0, 1);
  const list = ingresses('saturn', a, b);
  const seg = [{ sign: SIGNS.indexOf(list[0].from), from: a, to: Date.parse(list[0].at), open: 'start' }];
  list.forEach((x, i) => seg.push({
    sign: SIGNS.indexOf(x.to),
    from: Date.parse(x.at),
    to: i + 1 < list.length ? Date.parse(list[i + 1].at) : b,
    open: i + 1 < list.length ? null : 'end',
  }));
  segCache.set(key, seg);
  return seg;
}

/**
 * The Sade Sati that holds `at`, or the next one. A retrograde step back
 * out of the three signs (under a year) doesn't end it: it starts at the
 * first entry into the 12th from the Moon and ends at the last exit from
 * the 2nd, the way the dates are usually given.
 */
export function sadeSati(moonSign, at = Date.now()) {
  const seg = saturnSegments(at - 10 * YEAR, at + 32 * YEAR);
  const house = (s) => houseFrom(s.sign, moonSign);
  const inSet = (s) => [12, 1, 2].includes(house(s));
  const runs = [];
  seg.forEach((s, k) => {
    if (!inSet(s)) return;
    if (runs.length && runs.at(-1)[1] === k - 1) runs.at(-1)[1] = k; else runs.push([k, k]);
  });
  const merged = [];
  for (const r of runs) {
    const last = merged.at(-1);
    if (last && seg[r[0]].from - seg[last[1]].to < YEAR) last[1] = r[1]; else merged.push([...r]);
  }
  const describe = ([j, k]) => {
    const part = seg.slice(j, k + 1);
    return {
      start: new Date(part[0].from).toISOString(),
      end: new Date(part.at(-1).to).toISOString(),
      // a window that runs off the scanned span is reported, not guessed
      startKnown: part[0].open !== 'start', endKnown: part.at(-1).open !== 'end',
      phases: [12, 1, 2].map((h) => {
        const in_ = part.filter((s) => house(s) === h);
        return {
          house: h, phase: PHASE[h], sign: SIGNS[(moonSign + h - 1) % 12],
          from: new Date(Math.min(...in_.map((s) => s.from))).toISOString(),
          to: new Date(Math.max(...in_.map((s) => s.to))).toISOString(),
        };
      }),
    };
  };
  const cur = merged.find(([j, k]) => seg[j].from <= at && at < seg[k].to);
  if (cur) {
    const now = seg.find((s) => s.from <= at && at < s.to);
    // between two stays in the window Saturn is briefly outside it, retrograde
    return { moonSign: SIGNS[moonSign], active: true, phase: inSet(now) ? PHASE[house(now)] : 'pause', current: describe(cur), next: null };
  }
  const nxt = merged.find(([j]) => seg[j].from > at);
  return { moonSign: SIGNS[moonSign], active: false, phase: null, current: null, next: nxt ? describe(nxt) : null };
}

/**
 * The grahas on a date, each with its house from the natal Moon and
 * lagna, and the Sade Sati picture. A noon cast keeps the Moon column
 * (the Moon's sign is nearly always safe) but drops the lagna.
 */
export function transitsFor(cast, when = new Date()) {
  const vc = cast.vedic;
  const moonSign = vc.planets.find((p) => p.body === 'moon').sign;
  const lagnaSign = cast.meta.timeUnknown ? null : vc.ascendant.sign;
  const sky = skyNow(when);
  const rows = sky.vedic.map((r) => {
    const s = SIGNS.indexOf(r.sign);
    return { ...r, fromMoon: houseFrom(s, moonSign), fromLagna: lagnaSign === null ? null : houseFrom(s, lagnaSign) };
  });
  return {
    at: sky.at,
    ayanamsa: sky.ayanamsa,
    node: sky.node,
    natal: { moonSign: SIGNS[moonSign], lagnaSign: lagnaSign === null ? null : SIGNS[lagnaSign] },
    rows,
    sadeSati: sadeSati(moonSign, +when),
  };
}
