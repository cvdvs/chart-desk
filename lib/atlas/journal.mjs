// ============================================================
// The dasha journal: a life read through the Vimshottari periods,
// mahadasha → antardasha → pratyantardasha, from birth on. Each period
// carries its lord's natal geometry (sign and degree, nakshatra and pada,
// house, dignity, chara karaka role), the classical markers that ease or
// strain it, the Matrix arcana running in those years, and the native's
// own notes, kept per period in the profile (`dashaNotes`).
//
// The markers are texture, never a verdict. They are classical factors
// only: the lord's dignity, vargottama or combustion, the house it is in
// and the houses it rules from the lagna, its ashtakavarga bindus, the
// mahadasha's tara (its place in the sequence from the birth dasha), and
// for a sub-period where its lord sits from the main lord.
// ============================================================
import { SIGN_LORDS, DASHA_SEQUENCE } from '../engine/jyotish.js';
import { strengthReport } from './jaimini.mjs';

const DAY = 86400e3;
const YEAR = 365.25 * DAY;
const TARAS = ['Janma', 'Sampat', 'Vipat', 'Kshema', 'Pratyari', 'Sadhana', 'Naidhana', 'Mitra', 'Parama Mitra'];
const HARD_TARAS = new Set(['Vipat', 'Pratyari', 'Naidhana']);
const DUSTHANA = new Set([6, 8, 12]);
const GOOD_HOUSE = new Set([1, 4, 5, 7, 9, 10]);   // kendras and trikonas
const NODE_EASE = new Set([3, 6, 11]), NODE_STRAIN = new Set([8, 12]);
const ord = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const seqIndex = (lord) => DASHA_SEQUENCE.findIndex(([l]) => l === lord);

// the Matrix arcanum names, as the octagram prints them
const ARCANA = {
  1: 'The Magician', 2: 'The High Priestess', 3: 'The Empress', 4: 'The Emperor', 5: 'The Hierophant',
  6: 'The Lovers', 7: 'The Chariot', 8: 'Strength', 9: 'The Hermit', 10: 'The Wheel', 11: 'Justice',
  12: 'The Hanged Man', 13: 'Death', 14: 'Temperance', 15: 'The Devil', 16: 'The Tower', 17: 'The Star',
  18: 'The Moon', 19: 'The Sun', 20: 'Judgement', 21: 'The World', 22: 'The Fool',
};

/** Whole years, months and days from one moment to another, on the calendar. */
export function spanOf(from, to) {
  const a = new Date(from), b = new Date(to);
  let y = b.getUTCFullYear() - a.getUTCFullYear(), m = b.getUTCMonth() - a.getUTCMonth(), d = b.getUTCDate() - a.getUTCDate();
  if (d < 0) {                                   // from the same day of the month before, or from its last when it has no such day
    const last = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), 0)).getUTCDate();
    m -= 1; d = b.getUTCDate() + Math.max(0, last - a.getUTCDate());
  }
  if (m < 0) { y -= 1; m += 12; }
  return { years: y, months: m, days: d };
}

/** The lord's natal geometry, as one glance. */
function geometryOf(cast, lord, strength) {
  const body = lord.toLowerCase(), v = cast.vedic, none = !!cast.meta.timeUnknown;
  const p = body === 'rahu' || body === 'ketu' ? v.nodes[body] : v.planets.find((x) => x.body === body);
  const s = strength.find((x) => x.body === body);
  const k = v.karakas?.ranked?.find((x) => x.body === body);
  const asc = v.ascendant.sign;
  const rules = none || body === 'rahu' || body === 'ketu' ? []
    : SIGN_LORDS.map((l, sign) => (l === body ? ((sign - asc + 12) % 12) + 1 : null)).filter(Boolean).sort((x, y) => x - y);
  return {
    body, sign: p.sign, signName: p.signName, deg: p.degInSign, retro: !!p.retro,
    nakshatra: p.nakshatra.name, pada: p.nakshatra.pada,
    house: none ? null : p.house, rules,
    dignity: s?.dignity?.state === 'node' ? null : s?.dignity?.state ?? null,
    vargottama: !!s?.vargottama, combust: !!s?.combust?.is,
    karaka: k ? { code: k.karaka, name: k.karakaName } : null,
    bindus: none ? null : v.ashtakavarga?.bav?.[body]?.[p.sign] ?? null,   // the lagna gives some of them
  };
}

