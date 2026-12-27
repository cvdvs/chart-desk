// ============================================================
// Two people on one date: each one's dasha chain and Sade Sati, the sky
// that day read from both charts, the eclipses within six weeks and the
// stations within two, and what lands where the two charts touch.
// The overlaps come first: a transit, station or eclipse on a
// point the charts share (a planet or lagna within 4° of a planet or lagna
// across the two charts), an eclipse on the Upapada of either, the
// classical marker of partnership, or the nodes on both at once. Then each
// person's own hits. Texture to read against what happened, not a verdict.
// ============================================================
import * as Astro from 'astronomy-engine';
import { positions, ayanamsa, norm360 } from '../engine/ephemeris.js';
import { SIGNS } from '../engine/jyotish.js';
import { transitsFor, sadeSati } from './transits.mjs';
import { chainAt } from './journal.mjs';
import { spouseMarkers } from './compat.mjs';

const DAY = 86400e3;
const ORB = 3, ECLIPSE_ORB = 5, LINK_ORB = 4;
const GRAHAS = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'];
const MOVERS = ['sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'rahu', 'ketu'];
const STATIONING = ['mercury', 'venus', 'mars', 'jupiter', 'saturn'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const label = (b) => (b === 'lagna' ? 'lagna' : cap(b));
const r1 = (x) => Math.round(x * 10) / 10;
const sep = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const deg = (lon) => `${SIGNS[Math.floor(lon / 30)]} ${Math.floor(lon % 30)}°`;
const day = (t) => new Date(t).toISOString().slice(0, 10);
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const nice = (t) => dayFmt.format(t);
const signOf = (lon) => Math.floor(lon / 30);
const houseFrom = (lon, from) => (from === null ? null : ((signOf(lon) - from + 12) % 12) + 1);
const sidAt = (t) => {
  const d = new Date(t), p = positions(d), a = ayanamsa(d);
  return Object.fromEntries(Object.entries(p.bodies).map(([k, v]) => [k, norm360(v.lon - a)]));
};
const lagnaSign = (c) => (c.meta.timeUnknown ? null : c.vedic.ascendant.sign);
const moonSign = (c) => c.vedic.planets.find((p) => p.body === 'moon').sign;
const ulSign = (c) => (c.meta.timeUnknown ? null : c.vedic.upapada?.ul?.sign ?? null);

/** A person's natal points: the nine grahas, and the lagna when the birth time is known. */
function pointsOf(cast) {
  const v = cast.vedic;
  const pts = v.planets.filter((p) => GRAHAS.includes(p.body)).map((p) => ({ body: p.body, lon: p.siderealLon }));
  pts.push({ body: 'rahu', lon: v.nodes.rahu.siderealLon }, { body: 'ketu', lon: v.nodes.ketu.siderealLon });
  if (!cast.meta.timeUnknown) pts.push({ body: 'lagna', lon: v.ascendant.siderealLon });
  return pts;
}

/** Natal points a longitude sits on or opposite, within the orb. */
function contacts(lon, points, orb) {
  const out = [];
  for (const p of points) {
    const d = sep(lon, p.lon);
    if (d <= orb) out.push({ natal: p.body, aspect: 'on', orb: r1(d) });
    else if (180 - d <= orb) out.push({ natal: p.body, aspect: 'opposite', orb: r1(180 - d) });
  }
  return out;
}

/** The days around t when a planet turns retrograde or direct (to the hour), with where it stands. */
function stationsNear(t, days = 14) {
  // one sky per day; a flip in the daily motion brackets a station, then halve to the hour
  const sky = [];
  for (let i = -days - 1; i <= days + 1; i++) sky.push({ x: t + i * DAY, lon: sidAt(t + i * DAY) });
  const motion = (b, i) => ((sky[i + 1].lon[b] - sky[i].lon[b] + 540) % 360) - 180;
  const speed = (b, x) => (((sidAt(x + 3600e3)[b] - sidAt(x - 3600e3)[b] + 540) % 360) - 180);
  const out = [];
  for (const b of STATIONING) {
    for (let i = 1; i < sky.length - 1; i++) {
      const before = motion(b, i - 1), after = motion(b, i);
      if (Math.sign(before) === Math.sign(after)) continue;
      let lo = sky[i - 1].x, hi = sky[i + 1].x;
      for (let k = 0; k < 14; k++) { const mid = (lo + hi) / 2; if (Math.sign(speed(b, mid)) === Math.sign(before)) lo = mid; else hi = mid; }
      const at = (lo + hi) / 2;
      out.push({ body: b, at, turns: after < 0 ? 'retrograde' : 'direct', lon: sidAt(at)[b] });
    }
  }
  return out.filter((st) => Math.abs(st.at - t) <= days * DAY).sort((a, b) => a.at - b.at);
}

/** Solar and lunar eclipses within `days` of t, with the Sun and Moon at the peak. */
function eclipsesNear(t, days = 42) {
  const out = [];
  const from = new Date(t - days * DAY), to = t + days * DAY;
  for (let s = Astro.SearchGlobalSolarEclipse(from); s.peak.date.getTime() <= to; s = Astro.NextGlobalSolarEclipse(s.peak)) out.push({ solar: true, kind: s.kind, at: s.peak.date.getTime() });
  for (let l = Astro.SearchLunarEclipse(from); l.peak.date.getTime() <= to; l = Astro.NextLunarEclipse(l.peak)) out.push({ solar: false, kind: l.kind, at: l.peak.date.getTime() });
  return out.sort((a, b) => a.at - b.at).map((e) => { const s = sidAt(e.at); return { ...e, sun: s.sun, moon: s.moon }; });
}

/** A transit on its own natal place: the returns worth naming, once the planet has had time to go round (`years` = the age). */
function returnNote(m, c, years) {
  if (m.kind !== 'transit' || c.aspect !== 'on') return '';
  if (m.key === c.natal && ((m.key === 'saturn' && years > 20) || (m.key === 'jupiter' && years > 8))) return `, a ${cap(m.key)} return`;
  if (m.key === 'rahu' && c.natal === 'rahu' && years > 12) return ', a nodal return';
  if (m.key === 'rahu' && c.natal === 'ketu' && years > 6) return ', the nodes reversed';
  return '';
}

const YEAR = 365.25 * DAY;
const birthOf = (c) => Date.parse(c.meta.utc);
/** Whether the date comes before the day someone was born (their own calendar day). */
const unborn = (c, t) => day(t) < (c.meta.input?.date ?? day(birthOf(c)));

/**
 * Two charts on one date.
 * @param {Object} A @param {Object} B castAll() results
 */
export function pairOn(A, B, nameA, nameB, when) {
  const t = +when, notYet = { a: unborn(A, t), b: unborn(B, t) };
  // one sky for both: B's houses come from B's own lagna and Moon signs
  const trA = transitsFor(A, new Date(t));
  const trB = {
    rows: trA.rows.map((r) => ({ fromLagna: houseFrom(r.lon, lagnaSign(B)), fromMoon: houseFrom(r.lon, moonSign(B)) })),
    sadeSati: sadeSati(moonSign(B), t),
  };
  const ptsA = pointsOf(A), ptsB = pointsOf(B);
  const none = { fromLagna: null, fromMoon: null };   // no houses for someone not born yet
  const houses = (lon) => ({
    a: notYet.a ? none : { fromLagna: houseFrom(lon, lagnaSign(A)), fromMoon: houseFrom(lon, moonSign(A)) },
    b: notYet.b ? none : { fromLagna: houseFrom(lon, lagnaSign(B)), fromMoon: houseFrom(lon, moonSign(B)) },
  });
  const sky = trA.rows.map((r, i) => ({
    key: r.key, lon: r1(r.lon), sign: r.sign, deg: r1(r.degInSign), retro: !!r.retro,
    a: notYet.a ? none : { fromLagna: r.fromLagna, fromMoon: r.fromMoon },
    b: notYet.b ? none : { fromLagna: trB.rows[i].fromLagna, fromMoon: trB.rows[i].fromMoon },
  }));

  const movers = [
    ...sky.filter((r) => MOVERS.includes(r.key)).map((r) => ({
      kind: 'transit', key: r.key, lon: trA.rows.find((x) => x.key === r.key).lon, retro: r.retro,
      label: `${cap(r.key)}${r.retro ? ' (retrograde)' : ''} at ${deg(r.lon)}`,
    })),
    ...stationsNear(t).map((s) => ({
      kind: 'station', key: s.body, lon: s.lon, at: day(s.at), turns: s.turns,
      label: `${cap(s.body)} turning ${s.turns} on ${nice(s.at)} at ${deg(s.lon)}`,
    })),
    ...eclipsesNear(t).map((e) => ({
      kind: 'eclipse', key: e.solar ? 'solar' : 'lunar', lon: e.solar ? e.sun : e.moon, at: day(e.at), eclipse: e.kind, sun: e.sun, moon: e.moon,
      label: e.solar ? `the ${e.kind} solar eclipse of ${nice(e.at)} at ${deg(e.sun)}` : `the ${e.kind} lunar eclipse of ${nice(e.at)}, the Moon at ${deg(e.moon)}`,
    })),
  ];
  const orbOf = (m) => (m.kind === 'eclipse' ? ECLIPSE_ORB : ORB);

  // where the two charts touch
  const links = [];
  for (const x of ptsA) for (const y of ptsB) {
    const d = sep(x.lon, y.lon);
    if (d <= LINK_ORB) links.push({ a: x.body, b: y.body, lonA: x.lon, lonB: y.lon, orb: r1(d), text: `${nameB}’s ${label(y.body)} on ${nameA}’s ${label(x.body)} (${deg(y.lon)}, ${r1(d)}° apart)` });
  }
  const ul = [spouseMarkers(A, B, nameA, nameB), spouseMarkers(B, A, nameB, nameA)];
  const ulLinks = ul.flatMap((s) => (s.hits ?? []).filter((h) => h.ref === 'ul').map((h) => h.text));

  // links that share a point are one place where the charts touch (one person's Jupiter with
  // both the Moon and the Rahu of the other is one place, not two)
  const places = [];
  for (const l of links) {
    const pa = { who: 'a', body: l.a, lon: l.lonA }, pb = { who: 'b', body: l.b, lon: l.lonB };
    const found = places.filter((pl) => pl.some((q) => (q.who === 'a' && q.body === l.a) || (q.who === 'b' && q.body === l.b)));
    const merged = [pa, pb, ...found.flat()].filter((q, i, xs) => xs.findIndex((z) => z.who === q.who && z.body === q.body) === i);
    for (const f of found) places.splice(places.indexOf(f), 1);
    places.push(merged);
  }
  // a station speaks for its planet: drop the same planet's plain transit when the station hits the same point
  const stationed = new Set(movers.filter((m) => m.kind === 'station').map((m) => m.key));
  const keep = (m) => !(m.kind === 'transit' && stationed.has(m.key));

  // the overlaps: a mover on a place where the charts touch, or on both Upapadas at once
  const shared = [];
  for (const m of movers.filter(keep)) {
    for (const pl of places) {
      const hits = pl.map((q) => ({ q, c: contacts(m.lon, [{ body: q.body, lon: q.lon }], orbOf(m))[0] })).filter((x) => x.c);
      if (!hits.length) continue;
      hits.sort((x, y) => (x.q.who === y.q.who ? x.c.orb - y.c.orb : x.q.who === 'b' ? -1 : 1));
      // grouped per person: "Nadia’s Mercury (1.3°) and Mars (2.6°), and River’s Jupiter (0.4°)"
      const and = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]);
      const groups = ['b', 'a'].map((who) => hits.filter((x) => x.q.who === who)).filter((g) => g.length)
        .map((g) => `${g[0].q.who === 'a' ? nameA : nameB}’s ${and(g.map(({ q, c }) => `${label(q.body)} (${c.orb}°)`))}`);
      shared.push({ kind: m.kind, at: m.at ?? day(t), text: `${cap(m.label)}: ${hits[0].c.aspect} ${groups.join(', and ')}, where the two charts touch` });
    }
  }
  const ulA = ulSign(A), ulB = ulSign(B);
  const axisHits = (signs) => [ulA !== null && signs.includes(ulA) ? `${nameA}’s Upapada (${SIGNS[ulA]})` : null, ulB !== null && signs.includes(ulB) ? `${nameB}’s Upapada (${SIGNS[ulB]})` : null].filter(Boolean);
  const nodes = sky.filter((r) => r.key === 'rahu' || r.key === 'ketu');
  const nodeAxis = axisHits(nodes.map((r) => SIGNS.indexOf(r.sign)));
  if (nodeAxis.length === 2) shared.push({ kind: 'transit', at: day(t), text: `Rahu and Ketu are on both Upapadas at once: ${nodeAxis.join(' and ')}` });
  for (const m of movers.filter((x) => x.kind === 'eclipse')) {
    const hit = axisHits([signOf(m.sun), signOf(m.moon)]);
    if (hit.length) shared.push({ kind: 'eclipse', at: m.at, text: `${cap(m.label)}${m.key === 'lunar' ? ',' : ''} falls on ${hit.join(' and ')}` });
  }

  // each person's own hits
  // one line per event, its contacts grouped: "on natal Mercury (1.3°) and Mars (2.6°); opposite natal Saturn (0.4°)"
  const own = (c, pts, early) => (early ? [] : movers.filter(keep)).flatMap((m) => {
    const cs = contacts(m.lon, pts, orbOf(m));
    if (!cs.length) return [];
    const group = (aspect) => {
      const xs = cs.filter((x) => x.aspect === aspect).map((x) => `${label(x.natal)} (${x.orb}°)${returnNote(m, x, (t - birthOf(c)) / YEAR)}`);
      return xs.length ? `${aspect} natal ${xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]}` : null;
    };
    return [{ kind: m.kind, at: m.at ?? day(t), text: `${cap(m.label)}: ${[group('on'), group('opposite')].filter(Boolean).join('; ')}` }];
  });
  const person = (c, name, tr, early) => ({
    name, notYetBorn: early,
    chain: early ? null : chainAt(c, Math.max(t, birthOf(c))),   // null too past the 120 years of the dashas
    sadeSati: !early && tr.sadeSati?.active ? tr.sadeSati.phase : null,
    timeUnknown: !!c.meta.timeUnknown,
  });
  return {
    date: day(t),
    people: { a: person(A, nameA, trA, notYet.a), b: person(B, nameB, trB, notYet.b) },
    links: [...links.map((l) => l.text), ...ulLinks],
    shared: notYet.a || notYet.b ? [] : shared,
    hits: { a: own(A, ptsA, notYet.a), b: own(B, ptsB, notYet.b) },
    eclipses: movers.filter((m) => m.kind === 'eclipse').map((m) => ({ at: m.at, solar: m.key === 'solar', kind: m.eclipse, sun: r1(m.sun), moon: r1(m.moon), label: m.label, houses: houses(m.lon) })),
    stations: movers.filter((m) => m.kind === 'station').map((m) => ({ at: m.at, body: m.key, turns: m.turns, lon: r1(m.lon), label: m.label, houses: houses(m.lon) })),
    sky,
    rule: 'Sidereal (Lahiri). A hit is a transit or station within 3° of a natal point, or an eclipse within 5°, on it or opposite. The charts touch where a planet or lagna of one sits within 4° of a planet or lagna of the other, or where one person’s lagna or Moon is in the other’s Upapada sign. Eclipses within six weeks of the date, stations within two. Texture to read against what happened, not a verdict.',
  };
}