/** The classical factors that ease or strain a period, each named. */
function markersOf(g, { tara = null, main = null } = {}) {
  const m = [];
  const DIGNITY = { exalted: 'ease', mulatrikona: 'ease', own: 'ease', enemy: 'strain', debilitated: 'strain' };
  if (DIGNITY[g.dignity]) m.push({ tone: DIGNITY[g.dignity], text: g.dignity === 'own' ? 'own sign' : g.dignity === 'enemy' ? 'enemy sign' : g.dignity });
  if (g.vargottama) m.push({ tone: 'ease', text: 'vargottama' });
  if (g.combust) m.push({ tone: 'strain', text: 'combust' });
  if (g.house !== null) {
    // the nodes do well in the 3rd, 6th and 11th (upachayas), not the angles
    const node = g.body === 'rahu' || g.body === 'ketu';
    const strain = node ? NODE_STRAIN : DUSTHANA, ease = node ? NODE_EASE : GOOD_HOUSE;
    if (strain.has(g.house)) m.push({ tone: 'strain', text: `in the ${ord(g.house)}` });
    else if (ease.has(g.house)) m.push({ tone: 'ease', text: `in the ${ord(g.house)}` });
  }
  const good = g.rules.filter((h) => [1, 5, 9].includes(h)), bad = g.rules.filter((h) => DUSTHANA.has(h));
  if (good.length) m.push({ tone: 'ease', text: `rules the ${andList(good.map(ord))}` });
  if (bad.length) m.push({ tone: 'strain', text: `rules the ${andList(bad.map(ord))}` });
  if (g.bindus !== null) {
    if (g.bindus >= 5) m.push({ tone: 'ease', text: `${g.bindus} bindus` });
    else if (g.bindus <= 3) m.push({ tone: 'strain', text: `${g.bindus} bindus` });
  }
  if (tara) {
    if (HARD_TARAS.has(tara)) m.push({ tone: 'strain', text: `${tara} tara` });
    else if (tara !== 'Janma') m.push({ tone: 'ease', text: `${tara} tara` });
  }
  if (main && main.body !== g.body) {
    const d = ((g.sign - main.sign + 12) % 12) + 1, from = main.body.charAt(0).toUpperCase() + main.body.slice(1);
    if (DUSTHANA.has(d)) m.push({ tone: 'strain', text: `${ord(d)} from ${from}` });
    else if (GOOD_HOUSE.has(d)) m.push({ tone: 'ease', text: `${ord(d)} from ${from}` });
  }
  return { list: m, eases: m.filter((x) => x.tone === 'ease').length, strains: m.filter((x) => x.tone === 'strain').length };
}

/**
 * The Matrix arcana running in [from, to): each with its share of the period,
 * the largest marked. A sliver under 15 days that is also under a quarter of
 * the period is dropped (a few days' drift between calendars, not a card).
 */
function arcanaOf(ring, from, to) {
  const all = ring
    .map((pt) => ({ pt, s: Math.max(from, Date.parse(pt.start)), e: Math.min(to, Date.parse(pt.end)) }))
    .filter((x) => x.e > x.s)
    .map((x) => ({ value: x.pt.value, name: ARCANA[x.pt.value], from: x.pt.start, to: x.pt.end, days: (x.e - x.s) / DAY, share: (x.e - x.s) / (to - from) }));
  const top = all.reduce((best, x) => (x.share > (best?.share ?? 0) ? x : best), null);
  const hits = all.filter((x) => x === top || x.days >= 15 || x.share >= 0.25);
  return hits.map((x) => {
    const { days, ...rest } = x;   // compare the original object with top, before copying
    return { ...rest, share: Math.round(x.share * 100) / 100, main: x === top };
  });
}

/** The Matrix arcanum running at one moment (a mahadasha opens with it). */
function arcanumAt(ring, t) {
  const pt = ring.find((x) => Date.parse(x.start) <= t && t < Date.parse(x.end));
  return pt ? { value: pt.value, name: ARCANA[pt.value] } : null;
}

/** The nine sub-periods of a period, in cycle order from its own lord, each a share of its span. */
function split(lord, start, end) {
  const i0 = seqIndex(lord), span = end - start;
  let t = start;
  return DASHA_SEQUENCE.map((_, j) => {
    const [l, years] = DASHA_SEQUENCE[(i0 + j) % 9];
    const p = { lord: l, start: t, end: t + span * (years / 120) };
    t = p.end;
    return p;
  });
}

/**
 * The journal for one cast: nine mahadashas from birth, each with its
 * antardashas and their pratyantardashas, geometry, markers, arcana, notes.
 * @param {Object} cast a castAll() result
 * @param {Object} dashaNotes the profile's notes ({ key: { text, at, from, to } })
 */
export function journalOf(cast, dashaNotes = {}, now = Date.now()) {
  const { on, aside } = sortNotes(cast, dashaNotes);
  const birth = Date.parse(cast.meta.utc);
  const strength = strengthReport(cast.vedic).bodies;
  const ring = (cast.matrix?.ageRing ?? []).flatMap((sec) => [sec.corner, ...sec.points]).filter((pt) => pt?.start && pt?.end);
  const age = (t) => Math.round(Math.max(0, (t - birth) / YEAR) * 10) / 10;
  const iso = (t) => new Date(t).toISOString();
  const node = (key, lord, s, e, extra) => {
    const from = Math.max(s, birth), n = on[key];
    return {
      key, lord, start: iso(from), end: iso(e), span: spanOf(from, e),
      ageStart: age(from), ageEnd: age(e), now: from <= now && now < e,
      arcana: arcanaOf(ring, from, e), note: n?.text ?? '', noteAt: n?.at ?? null,
      ...extra,
    };
  };
  const periods = cast.vedic.dashas.map((md, i) => {
    const mdStart = Date.parse(md.start), mdEnd = Date.parse(md.end);
    const g = geometryOf(cast, md.lord, strength);
    const tara = TARAS[i % 9];
    const antardashas = md.antardashas
      .map((ad) => ({ lord: ad.lord, start: Date.parse(ad.start), end: Date.parse(ad.end) }))
      .filter((ad) => ad.end > birth)
      .map((ad) => {
        const key = `${md.lord}/${ad.lord}`;
        const ga = geometryOf(cast, ad.lord, strength);
        return node(key, ad.lord, ad.start, ad.end, {
          geometry: ga, markers: markersOf(ga, { main: g }),
          pratyantardashas: split(ad.lord, ad.start, ad.end).filter((pd) => pd.end > birth)
            .map((pd) => node(`${key}/${pd.lord}`, pd.lord, pd.start, pd.end, {})),
        });
      });
    return node(md.lord, md.lord, mdStart, mdEnd, {
      n: i + 1, sequence: seqIndex(md.lord) + 1, tara, years: md.years,
      opensWith: arcanumAt(ring, Math.max(mdStart, birth)),
      fromBirth: mdStart < birth,
      geometry: g, markers: markersOf(g, { tara }), antardashas,
    });
  });
  return {
    birth: cast.meta.utc,
    timeUnknown: !!cast.meta.timeUnknown,
    periods,
    loose: Object.entries(aside).map(([key, n]) => {
      const c = chainAt(cast, middleOf(n));
      return {
        key, note: n.text, noteAt: n.at ?? null, from: n.from ?? null, to: n.to ?? null,
        now: c ? [c.md, c.ad, c.pd].slice(0, key.split('/').length).map((x) => x.lord).join('/') : null,   // the period that has those years on this chart
      };
    }).sort((a, b) => String(a.from).localeCompare(String(b.from))),
    rule: 'Ages count from birth; the first mahadasha starts at birth with its balance. Markers are the classical factors that ease or strain a period: the lord’s dignity, vargottama or combustion, the house it sits in (kendras and trikonas ease, the 6th, 8th and 12th strain; for Rahu and Ketu the 3rd, 6th and 11th ease and the 8th and 12th strain), the 1st, 5th, 9th or 6th, 8th, 12th it rules from the lagna, its ashtakavarga bindus (5 or more ease, 3 or fewer strain), the mahadasha’s tara from the birth dasha (Vipat, Pratyari and Naidhana strain), and for a sub-period where its lord sits from the main lord. Texture to read against what happened, not a verdict. The arcana are the Matrix age-ring cards running in those years, the one covering most of the period marked; a mahadasha shows the card it opens with.',
  };
}

/** The dasha chain running at one moment: mahadasha, antardasha, pratyantardasha, each with its dates. */
export function chainAt(cast, t) {
  const iso = (x) => new Date(x).toISOString();
  const md = t >= Date.parse(cast.meta.utc) && cast.vedic.dashas.find((m) => Date.parse(m.start) <= t && t < Date.parse(m.end));
  if (!md) return null;
  const ad = md.antardashas.find((a) => Date.parse(a.start) <= t && t < Date.parse(a.end));
  const pd = split(ad.lord, Date.parse(ad.start), Date.parse(ad.end)).find((x) => x.start <= t && t < x.end);
  return {
    md: { lord: md.lord, start: iso(md.start), end: iso(md.end) },
    ad: { lord: ad.lord, start: iso(ad.start), end: iso(ad.end) },
    pd: { lord: pd.lord, start: iso(pd.start), end: iso(pd.end) },
  };
}

/** The days the period of a note key runs on this chart, { from, to } (from birth at the earliest), or null when it isn't on it. */
export function periodOf(cast, key) {
  const birth = Date.parse(cast.meta.utc), [m, a, p] = key.split('/');
  const md = cast.vedic.dashas.find((x) => x.lord === m);
  let at = md && { start: Date.parse(md.start), end: Date.parse(md.end) };
  if (at && a) {
    const ad = md.antardashas.find((x) => x.lord === a);
    at = ad && { start: Date.parse(ad.start), end: Date.parse(ad.end) };
    if (at && p) at = split(a, at.start, at.end).find((x) => x.lord === p);
  }
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  return at && at.end > birth ? { from: day(Math.max(at.start, birth)), to: day(at.end) } : null;
}

/** The middle of the years a note is about, or NaN when it doesn't say. */
const middleOf = ({ from, to }) => (Date.parse(from) + Date.parse(to ?? from)) / 2;
/** Whether a period (its days now, or null) still has the years a note was written about: the middle of them, at least. */
export function covers(period, { from, to }) {
  if (!period) return false;
  const start = Date.parse(period.from), end = Date.parse(period.to);
  const middle = to ? middleOf({ from, to }) : Date.parse(from) + (end - start) / 2;
  return Number.isNaN(middle) || (start <= middle && middle <= end);   // it doesn't say: then its name decides
}
/**
 * A profile's notes against its chart: those on a period, and those set aside.
 * A note is about the years it was written for. When the birth details change, it stays on its
 * period while that one still has those years. If not, it is set aside under the period and the
 * day it began, "Jupiter/Saturn@2004-03-14", and comes back when the years do.
 */
export function sortNotes(cast, dashaNotes) {
  const on = {}, aside = {};
  const all = Object.entries(dashaNotes ?? {}).map(([key, v]) => [...key.split('@'), noteFrom(v)]).map((x) => (x.length === 2 ? { lords: x[0], note: x[1] } : { lords: x[0], day: x[1], note: x[2] }));
  for (const { lords, day, note } of all.filter((x) => x.note).sort((a, b) => !!a.day - !!b.day)) {   // the one on the period first
    const n = day ? { ...note, from: day } : note;
    if (!on[lords] && covers(periodOf(cast, lords), n)) { on[lords] = n; continue; }
    const key = isNoteKey(`${lords}@${n.from}`) ? `${lords}@${n.from}` : lords, there = aside[key];
    aside[key] = !there || there.text === n.text ? n : { ...n, text: `${there.text}\n\n${n.text}`, at: [there.at, n.at].sort().at(-1) };
  }
  return { on, aside };
}

/** A note as the profile holds it. One written into the file by hand may be the text alone. */
export const noteFrom = (n) => (typeof n === 'string' ? { text: n } : typeof n?.text === 'string' ? n : null);

/** A note key is one to three dasha lords joined by "/", e.g. Jupiter/Saturn; with "@2004-03-14" after it, a note set aside. */
export function isNoteKey(key) {
  const [lords, day, more] = typeof key === 'string' ? key.split('@') : [''];
  const parts = lords.split('/');
  return more === undefined && (day === undefined || isDay(day)) && parts.length <= 3 && parts.every((l) => seqIndex(l) >= 0);
}
export const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
