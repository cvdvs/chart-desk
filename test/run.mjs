#!/usr/bin/env node
// ============================================================
// Chart Desk test suite — verifies the engines against their own
// published fixtures, the panchanga against an astro-seek
// reference, a reference chart end-to-end, and the HTTP API.
//
//   node test/run.mjs
//
// Exit 0 = everything green. All births used here are reference
// vectors or synthetic fixtures — no real profile data.
// ============================================================
import { readFileSync, existsSync, readdirSync, rmSync, writeFileSync, chmodSync, statSync } from 'node:fs';
import { norm360, positions, ayanamsa, sidereal, ascendant, nakshatraOf, TEST_FIXTURES as EPH_FIX } from '../lib/engine/ephemeris.js';
import { buildVedicChart } from '../lib/engine/jyotish.js';
import { buildHDChart, TEST_FIXTURES as HD_FIX } from '../lib/engine/humandesign.js';
import { matrixChart, TEST_FIXTURES as MX_FIX } from '../lib/engine/matrix.js';
import { utFromLocal } from '../lib/engine/geo.js';
import { panchanga } from '../lib/atlas/panchanga.mjs';
import { castAll } from '../lib/cast.mjs';
import { spawn } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

let pass = 0, fail = 0;
const failures = [];
function ok(cond, label) {
  if (cond) pass++;
  else { fail++; failures.push(label); }
}
function close(a, b, tolArcmin, label) {
  const d = Math.abs(norm360(a - b + 180) - 180) * 60;
  ok(d <= tolArcmin, `${label} (off ${d.toFixed(2)}′ > ${tolArcmin}′)`);
}

// ————— 1 · ephemeris fixture V1 (astro-seek reference chart) —————
{
  const f = EPH_FIX.v1;
  const ut = new Date(f.input.utc);
  const sid = sidereal(positions(ut), ayanamsa(ut));
  for (const [key, want] of Object.entries(f.sidereal)) {
    const got = sid.bodies[key];
    const tol = f.outers.includes(key) ? f.toleranceArcmin.outer : f.toleranceArcmin.classical;
    close(got.lon, want.lon, tol, `eph v1 ${key} lon`);
    ok(!!got.retro === want.retro, `eph v1 ${key} retro`);
    const nak = nakshatraOf(got.lon);
    ok(nak.name === want.nakshatra && nak.pada === want.pada, `eph v1 ${key} nakshatra/pada (${nak.name} ${nak.pada} vs ${want.nakshatra} ${want.pada})`);
  }
  const ang = sidereal(ascendant(ut, f.input.latDeg, f.input.lonDeg), ayanamsa(ut));
  close(ang.asc.lon, f.angles.asc.lon, 2, 'eph v1 asc');
  close(ang.mc.lon, f.angles.mc.lon, 2, 'eph v1 mc');
}

// ————— 2 · Human Design fixture charts (all three, all 26 columns) —————
{
  for (const [name, f] of Object.entries(HD_FIX.charts)) {
    const hd = buildHDChart({ utDate: new Date(f.input.utc) });
    const col = (list) => list.map((a) => `${a.gate}.${a.line}`);
    ok(JSON.stringify(col(hd.personality)) === JSON.stringify(f.personality), `hd ${name} personality column`);
    ok(JSON.stringify(col(hd.design)) === JSON.stringify(f.design), `hd ${name} design column`);
    ok(hd.type === f.type, `hd ${name} type (${hd.type})`);
    ok(hd.profile.label === f.profile, `hd ${name} profile (${hd.profile.label})`);
    ok(hd.authority === f.authority, `hd ${name} authority (${hd.authority})`);
    ok(hd.definition === f.definition, `hd ${name} definition (${hd.definition})`);
    const ch = hd.channels.map((c) => `${c.gates[0]}-${c.gates[1]}`).sort();
    ok(JSON.stringify(ch) === JSON.stringify([...f.channels].sort()), `hd ${name} channels`);
    ok(hd.incarnationCross.label.startsWith(f.cross.split(' (')[0]), `hd ${name} cross (${hd.incarnationCross.label})`);
  }
}

// ————— 3 · Matrix fixture —————
{
  const mx = matrixChart(MX_FIX.date);
  for (const [k, v] of Object.entries(MX_FIX.points)) {
    ok(mx.points[k] === v, `matrix point ${k} (${mx.points[k]} vs ${v})`);
  }
  const got = [mx.money.k1, mx.money.k2, mx.loveMoneyLine.a, mx.loveMoneyLine.mid, mx.loveMoneyLine.b].join('·');
  const want = [...MX_FIX.moneyChain, ...MX_FIX.loveMoneyLine].join('·');
  ok(got === want, `matrix money chain + love–money chord (${got} vs ${want})`);
  const cg = ['NW', 'NE', 'SE', 'SW'].map((k) => `${mx.corners[k].outer}/${mx.corners[k].inner}`).join(' ');
  const cw = ['NW', 'NE', 'SE', 'SW'].map((k) => MX_FIX.corners[k].join('/')).join(' ');
  ok(cg === cw, `matrix corner chains (${cg} vs ${cw})`);
  ok(mx.money.k1 === (((n) => { while (n > 22) n = [...String(n)].reduce((a, d) => a + +d, 0); return n; })(mx.points.NW + mx.points.NE + mx.points.SE + mx.points.SW)),
    'matrix: the chain beside the center starts from the four ancestral corners summed');
}

// ————— 4 · panchanga vs the astro-seek reference (1 Jan 1970 Bucharest) —————
{
  const { ut } = utFromLocal({ year: 1970, month: 1, day: 1, hour: 0, minute: 0, tz: 'Europe/Bucharest' });
  const p = panchanga({ utDate: ut, latDeg: 44.4323, lonDeg: 26.1063, tz: 'Europe/Bucharest' });
  ok(p.vara.name === 'Wednesday' && p.vara.lord === 'Mercury', `panchanga vara (${p.vara.name})`);
  ok(p.tithi.label === 'Krishna Ashtami' && p.tithi.lord === 'Rahu', `panchanga tithi (${p.tithi.label})`);
  ok(Math.abs(p.tithi.percentLeft - 53.47) < 0.1, `panchanga tithi % (${p.tithi.percentLeft.toFixed(2)})`);
  ok(p.yoga.name === 'Shobhana' && p.yoga.lord === 'Sun', `panchanga yoga (${p.yoga.name}/${p.yoga.lord})`);
  ok(p.karana.name === 'Balava' && p.karana.deity === 'Brahma', `panchanga karana (${p.karana.name})`);
  ok(Math.abs(p.karana.percentLeft - 6.94) < 0.1, `panchanga karana % (${p.karana.percentLeft.toFixed(2)})`);
  ok(p.hora.lord === 'Jupiter' && p.hora.index === 18, `panchanga hora (${p.hora.lord} #${p.hora.index})`);
  ok(p.hora.sunrise === '07:51' && p.hora.sunset === '16:45', `panchanga sun frame (${p.hora.sunrise}/${p.hora.sunset})`);
}

// ————— 4b · varga houses vs the astro-seek reference (1 Jan 1970 Bucharest) —————
// Transcribed from astro-seek reference output; the 11 originally
// implemented vargas validated this transcription 143/143. Extended rows
// assert only when the engine implements the varga (post-resync).
{
  const { varga } = await import('../lib/engine/jyotish.js');
  const c = castAll({ date: '1970-01-01', time: '00:00', lat: 44.4333, lon: 26.1, tz: 'Europe/Bucharest' });
  const KEYS = ['asc', 'sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'rahu', 'ketu'];
  const REF = {
    D1: [1, 4, 1, 5, 4, 6, 2, 8, 1, 3, 1, 6, 12], D2: [1, 1, 2, 1, 2, 1, 2, 2, 2, 1, 1, 1, 1],
    D3: [1, 4, 1, 1, 4, 6, 10, 4, 1, 11, 9, 10, 4], D4: [1, 7, 4, 2, 4, 9, 2, 8, 4, 12, 10, 9, 3],
    D5: [1, 4, 7, 9, 6, 10, 6, 6, 7, 1, 9, 10, 10], D6: [1, 8, 2, 12, 7, 8, 6, 6, 2, 12, 11, 9, 9],
    D7: [1, 11, 2, 4, 10, 2, 8, 2, 2, 2, 11, 3, 9], D8: [1, 2, 2, 7, 12, 6, 8, 8, 2, 3, 11, 7, 7],
    D9: [1, 5, 2, 11, 4, 12, 9, 3, 2, 5, 11, 1, 7], D10: [1, 10, 3, 3, 8, 1, 5, 11, 3, 2, 11, 2, 8],
    D11: [1, 12, 2, 7, 9, 10, 11, 5, 2, 9, 10, 12, 6], D12: [1, 6, 3, 3, 4, 9, 1, 7, 3, 1, 10, 10, 4],
    D16: [1, 3, 3, 1, 12, 12, 3, 3, 3, 6, 9, 2, 2], D20: [1, 5, 4, 5, 1, 10, 7, 7, 4, 2, 8, 12, 12],
    D24: [1, 6, 4, 8, 1, 7, 12, 11, 4, 9, 7, 10, 10], D27: [1, 2, 5, 7, 9, 10, 1, 7, 4, 2, 6, 1, 7],
    D30: [1, 4, 7, 1, 4, 10, 6, 6, 7, 1, 9, 10, 10], D40: [1, 2, 7, 5, 6, 4, 2, 2, 6, 6, 3, 9, 9],
    D45: [1, 8, 8, 8, 12, 8, 1, 12, 6, 1, 1, 12, 12], D60: [1, 3, 11, 6, 3, 9, 9, 3, 9, 5, 10, 3, 9],
    D81: [1, 6, 2, 9, 3, 6, 3, 9, 12, 6, 5, 2, 8],
    // D108 Uranus: astro-seek prints house 5; the engine computes 4 — the
    // base longitude sits 0.19′ under a 16.67′ part edge, inside the
    // documented ≤1′ engine-vs-astro-seek ephemeris residual. Pinned to the
    // engine value, same call the engine's own varga fixtures use.
    D108: [1, 12, 8, 2, 3, 3, 12, 6, 4, 12, 9, 3, 9],
    D144: [1, 7, 2, 11, 2, 8, 1, 6, 10, 1, 10, 12, 6],
  };
  let extendedImplemented = 0;
  for (const [dn, want] of Object.entries(REF)) {
    const n = Number(dn.slice(1));
    try { varga(15, n); } catch { continue; } // engine doesn't implement it (yet)
    const v = c.vedic.vargas[dn];
    ok(!!v, `varga ref: ${dn} exposed by cast`);
    if (!v) continue;
    const got = KEYS.map((k) => ((v[k].sign - v.asc.sign + 12) % 12) + 1);
    ok(got.every((g, i) => g === want[i]), `varga ref: ${dn} houses 13/13 (got ${got.join(',')})`);
    if (![1, 2, 3, 7, 9, 10, 12, 20, 27, 30, 60].includes(n)) extendedImplemented++;
  }
  if (extendedImplemented) console.log(`  (extended vargas implemented and verified: ${extendedImplemented})`);

  // ————— llms.txt must not lie about which vargas exist —————
  // It once claimed eleven working divisions "are not implemented anywhere in
  // the engine". An agent session followed the doc, tried them anyway, and
  // found they all render (2026-08-11). cast.mjs probes for vargas, so a resync
  // can add one silently — only a test keeps the prose honest.
  {
    const doc = readFileSync(
      join(dirname(dirname(fileURLToPath(import.meta.url))), 'llms.txt'), 'utf8');
    const listed = new Set((doc.match(/\bD\d+\b/g) ?? []));
    const real = Object.keys(c.vedic.vargas);
    for (const dn of real) {
      ok(listed.has(dn), `llms.txt lists implemented varga ${dn}`);
    }
    for (const dn of listed) {
      if (dn === 'D40') continue;                 // documented as the one absentee
      ok(real.includes(dn), `llms.txt does not claim unimplemented varga ${dn}`);
    }
    ok(/D40[\s\S]{0,200}not\s+(?:implemented|computed)/.test(doc),
      'llms.txt still records D40 as the one missing division');
  }
}

// ————— 5 · a reference chart casts a full, coherent chart —————
// A fictional birth (not a real person). Values are pinned as a regression
// anchor; the engine's astronomical correctness is proven in §1–4b.
{
  const c = castAll({ date: '1990-06-15', time: '14:30', lat: 40.7128, lon: -74.0060, tz: 'America/New_York', place: 'New York' });
  const vc = c.vedic;
  ok(vc.houses.length === 12 && vc.planets.length === 10, 'reference: 12 houses, 10 planets');
  ok(vc.ascendant.signName === 'Virgo', 'reference: Virgo lagna');
  ok(vc.nodes.rahu.house === 5 && vc.nodes.ketu.house === 11, 'reference: nodes on the H5/H11 axis');
  const sun = vc.planets.find((p) => p.body === 'sun');
  const mars = vc.planets.find((p) => p.body === 'mars');
  ok(sun.house === 10 && mars.house === 7, 'reference: Sun H10, Mars H7');
  ok(vc.karakas.byKaraka.AK === 'venus', 'reference: AK Venus');
  const sat = vc.planets.find((p) => p.body === 'saturn');
  ok(sat.signName === 'Capricorn' && sat.house === 5, 'reference: Saturn Capricorn H5');
  ok(c.nakshatras.ketu.name === 'Pushya' && c.nakshatras.ketu.pada === 4, 'reference: Ketu Pushya p4');
  ok(vc.vargas.D9.asc.signName === 'Gemini', 'reference: D9 lagna Gemini');
  ok(vc.vargas.D60.moon.signName === 'Aries', 'reference: D60 Moon Aries');
  ok(Object.keys(vc.vargas).length === 22, `reference: all implemented vargas exposed (${Object.keys(vc.vargas).length})`);
  const D = '2026-08-11';
  const md = vc.dashas.find((m) => new Date(D) >= m.start && new Date(D) < m.end);
  const ad = md.antardashas.find((a) => new Date(D) >= a.start && new Date(D) < a.end);
  ok(md.lord === 'Mercury' && ad.lord === 'Moon', `reference: Mercury/Moon period on ${D} (${md.lord}/${ad.lord})`);
  ok(vc.dashas.reduce((s, m) => s + m.years, 0) === 120, 'reference: vimshottari spans the full 120 years');
  ok(c.hd.incarnationCross.name === 'Right Angle Cross of Eden', `reference: HD cross (${c.hd.incarnationCross.name})`);
}

// ————— 5b · Jaimini Chara Dasha (K.N. Rao standard) —————
{
  const c = castAll({ date: '1990-06-15', time: '14:30', lat: 40.7128, lon: -74.0060, tz: 'America/New_York', place: 'New York' });
  const cd = c.jaimini.charaDasha;
  ok(cd.direction === 'direct', 'chara: direction direct');
  const seq = cd.majors.slice(0, 5).map((m) => `${m.signName}:${m.years}`).join(' ');
  ok(seq === 'Virgo:4 Libra:6 Scorpio:4 Sagittarius:6 Capricorn:12', `chara: K.N. Rao majors (${seq})`);
  ok(cd.majors.length === 24, `chara: two full cycles of twelve signs (${cd.majors.length})`);
  ok(cd.majors.every((m) => m.subs.length === 12), 'chara: every major carries twelve sub-periods');
  ok(!!cd.current.major?.signName && !!cd.current.sub?.signName, 'chara: a current major + sub resolve for today');
  // K.N. Rao's printed table (Predicting through Jaimini's Chara Dasha, ch. 4,
  // pp. 36–37), typed from the page. The direction goes by the 9th sign from the
  // major, as the order of the majors does from the lagna (p. 33), never by the
  // way the major's years are counted, which used to run eight signs backwards.
  const RAO_SUBS = {
    Aries: 'Taurus Gemini Cancer Leo Virgo Libra Scorpio Sagittarius Capricorn Aquarius Pisces Aries',
    Taurus: 'Aries Pisces Aquarius Capricorn Sagittarius Scorpio Libra Virgo Leo Cancer Gemini Taurus',
    Gemini: 'Taurus Aries Pisces Aquarius Capricorn Sagittarius Scorpio Libra Virgo Leo Cancer Gemini',
    Cancer: 'Gemini Taurus Aries Pisces Aquarius Capricorn Sagittarius Scorpio Libra Virgo Leo Cancer',
    Leo: 'Virgo Libra Scorpio Sagittarius Capricorn Aquarius Pisces Aries Taurus Gemini Cancer Leo',
    Virgo: 'Libra Scorpio Sagittarius Capricorn Aquarius Pisces Aries Taurus Gemini Cancer Leo Virgo',
    Libra: 'Scorpio Sagittarius Capricorn Aquarius Pisces Aries Taurus Gemini Cancer Leo Virgo Libra',
    Scorpio: 'Libra Virgo Leo Cancer Gemini Taurus Aries Pisces Aquarius Capricorn Sagittarius Scorpio',
    Sagittarius: 'Scorpio Libra Virgo Leo Cancer Gemini Taurus Aries Pisces Aquarius Capricorn Sagittarius',
    Capricorn: 'Sagittarius Scorpio Libra Virgo Leo Cancer Gemini Taurus Aries Pisces Aquarius Capricorn',
    Aquarius: 'Pisces Aries Taurus Gemini Cancer Leo Virgo Libra Scorpio Sagittarius Capricorn Aquarius',
    Pisces: 'Aries Taurus Gemini Cancer Leo Virgo Libra Scorpio Sagittarius Capricorn Aquarius Pisces',
  };
  const offBook = cd.majors.filter((m) => m.subs.map((s) => s.signName).join(' ') !== RAO_SUBS[m.signName]).map((m) => m.signName);
  ok(!offBook.length, `chara: the sub-periods run in Rao's printed order, all twelve signs${offBook.length ? ` (not ${[...new Set(offBook)].join(', ')})` : ''}`);
  ok(c.jaimini.strength.bodies.every((b) => typeof b.dignity?.state === 'string'), 'strength: every body carries a dignity state');
  ok(c.jaimini.rashiDrishti.length === 12 && c.jaimini.rashiDrishti[0].aspects.length === 3, 'jaimini: rashi drishti grid (12 signs × 3 aspects)');
}
function dtIso(d) { return new Date(d).toISOString().slice(0, 10); }

// ————— 5c · the drawn plates carry what they claim —————
{
  const { matrixGraphSVG } = await import('../lib/svg/matrixgraph.mjs');
  const { hdGraphSVG } = await import('../lib/svg/hdgraph.mjs');
  const c = castAll({ date: '1990-06-15', time: '14:30', lat: 40.7128, lon: -74.0060, tz: 'America/New_York' });

  // Matrix age ring: every dot labelled, and the ages ascend 0→80 clockwise
  const svg = matrixGraphSVG(c.matrix);
  const C = 320, ringR = 225 + 34;
  const ages = [...svg.matchAll(/<text class="agev" x="([-\d.]+)" y="([-\d.]+)"[^>]*>([^<]+)<\/text>/g)]
    .map(([, x, y, t]) => ({ x: +x, y: +y, t }))
    .filter((o) => o.t.endsWith('y') && Math.hypot(o.x - C, o.y - C) < ringR)
    .map((o) => ({ ...o, k: ((Math.atan2(o.y - C, o.x - C) * 180) / Math.PI - 180 + 720) % 360 }))
    .sort((a, b) => a.k - b.k);
  ok(ages.length === 56, `matrix ring: all 56 points carry an age (${ages.length})`);
  const seq = ages.map((o) => parseFloat(o.t));
  ok(seq.every((v, i) => i === 0 || v > seq[i - 1]), 'matrix ring: ages ascend clockwise from the 0y vertex');
  ok(seq[0] === 1 && seq[seq.length - 1] === 78.5, `matrix ring: spans 1y → 78.5y (${seq[0]} → ${seq[seq.length - 1]})`);
  ok(/>0y<\/text>/.test(svg) && /<text[^>]*font-size="10"[^>]*>70y<\/text>/.test(svg), 'matrix ring: decade marks present and enlarged');

  // Octagram seats show the engine's values where the reference draws them:
  // the chord carries its own three discs, the money chain sits beside the
  // center, and orange marks C2/D2 (the chakra table's Svadhisthana rung)
  const seat = (pt) => (svg.match(new RegExp(`<g data-pt="${pt}">.*?>([^<>]+)</text></g>`)) || [])[1];
  const m = c.matrix;
  const seats = {
    'money-k1': m.money.k1, 'money-k2': m.money.k2,
    'chord-a': m.loveMoneyLine.a, 'chord-mid': m.loveMoneyLine.mid, 'chord-b': m.loveMoneyLine.b,
    'right-p2': m.chains.right.p2, 'right-p3': m.chains.right.p3, 'bottom-p2': m.chains.bottom.p2, 'bottom-p3': m.chains.bottom.p3,
  };
  const wrong = Object.entries(seats).filter(([pt, v]) => seat(pt) !== String(v)).map(([pt]) => pt);
  ok(!wrong.length, `matrix octagram: all nine seats show their engine value (${wrong.join(', ') || 'ok'})`);
  const orange = [...svg.matchAll(/<g data-pt="(\w+-p\d)"><circle[^>]*fill="#E67E22"/g)].map((x) => x[1]).sort().join(',');
  ok(orange === 'bottom-p2,right-p2' && m.chakras[5].physics === m.chains.right.p2 && m.chakras[5].energy === m.chains.bottom.p2,
    `matrix octagram: orange marks C2 and D2, the table's Svadhisthana values (${orange})`);

  // Bodygraph: every gate chipped, the four Variables drawn from real colors
  const hdsvg = hdGraphSVG(c.hd);
  ok((hdsvg.match(/data-g="/g) ?? []).length === 64, 'bodygraph: all 64 gates chipped');
  ok((hdsvg.match(/data-center="/g) ?? []).length === 9, 'bodygraph: nine centers');
  ok(['DETERMINATION', 'ENVIRONMENT', 'PERSPECTIVE', 'MOTIVATION'].every((v) => hdsvg.includes(v)), 'bodygraph: four Variable arrows');
  ok(hdsvg.includes('DESIGN') && hdsvg.includes('PERSONALITY'), 'bodygraph: both activation panels');
  ok(!hdsvg.includes('NaN') && !svg.includes('NaN'), 'plates: no NaN geometry');
  ok(hdGraphSVG(null).startsWith('<svg'), 'bodygraph: empty plate renders without a chart');
  ok((hdsvg.match(/style="(?:fill|stroke):var\(--hd-p, #26232C\)/g) || []).length === 34 && !/ (?:fill|stroke)="var\(/.test(hdsvg),
    'bodygraph: the Personality column and arrows take the theme’s ink, in style only (the PNG export repaints var() attributes)');
}

// ————— 5e · nakshatra purushartha vs the standard table (fix 2026-12-04) —————
// The D A K M M K A D cycle runs over the 28 stars of the old count, Abhijit
// (Kama) between Uttara Ashadha and Shravana. Run over 27, every star from
// Shravana on read one step off (a body in Purva Bhadrapada showed Dharma).
// The 27 values below follow Komilla Sutton, Dennis Harness and Bepin Behari.
{
  const { PURUSHARTHA, nakshatraDetail } = await import('../lib/atlas/nakshatra-meta.mjs');
  const WANT = [
    'Dharma', 'Artha', 'Kama', 'Moksha', 'Moksha', 'Kama', 'Artha', 'Dharma', 'Dharma',  // Ashwini … Ashlesha
    'Artha', 'Kama', 'Moksha', 'Moksha', 'Kama', 'Artha', 'Dharma', 'Dharma', 'Artha',   // Magha … Jyeshtha
    'Kama', 'Moksha', 'Moksha', 'Artha', 'Dharma', 'Dharma', 'Artha', 'Kama', 'Moksha',  // Mula … Revati
  ];
  const stars = Array.from({ length: 27 }, (_, i) => nakshatraDetail(i * (360 / 27) + 1));
  const offTable = stars.filter((n, i) => PURUSHARTHA[i] !== WANT[i]).map((n) => `${n.name} ${PURUSHARTHA[n.index]}`);
  ok(PURUSHARTHA.length === 27 && offTable.length === 0, `nakshatra: the purushartha table holds all 27 standard values (${offTable.join(', ') || 'ok'})`);
  const offRead = stars.filter((n, i) => n.index !== i || n.purushartha !== WANT[i]).map((n) => `${n.name} ${n.purushartha}`);
  ok(offRead.length === 0, `nakshatra: a body in each star reads its own purushartha (${offRead.join(', ') || 'ok'})`);
}

// ————— 6 · noon-cast honesty —————
{
  const c = castAll({ date: '1990-06-15', time: null, timeUnknown: true, lat: 40.7128, lon: -74.0060, tz: 'America/New_York' });
  ok(c.meta.noonCast === true, 'noon cast flagged');
  ok(c.hd === null, 'noon cast: HD withheld');
}

const ROOT_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
// ————— 6b · Chara Dasha anchoring + the profile store (audit 2026-08-11) —————
{
  const { charaDasha } = await import('../lib/atlas/jaimini.mjs');
  const { saveProfile, deleteProfile, restoreProfile, getProfile } = await import('../lib/profiles.mjs');

  // The timeline must start on the LOCAL civil birth date. It used to be built
  // from the UT instant's calendar fields, so any birth that crosses the UTC
  // boundary shifted all 12 majors and all 144 subs by a day.
  const sameDay = { date: '1988-03-14', time: '15:05', tz: 'Europe/Athens', lat: 37.98, lon: 23.73 };
  const utBefore = { ...sameDay, time: '01:30' };                       // UT = 13 Mar
  const utAfter = { date: '1988-03-14', time: '20:00', tz: 'America/New_York', lat: 40.71, lon: -74.01 }; // UT = 15 Mar
  for (const [label, b] of [['same UT day', sameDay], ['UT day before', utBefore], ['UT day after', utAfter]]) {
    const first = castAll(b).jaimini.charaDasha.majors[0].start;
    const iso = new Date(first).toISOString().slice(0, 10);
    ok(iso === '1988-03-14', `chara: anchored on the local birth date, ${label} (got ${iso})`);
  }

  // 12 signs cover 12–144 years, so one cycle can be outlived; `current` then
  // silently went null and the whole "currently running" answer disappeared.
  for (const birth of [
    { date: '1990-06-15', time: '14:30', lat: 40.7128, lon: -74.0060, tz: 'America/New_York' },
    { date: '1975-11-02', time: '06:15', lat: 51.5074, lon: -0.1278, tz: 'Europe/London' },
  ]) {
    const cd = castAll(birth).jaimini.charaDasha;
    if (cd.note) continue;
    ok(cd.majors.length === 24, `chara: two cycles across ${birth.date} (got ${cd.majors.length})`);
    ok(!!cd.current, 'chara: a current period resolves');
  }

  // Sub-periods are counted from the major's own start, day clamped to the
  // month's end. They used to be chained month to month, so a 29th–31st start
  // rolled over (31 Jan + 1 month → "31 Feb" → 3 Mar), every later sub drifted
  // by days and the last ran past the major.
  for (const date of ['1990-01-31', '1993-10-29', '1992-02-29']) {
    const cd = castAll({ date, time: '12:00', lat: 37.98, lon: 23.73, tz: 'Europe/Athens' }).jaimini.charaDasha;
    let bad = null;
    for (const m of cd.majors) {
      const s0 = new Date(m.start);
      for (let k = 0; k < 12 && !bad; k++) {
        const total = s0.getUTCMonth() + k * m.years;
        const y = s0.getUTCFullYear() + Math.floor(total / 12), mo = total % 12;
        const want = Date.UTC(y, mo, Math.min(s0.getUTCDate(), new Date(Date.UTC(y, mo + 1, 0)).getUTCDate()));
        if (+m.subs[k].start !== want) bad = `${m.signName} sub ${k + 1} starts ${dtIso(m.subs[k].start)}, want ${dtIso(want)}`;
        else if (k < 11 && +m.subs[k].end !== +m.subs[k + 1].start) bad = `${m.signName} sub ${k + 1} does not meet sub ${k + 2}`;
      }
      if (!bad && +m.subs[11].end !== +m.end) bad = `${m.signName} last sub ends ${dtIso(m.subs[11].end)}, major ends ${dtIso(m.end)}`;
      if (bad) break;
    }
    ok(!bad, `chara: subs counted from the major's start, day clamped (born ${date}${bad ? ` — ${bad}` : ''})`);
  }

  // Scorpio (Mars, Ketu) and Aquarius (Saturn, Rahu) have two lords. Rao, p. 44:
  // with one at home and the other away, the one at home is ignored and the years
  // are counted to the other; with both at home they are 12. The engine used to
  // give 12 for one at home. The chart is his Model Horoscope Two (p. 31), with
  // Rahu in Aquarius and Saturn in Virgo, and the years are his table's
  // (pp. 42–43). With both lords away, the one with more planets beside it is
  // counted to, and degree breaks a tie (pp. 44, 73).
  {
    const MODEL_TWO = { sun: [3, 7 + 23 / 60], moon: [11, 19 + 32 / 60], mars: [2, 20 + 22 / 60], mercury: [4, 2 + 24 / 60], jupiter: [11, 20 + 47 / 60], venus: [4, 18 + 33 / 60], saturn: [5, 4 + 50 / 60], rahu: [10, 17 + 33 / 60], ketu: [4, 17 + 33 / 60] };
    const yearsOf = (moved) => {
      const seat = Object.fromEntries(Object.entries({ ...MODEL_TWO, ...moved }).map(([body, [sign, degInSign]]) => [body, { body, sign, degInSign }]));
      const { rahu, ketu, ...planets } = seat;
      const { majors } = charaDasha({ ascSign: 5, planets: Object.values(planets), nodes: { rahu, ketu } }, { year: 1951, month: 7, day: 24 });
      return Object.fromEntries(majors.slice(0, 12).map((m) => [m.signName, m.years]));
    };
    const got = yearsOf({});
    const book = { Virgo: 1, Libra: 10, Scorpio: 9, Sagittarius: 3, Capricorn: 4, Aquarius: 5, Pisces: 12, Aries: 2, Taurus: 3, Gemini: 2, Cancer: 4, Leo: 1 };
    ok(JSON.stringify(got) === JSON.stringify(book), `chara: Rao's Model Horoscope Two has the years he prints, Rahu at home in Aquarius ignored (${JSON.stringify(got)})`);
    const marsHome = yearsOf({ mars: [7, 20] }).Scorpio, ketuHome = yearsOf({ ketu: [7, 5], rahu: [1, 5] }).Scorpio, bothHome = yearsOf({ mars: [7, 20], ketu: [7, 5], rahu: [1, 5] }).Scorpio;
    ok(marsHome === 9 && ketuHome === 7 && bothHome === 12, `chara: Scorpio counts to the lord that is away, 12 with both at home (${marsHome}, ${ketuHome}, ${bothHome})`);
    const satHome = yearsOf({ saturn: [10, 4], rahu: [5, 5], ketu: [11, 5] }).Aquarius, bothAqu = yearsOf({ saturn: [10, 4] }).Aquarius;
    ok(satHome === 5 && bothAqu === 12, `chara: Aquarius the same, with Saturn and Rahu (${satHome}, ${bothAqu})`);
    // Mars is higher in degree here, and Ketu has Mercury and Venus beside it.
    const twoToOne = yearsOf({ moon: [2, 5] }).Scorpio, twoToTwo = yearsOf({ moon: [2, 5], sun: [2, 7] }).Scorpio, outer = yearsOf({ uranus: [2, 5], neptune: [2, 7], pluto: [2, 9] }).Scorpio;
    ok(twoToOne === 9 && twoToTwo === 7 && outer === 9, `chara: more planets beside a lord wins, a tie goes to the higher degree, the outer three don't count (${twoToOne}, ${twoToTwo}, ${outer})`);
    // Rahu and Ketu are company too (pp. 69, 81). Places made up so that without Rahu
    // beside Mars, or Ketu beside Saturn, it is a tie and the other lord's degree wins.
    const withRahu = yearsOf({ rahu: [2, 25], ketu: [8, 25], sun: [2, 7], moon: [8, 5] }).Scorpio, withKetu = yearsOf({ ketu: [5, 25], rahu: [11, 25], sun: [5, 7], mercury: [5, 9] }).Aquarius;
    ok(withRahu === 7 && withKetu === 5, `chara: Rahu and Ketu count as company (${withRahu}, ${withKetu})`);

    // His other two model horoscopes, One and Three: places typed from the pages as
    // Sign + degrees.minutes, in the order Sun, Moon, Mars, Mercury, Jupiter, Venus,
    // Saturn, Rahu, Ketu, then the years he prints for the two signs (pp. 41–43). By
    // degree alone one of the two comes out wrong in each.
    const PRINTED = [
      ['p. 30', 'Ari8.46 Lib6.27 Tau19.30 Pis15.15 Ari1.21 Tau24.21 Ari11.05 Vir26.32 Pis26.32', { Scorpio: 4, Aquarius: 10 }],
      ['p. 31', 'Aqu4.11 Tau16.06 Tau9.30 Aqu6.20 Sco7.21 Aqu27.21 Sag11.05 Vir20.32 Pis20.32', { Scorpio: 6, Aquarius: 5 }],
    ];
    const { SIGNS } = await import('../lib/engine/jyotish.js');
    const wrong = PRINTED.flatMap(([page, row, years]) => {
      const seats = Object.fromEntries(row.split(' ').map((p, i) => [['sun', 'moon', 'mars', 'mercury', 'jupiter', 'venus', 'saturn', 'rahu', 'ketu'][i], [SIGNS.findIndex((s) => s.startsWith(p.slice(0, 3))), +p.slice(3).split('.')[0] + p.split('.')[1] / 60]]));
      const mine = yearsOf(seats);
      return Object.entries(years).filter(([sign, y]) => mine[sign] !== y).map(([sign, y]) => `${page} ${sign} ${mine[sign]}, he prints ${y}`);
    });
    ok(!wrong.length, `chara: Scorpio and Aquarius have the years Rao prints in his other two model horoscopes${wrong.length ? ` (${wrong.join('; ')})` : ''}`);
  }

  // Slug validation lives at the write, not at the route — POST used to take
  // body.slug verbatim into join(DIR, slug + '.json').
  for (const bad of ['../../../../tmp/qa-evil', '/etc/qa-evil', 'Has Spaces', '..', 'UPPER']) {
    let threw = false;
    try { saveProfile({ name: 'QA', slug: bad, birth: { date: '1990-01-01', time: '01:00', lat: 1, lon: 1, tz: 'UTC' } }, { isNew: true }); } catch { threw = true; }
    ok(threw, `profiles: slug '${bad}' refused on save`);
  }
  ok(getProfile('../../etc/passwd') === null, 'profiles: traversal slug reads null, never a path');

  // Nothing here may be unrecoverable: a save keeps a copy, a delete is reversible.
  {
    const qb = { date: '1990-01-01', time: '01:00', lat: 1, lon: 1, tz: 'UTC' };
    const slug = 'zz-durability-qa';
    saveProfile({ name: 'ZZ Durability QA', slug, birth: qb }, { isNew: true });
    saveProfile({ name: 'ZZ Durability QA', slug, birth: { ...qb, time: '02:00' } });
    const hist = readdirSync(join(ROOT_DIR, 'data/history')).filter((f) => f.startsWith(`${slug}--`));
    ok(hist.length >= 1, 'durability: a save keeps the version it replaced');
    const inTrash = () => readdirSync(join(ROOT_DIR, 'data/trash')).filter((f) => f.startsWith(`${slug}--`));
    const there = join(ROOT_DIR, 'data/profiles', `${slug}.json`), was = readFileSync(there, 'utf8'), file = deleteProfile(slug);
    ok(getProfile(slug) === null, 'durability: delete removes it from the desk');
    ok(inTrash().join() === file && deleteProfile(slug) === null, 'durability: delete is recoverable from data/trash, and says under which name');
    const back = restoreProfile(file);
    ok(back?.slug === slug && readFileSync(there, 'utf8') === was && !inTrash().length, 'durability: restore puts the same file back');
    const again = deleteProfile(slug), refused = (f) => { try { restoreProfile(f); return 200; } catch (e) { return e.status; } };
    ok([`../trash/${again}`, `../profiles/${slug}.json`, `${slug}.json`, 'nobody--2027-01-02T10-00-00-000Z.json', '', null, undefined, {}].every((f) => refused(f) === 404), 'durability: restore takes only a file of the trash');
    saveProfile({ name: 'ZZ Durability QA', slug, birth: qb, notes: 'someone new' }, { isNew: true });
    ok(refused(again) === 409 && getProfile(slug).notes === 'someone new' && inTrash().join() === again, 'durability: and writes over nobody with the same name');
    deleteProfile(slug);
    for (const f of inTrash()) rmSync(join(ROOT_DIR, 'data/trash', f));
    for (const f of hist) rmSync(join(ROOT_DIR, 'data/history', f));
  }

  // The ephemeris is pinned: every planetary position comes from it, and a
  // caret range let `npm install` change every chart silently.
  {
    const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
    const want = pkg.dependencies['astronomy-engine'];
    ok(/^\d+\.\d+\.\d+$/.test(want), `deps: astronomy-engine pinned exactly (got ${want})`);
    const got = JSON.parse(readFileSync(join(ROOT_DIR, 'node_modules/astronomy-engine/package.json'), 'utf8')).version;
    ok(got === want, `deps: installed astronomy-engine matches the pin (${got} vs ${want})`);
  }

  // South Indian: a label must never render inside the neighbouring sign's cell.
  // Parses the ACTUAL SVG the renderer emits and counts how many body labels
  // land in each cell's rectangle, against how many that sign should hold.
  // (A first version recomputed the layout maths inside the test — which meant
  // it was checking its own copy and passed happily with the fix reverted.)
  {
    const { placements, southIndianSVG } = await import('../lib/svg/charts.mjs');
    const M = 10, W = 440, cellSz = W / 4;
    const CELL = [[1,0],[2,0],[3,0],[3,1],[3,2],[3,3],[2,3],[1,3],[0,3],[0,2],[0,1],[0,0]];
    let mismatches = 0, seen = 0, crowded = 0;
    // a spread of synthetic births — enough charts across enough signs to
    // exercise every cell, and to force some crowded (5+ body) cells.
    const births = [];
    for (let mo = 1; mo <= 12; mo++) {
      for (const [lat, lon, tz] of [[40.7128, -74.0060, 'America/New_York'], [51.5074, -0.1278, 'Europe/London']]) {
        births.push({ date: `1985-${String(mo).padStart(2, '0')}-10`, time: '12:30', lat, lon, tz });
      }
    }
    for (const birth of births) {
      let c; try { c = castAll(birth); } catch { continue; }
      for (const n of [1, 2, 9, 60]) {
        const pl = placements(c.vedic, n);
        const want = Array.from({ length: 12 }, () => 0);
        for (const b of pl.bodies) want[b.sign]++;
        if (want.some((w) => w >= 5)) crowded++;
        const svg = southIndianSVG(pl, {});
        // body labels are the bold ones; sign watermarks and house numbers are not
        const got = Array.from({ length: 12 }, () => 0);
        for (const m of svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*font-weight="600"[^>]*>([^<]*)</g)) {
          if (m[3] === 'La') continue;          // the lagna marker shares font-weight 600
          const lx = parseFloat(m[1]), ly = parseFloat(m[2]);
          seen++;
          const idx = CELL.findIndex(([cc, rr]) => {
            const x0 = M + cc * cellSz, y0 = M + rr * cellSz;
            return lx >= x0 && lx <= x0 + cellSz && ly >= y0 && ly <= y0 + cellSz;
          });
          if (idx >= 0) got[idx]++;
        }
        for (let sg = 0; sg < 12; sg++) if (got[sg] !== want[sg]) mismatches++;
      }
    }
    ok(seen > 500, `charts: south layout exercised (${seen} labels drawn)`);
    ok(crowded > 0, `charts: crowded cells actually present in the fixtures (${crowded})`);
    ok(mismatches === 0, `charts: every label lands in its own sign's cell (${mismatches} cells off)`);
  }

  // South Indian geometry, measured on the ACTUAL SVG, one crowded sign at a
  // time: 1–12 bodies in each of the twelve cells, with the lagna there, for
  // the widest D1 labels ("Su 24°ʀ") and for varga labels ("Su"); every other
  // chart standalone, page background included. Text boxes use the monospace
  // advance (0.6em) and the full em in height.
  // - Labels: all drawn, inside their cell, clear of the sign's glyph and
  //   name, the house number, La and each other. Three bodies in one sign
  //   used to put the top label on the sign's name (2026-12-03).
  // - Lagna corner: "La" sits inside the triangle its stroke cuts off, and
  //   the stroke clears every other mark and label. With 33-unit legs the
  //   stroke ran into the "a" (2026-12-04).
  // - Grid: the center box's four edges are drawn, no line runs through the
  //   box, and nothing painted after the grid comes within a pixel of those
  //   edges. A panel-colored square over a full grid sat 0.25 units inside
  //   them, and PDF viewers that snap fills to pixels erased the bottom edge
  //   (2026-12-04).
  {
    const { southIndianSVG } = await import('../lib/svg/charts.mjs');
    const M = 10, cellSz = 110, A = M + cellSz, B = M + 3 * cellSz;   // the center box spans A..B both ways
    const CELL = [[1,0],[2,0],[3,0],[3,1],[3,2],[3,3],[2,3],[1,3],[0,3],[0,2],[0,1],[0,0]];
    const KEYS = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'rahu', 'ketu', 'uranus', 'neptune', 'pluto'];
    const EDGES = [[A, A, A, B], [B, A, B, B], [A, A, B, A], [A, B, B, B]];   // x1 y1 x2 y2
    const SNAP = 0.45 + 1;                  // half the 0.9 grid stroke, plus a pixel
    const CLEAR = (0.6 + 1) * Math.SQRT2;   // half the 1.2 La stroke plus a pixel, counted in x + y
    const box = (attrs, text) => {
      const num = (k, d = 0) => { const m = attrs.match(new RegExp(`${k}="(-?[\\d.]+)`)); return m ? parseFloat(m[1]) : d; };
      const x = num(' x'), y = num(' y'), fs = num('font-size', 16);
      const chars = [...text.replace(/︎/g, '')].length;
      const ls = /letter-spacing="([\d.]+)em"/.exec(attrs);
      const w = chars * (0.6 + (ls ? parseFloat(ls[1]) : 0)) * fs;
      const anchor = /text-anchor="(\w+)"/.exec(attrs)?.[1] ?? 'start';
      const x1 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
      const central = /dominant-baseline="central"/.test(attrs);
      return { x1, x2: x1 + w, y1: central ? y - fs / 2 : y - 0.8 * fs, y2: central ? y + fs / 2 : y + 0.2 * fs, text, attrs };
    };
    const hit = (a, b) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
    // every path as straight segments, from its absolute M/L/H/V commands
    const segments = (svg) => [...svg.matchAll(/<path d="([^"]+)"/g)].flatMap((m) => {
      const out = []; let x = 0, y = 0;
      for (const [, cmd, args] of m[1].matchAll(/([MLHV])([-\d.\s]+)/g)) {
        const v = args.trim().split(/\s+/).map(Number);
        const nx = cmd === 'V' ? x : v[0], ny = cmd === 'H' ? y : cmd === 'V' ? v[0] : v[1];
        if (cmd !== 'M') out.push([x, y, nx, ny]);
        x = nx; y = ny;
      }
      return out;
    });
    const miscount = [], outside = [], onMarks = [], onEach = [], laOut = [], onStroke = [], undrawn = [], through = [], painted = [];
    for (const deg of [24.5, null]) for (let n = 1; n <= 12; n++) for (let s = 0; s < 12; s++) {
      const svg = southIndianSVG({ varga: deg == null ? 'D2' : 'D1', ascSign: s, timeUnknown: false,
        bodies: KEYS.slice(0, n).map((key) => ({ key, sign: s, deg, retro: deg != null })) }, { standalone: n % 2 === 0 });
      const [cc, rr] = CELL[s]; const x0 = M + cc * cellSz, y0 = M + rr * cellSz;
      const tag = `${deg == null ? 'varga' : 'D1'} n=${n}`;
      const all = [...svg.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)].map((m) => ({ ...box(m[1], m[2]), at: m.index }));
      const texts = all.filter((b) => { const cx = (b.x1 + b.x2) / 2, cy = (b.y1 + b.y2) / 2; return cx >= x0 && cx <= x0 + cellSz && cy >= y0 && cy <= y0 + cellSz; });
      // body labels are bold AND centered on their y; "La" is bold on the baseline
      const bodies = texts.filter((t) => /font-weight="600"/.test(t.attrs) && /dominant-baseline="central"/.test(t.attrs));
      const marks = texts.filter((t) => !bodies.includes(t));   // glyph, sign name, house number, La
      if (bodies.length !== n || marks.length !== 4) miscount.push(`${tag}: ${bodies.length} labels, ${marks.length} marks`);
      for (const b of bodies) {
        if (b.x1 < x0 + 1 || b.x2 > x0 + cellSz - 1 || b.y1 < y0 + 1 || b.y2 > y0 + cellSz - 1) outside.push(`${tag}: ${b.text}`);
        for (const f of marks) if (hit(b, f)) onMarks.push(`${tag}: ${b.text} on ${f.text}`);
      }
      for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
        if (hit(bodies[i], bodies[j])) onEach.push(`${tag}: ${bodies[i].text} on ${bodies[j].text}`);
      }
      // The lagna corner: one stroke from the cell's left side to its top. A
      // box is inside the corner when its far corner stays short of the line
      // x + y = leg, and clear of it when its near corner is past the line.
      const segs = segments(svg);
      const la = segs.find(([a, b, c, d]) => a === x0 && b > y0 && c > x0 && d === y0);
      const leg = la ? la[1] - y0 : 0;
      if (!la || la[2] - x0 !== leg) laOut.push(`${tag}: no square lagna corner`);
      for (const t of [...marks, ...bodies]) {
        if (t.text === 'La') {
          const far = (t.x2 - x0) + (t.y2 - y0);
          if (far > leg - CLEAR || t.x1 < x0 + 1 || t.y1 < y0 + 1) laOut.push(`${tag}: La reaches ${far} of ${leg}`);
        } else if ((t.x1 - x0) + (t.y1 - y0) < leg + CLEAR) onStroke.push(`${tag}: ${t.text}`);
      }
      // the grid around the center box
      for (const [x1, y1, x2, y2] of EDGES) {
        const drawn = segs.some(([a, b, c, d]) => (x1 === x2
          ? a === x1 && c === x1 && Math.min(b, d) <= y1 && Math.max(b, d) >= y2
          : b === y1 && d === y1 && Math.min(a, c) <= x1 && Math.max(a, c) >= x2));
        if (!drawn) undrawn.push(`${tag}: ${x1},${y1} to ${x2},${y2}`);
      }
      for (const [a, b, c, d] of segs) {
        for (let t = 0; t <= 1; t += 0.02) {
          const px = a + (c - a) * t, py = b + (d - b) * t;
          if (px > A + 1 && px < B - 1 && py > A + 1 && py < B - 1) { through.push(`${tag}: ${a},${b} to ${c},${d}`); break; }
        }
      }
      // filled rects and text painted after the grid (the renderer fills no other shape)
      const gridAt = svg.indexOf('<path');
      const fills = [...svg.matchAll(/<rect([^>]*)>/g)].filter((m) => m.index > gridAt && !/fill="none"/.test(m[1])).map((m) => {
        const v = (k) => parseFloat(new RegExp(`\\b${k}="(-?[\\d.]+)`).exec(m[1])?.[1] ?? '0');
        return { x1: v('x'), y1: v('y'), x2: v('x') + v('width'), y2: v('y') + v('height'), text: 'a filled rect' };
      });
      for (const p of [...fills, ...all.filter((t) => t.at > gridAt)]) {
        const edge = EDGES.find(([x1, y1, x2, y2]) => hit(p, { x1: x1 - SNAP, y1: y1 - SNAP, x2: x2 + SNAP, y2: y2 + SNAP }));
        if (edge) painted.push(`${tag}: ${p.text} on ${edge.join(',')}`);
      }
    }
    const first = (a) => (a.length ? `, first: ${a[0]}` : '');
    ok(miscount.length === 0, `charts: south crowded cells draw every label and all four marks (${miscount.length} off${first(miscount)})`);
    ok(outside.length === 0, `charts: south labels stay inside their cell, 1–12 bodies (${outside.length} out${first(outside)})`);
    ok(onMarks.length === 0, `charts: south labels clear the sign glyph and name, the house number and La (${onMarks.length} overlaps${first(onMarks)})`);
    ok(onEach.length === 0, `charts: south labels never overlap each other (${onEach.length} overlaps${first(onEach)})`);
    ok(laOut.length === 0, `charts: south "La" sits inside the corner its stroke cuts off (${laOut.length} out${first(laOut)})`);
    ok(onStroke.length === 0, `charts: south La stroke clears the sign glyph and name, the house number and every label (${onStroke.length} touching${first(onStroke)})`);
    ok(undrawn.length === 0, `charts: south center box keeps all four edges (${undrawn.length} missing${first(undrawn)})`);
    ok(through.length === 0, `charts: south grid runs no line through the center box (${through.length} found${first(through)})`);
    ok(painted.length === 0, `charts: south paints nothing over the center box's edges (${painted.length} found${first(painted)})`);
  }
  let delThrew = false;
  try { deleteProfile('../../../../tmp/qa-evil'); } catch { delThrew = true; }
  ok(delThrew, 'profiles: traversal slug refused on delete');
}

// ————— 6c · follow-up fixes (review 2026-08-12) —————
{
  const { fieldOf, researchRows, researchMd, researchCsv } = await import('../lib/md/bulk.mjs');
  const { placements, southIndianSVG, northIndianSVG } = await import('../lib/svg/charts.mjs');
  const { saveProfile, deleteProfile } = await import('../lib/profiles.mjs');

  // — varga columns are sign-only; a nakshatra/degree sub-attribute returns null —
  const cC = castAll({ date: '1990-06-15', time: '14:30', lat: 40.7128, lon: -74.0060, tz: 'America/New_York' });
  ok(fieldOf(cC, 'd9.moon.sign') && fieldOf(cC, 'd9.moon.nakshatra') === null && fieldOf(cC, 'd9.moon.degree') === null,
    'bulk: d9.body.sign resolves, d9.body.nakshatra/degree return null');

  // — research table withholds hour-sensitive columns for a noon cast and keeps them out of the tally —
  const mk = (name, timeUnknown, tags = []) => ({
    profile: { name, slug: 'x', category: 'research', tags, birth: { date: '1990-06-15', time: timeUnknown ? null : '14:30', timeUnknown, place: 'x' } },
    cast: castAll({ date: '1990-06-15', time: timeUnknown ? '12:00' : '14:30', lat: 40.7128, lon: -74.006, tz: 'America/New_York', timeUnknown }),
  });
  const tbl = researchRows([mk('Timed', false), mk('NoTime', true)], { columns: ['lagna.sign', 'moon.pada', 'moon.sign'] });
  ok(tbl.rows[1].values[0] === null && tbl.rows[1].values[1] === null,
    'bulk: noon cast withholds lagna.sign and moon.pada (hour-sensitive)');
  ok(tbl.rows[1].values[2] !== null, 'bulk: noon cast keeps moon.sign (usable)');
  const md = researchMd(tbl, {});
  ok(/lagna\.sign\*\* — Virgo ×1 _\(\+1 time-unknown/.test(md), 'bulk: tally excludes the withheld cell');
  ok(!/read sign and nakshatra only/.test(md) && /ascendant, houses, varga lagnas and pada/.test(md),
    'bulk: the caveat names the ascendant/pada as unreliable, not the reverse');

  // — CSV formula-injection guard and markdown pipe escaping —
  const csv = researchCsv(researchRows([mk('=cmd', false, ['@vip'])], { columns: ['moon.sign'] }));
  const dataRow = csv.split('\n')[1];
  ok(dataRow.startsWith("'=cmd,"), `csv: a leading = in a name is guarded with an apostrophe (got ${dataRow.slice(0, 12)})`);
  ok(dataRow.includes("'@vip"), 'csv: an @-prefixed tag cell is guarded too');
  const mdPipe = researchMd(researchRows([mk('Bad|Name', false)], { columns: ['moon.sign'] }), {});
  ok(mdPipe.includes('Bad\\|Name'), 'bulk: a | in a name is escaped in the research table');

  // — backup filenames never collide, even at same-millisecond writes —
  const qb = { date: '1990-01-01', time: '01:00', lat: 1, lon: 1, tz: 'UTC' };
  saveProfile({ name: 'ZZ Backup QA', slug: 'zz-backup-qa', birth: qb }, { isNew: true });
  for (let i = 0; i < 5; i++) saveProfile({ name: 'ZZ Backup QA', slug: 'zz-backup-qa', birth: { ...qb, time: `0${i}:00` } });
  const hist = readdirSync(join(ROOT_DIR, 'data/history')).filter((f) => f.startsWith('zz-backup-qa--'));
  ok(hist.length === new Set(hist).size && hist.length >= 5,
    `durability: ${hist.length} history copies, all uniquely named (no same-ms overwrite)`);
  deleteProfile('zz-backup-qa');
  for (const dir of ['data/trash', 'data/history']) {
    for (const f of readdirSync(join(ROOT_DIR, dir)).filter((f) => f.startsWith('zz-backup-qa--'))) rmSync(join(ROOT_DIR, dir, f));
  }

  // — noon-cast charts: fictional lagna/houses suppressed, caveat stamped, signs kept —
  const noon = castAll({ date: '1990-06-15', time: '12:00', lat: 40.7128, lon: -74.006, tz: 'America/New_York', timeUnknown: true });
  const sNoon = southIndianSVG(placements(noon.vedic, 1, { timeUnknown: true }), {});
  ok(!/>La</.test(sNoon) && /no birth time/.test(sNoon), 'charts: noon South drops the La marker and stamps a caveat');
  ok((sNoon.match(/font-weight="600"/g) ?? []).length >= 9, 'charts: noon South still draws the planets by sign');
  const sTimed = southIndianSVG(placements(cC.vedic, 1, { timeUnknown: false }), {});
  ok(/>La</.test(sTimed) && !/no birth time/.test(sTimed), 'charts: a timed chart keeps La and no caveat');
  ok(/houses are a noon guess/.test(northIndianSVG(placements(noon.vedic, 1, { timeUnknown: true }), {})),
    'charts: noon North stamps the house-framing caveat');

  // — dasha exports never print a pre-birth date (the first mahadasha's nominal
  //   start precedes birth; the timeline clamps to the birth instant) —
  const { dashasMd } = await import('../lib/md/format.mjs');
  // A tiny Venus balance means the nominal Venus MD starts ~19y before birth.
  const cClamp = castAll({ date: '1999-05-24', time: '08:15', lat: 37.98, lon: 23.73, tz: 'Europe/Athens' });
  const birthYear = +new Date(cClamp.meta.utc).getUTCFullYear();
  const dmd = dashasMd(cClamp, { name: 'Clamp QA' });
  const dateCells = [...dmd.matchAll(/\| (\d{4})-\d{2}-\d{2} \|/g)].map((m) => +m[1]);
  ok(dateCells.length > 0 && Math.min(...dateCells) >= birthYear,
    `dashas: no export date precedes the birth year ${birthYear} (min ${Math.min(...dateCells)})`);
  const firstRow = dmd.split('\n').find((l) => l.startsWith('| **'));
  ok(/\| birth \|/.test(firstRow) && firstRow.includes(`${birthYear}-`),
    `dashas: first mahadasha row reads Age "birth" and starts in the birth year (${firstRow})`);
}

// ————— 6e · the live sky: every body's stay, both zodiacs (2026-10-05) —————
{
  const { skyNow } = await import('../lib/atlas/sky.mjs');
  const { SIGNS } = await import('../lib/engine/jyotish.js');
  const { Seasons } = await import('astronomy-engine');
  const AT = new Date('2026-10-05T12:00:00Z');
  const at = +AT;
  const sky = skyNow(AT);
  ok(sky.vedic.map((r) => r.key).join() === 'sun,moon,mercury,venus,mars,jupiter,saturn,rahu,ketu'
    && sky.tropical.length === 11, 'sky: nine grahas sidereal, eleven bodies tropical');

  // an independent read of where a body is — positions() + ayanamsa, none of sky.mjs
  const EK = { rahu: 'meanNode' };
  const lonOf = (key, zod, ms) => {
    const d = new Date(ms);
    const l = positions(d).bodies[EK[key] ?? key].lon;
    return zod === 'v' ? norm360(l - ayanamsa(d)) : l;
  };
  const signOf = (key, zod, ms) => SIGNS[Math.floor(lonOf(key, zod, ms) / 30)];
  const M2 = 2 * 60e3;
  const nextTo = (a, b) => [1, 11].includes((SIGNS.indexOf(b) - SIGNS.indexOf(a) + 12) % 12);
  const bad = [];
  for (const [zod, rows] of [['v', sky.vedic], ['t', sky.tropical]]) {
    for (const r of rows) {
      const since = Date.parse(r.stay.since), until = Date.parse(r.stay.until), tag = `${zod}:${r.key}`;
      if (!(since < at && at < until)) bad.push(`${tag} window`);
      if (signOf(r.key, zod, at) !== r.sign) bad.push(`${tag} sign now`);
      if (signOf(r.key, zod, since + M2) !== r.sign || signOf(r.key, zod, until - M2) !== r.sign) bad.push(`${tag} inside`);
      if (signOf(r.key, zod, since - M2) !== r.stay.from || signOf(r.key, zod, until + M2) !== r.stay.to) bad.push(`${tag} outside`);
      if (!nextTo(r.sign, r.stay.to) || !nextTo(r.stay.from, r.sign)) bad.push(`${tag} not adjacent`);
    }
  }
  ok(bad.length === 0, `sky: every body holds its sign from 'since' to 'until', and the neighbour outside (${bad.join(', ') || 'all 20 hold'})`);

  // an outside anchor for the search itself: astronomy-engine's own equinox
  const sunT = sky.tropical.find((r) => r.key === 'sun');
  const eqOff = Math.abs(Date.parse(sunT.stay.since) - +Seasons(2026).sep_equinox.date) / 60e3;
  ok(sunT.sign === 'Libra' && eqOff < 3, `sky: the Sun's tropical Libra ingress is the September equinox (off ${eqOff.toFixed(1)} min)`);
  const sunV = sky.vedic.find((r) => r.key === 'sun');
  ok(sunV.sign === 'Virgo' && sunV.stay.to === 'Libra' && /^2026-10-1[678]/.test(sunV.stay.until),
    `sky: the sidereal Sun reaches Libra (Tula sankranti) Oct 16–18 (${sunV.stay.until})`);
  const days = (r) => (Date.parse(r.stay.until) - Date.parse(r.stay.since)) / 86400e3;
  const moonV = sky.vedic.find((r) => r.key === 'moon');
  ok(days(moonV) > 2 && days(moonV) < 3 && days(sunV) > 29 && days(sunV) < 32,
    `sky: the Moon holds a sign 2–3 days, the Sun 29–32 (${days(moonV).toFixed(2)}d, ${days(sunV).toFixed(1)}d)`);
  const rahu = sky.vedic.find((r) => r.key === 'rahu'), ketu = sky.vedic.find((r) => r.key === 'ketu');
  ok(rahu.retro && ketu.retro && Math.abs(Date.parse(rahu.stay.until) - Date.parse(ketu.stay.until)) < M2,
    'sky: the mean nodes are retrograde and change sign at the same instant');

  // nakshatra + pada: in it just before its edge, in the reported next one just after
  const nakAt = (key, ms) => nakshatraOf(lonOf(key, 'v', ms));
  const badNak = [];
  for (const r of sky.vedic) {
    const n = r.nakshatra, u = Date.parse(n.until), pu = Date.parse(n.padaUntil);
    if (nakAt(r.key, u - M2).name !== n.name || nakAt(r.key, u + M2).name !== n.next) badNak.push(`${r.key} nakshatra`);
    if (!(pu <= u + 60e3) || nakAt(r.key, pu - M2).pada !== n.pada || nakAt(r.key, pu + M2).pada !== n.padaNext) badNak.push(`${r.key} pada`);
  }
  ok(badNak.length === 0, `sky: nakshatra and pada edges land where the body actually crosses (${badNak.join(', ') || 'all 9 hold'})`);
  const venus = sky.vedic.find((r) => r.key === 'venus');
  ok(venus.retro && venus.nakshatra.padaNext === venus.nakshatra.pada - 1,
    `sky: a retrograde graha steps BACK a pada (Venus ${venus.nakshatra.name} p${venus.nakshatra.pada} → p${venus.nakshatra.padaNext})`);

  // stations: each one is a real turn of the motion, and the 2026 calendar holds
  const speed = (key, ms) => positions(new Date(ms)).bodies[EK[key] ?? key].speed;
  const D1 = 86400e3, badSt = [];
  for (const r of [...sky.vedic, ...sky.tropical]) {
    const turn = (iso, before, after) => iso && !(Math.sign(speed(r.key, Date.parse(iso) - D1)) === before && Math.sign(speed(r.key, Date.parse(iso) + D1)) === after);
    if (turn(r.directOn, -1, 1)) badSt.push(`${r.key} direct`);
    if (turn(r.retroSince, 1, -1)) badSt.push(`${r.key} retro start`);
    if (turn(r.nextRetro, 1, -1)) badSt.push(`${r.key} next retro`);
  }
  ok(badSt.length === 0, `sky: every station is a real turn of motion (${badSt.join(', ') || 'all hold'})`);
  const merc = sky.vedic.find((r) => r.key === 'mercury');
  ok(/^2026-10-2[345]/.test(merc.nextRetro ?? '') && /^2026-11-1[345]/.test(venus.directOn ?? ''),
    `sky: Mercury turns retrograde ~Oct 24, Venus direct ~Nov 14 (${merc.nextRetro}, ${venus.directOn})`);

  // the cache: past an edge it moves on; back at the earlier instant it is still exact
  const moonT = sky.tropical.find((r) => r.key === 'moon');
  const later = skyNow(new Date(Date.parse(moonT.stay.until) + 3600e3)).tropical.find((r) => r.key === 'moon');
  ok(later.sign === moonT.stay.to && Math.abs(Date.parse(later.stay.since) - Date.parse(moonT.stay.until)) < M2,
    `sky: an hour past the Moon's exit the reading has moved on (${later.sign} since ${later.stay.since})`);
  const again = skyNow(AT);
  ok(JSON.stringify([again.vedic, again.tropical]) === JSON.stringify([sky.vedic, sky.tropical]),
    'sky: re-reading the earlier instant gives the identical answer (no stale edge served)');
  // nobody opens the dashboard for a lunar month: the Moon is back in the same
  // sign, and its stay must be this month's, not the one cached last month
  const mid = (Date.parse(moonT.stay.since) + Date.parse(moonT.stay.until)) / 2;
  skyNow(new Date(mid));
  const lunar = mid + 27.32 * 86400e3;
  const moonL = skyNow(new Date(lunar)).tropical.find((r) => r.key === 'moon');
  ok(moonL.sign === moonT.sign && Date.parse(moonL.stay.since) <= lunar && lunar < Date.parse(moonL.stay.until),
    `sky: a lunar month on, back in ${moonL.sign}, the stay is this month's (${moonL.stay.since} → ${moonL.stay.until})`);
  // the date picker goes BACK too: next month read first, then this instant. The
  // Moon is in the same nakshatra both times, and its nakshatra and pada exits
  // must be this visit's, not next month's. The
  // reference is a second copy of the module with empty caches; edges agree to
  // the search's own precision (a minute; stations ten).
  const fresh = await import('../lib/atlas/sky.mjs?fresh');
  skyNow(new Date(at + 27.321661 * 86400e3));
  const back = skyNow(AT), ref = fresh.skyNow(AT);
  const offMin = (a, b) => (a == null && b == null ? 0 : Math.abs(Date.parse(a) - Date.parse(b)) / 60e3);
  const badBack = [];
  back.vedic.forEach((r, i) => {
    const f = ref.vedic[i];
    if (!(offMin(r.nakshatra.until, f.nakshatra.until) <= 2 && offMin(r.nakshatra.padaUntil, f.nakshatra.padaUntil) <= 2)) badBack.push(`${r.key} nakshatra`);
  });
  for (const z of ['vedic', 'tropical']) {
    back[z].forEach((r, i) => {
      const f = ref[z][i];
      if (!(offMin(r.stay.since, f.stay.since) <= 2 && offMin(r.stay.until, f.stay.until) <= 2)) badBack.push(`${z} ${r.key} sign`);
      for (const k of ['retroSince', 'directOn', 'nextRetro']) if (!(offMin(r[k], f[k]) <= 10)) badBack.push(`${z} ${r.key} ${k}`);
    });
  }
  ok(badBack.length === 0, `sky: read a month ahead first, then today: every stay is today's (${badBack.join(', ') || 'all 20 hold'})`);
}

// ————— 6f · the Matrix age ring on the calendar —————
{
  const { dateAtAge } = await import('../lib/atlas/matrix-calendar.mjs');
  const { matrixMd } = await import('../lib/md/format.mjs');
  const { matrixGraphSVG } = await import('../lib/svg/matrixgraph.mjs');
  const castOn = (date) => castAll({ date, time: '12:00', lat: 0, lon: 0, tz: 'UTC' });
  const periods = (mx) => mx.ageRing.flatMap((s) => [s.corner, ...s.points]);
  const sample = castOn('1990-06-15');

  // a decade corner holds its whole year; the next dot opens the year after
  const c30 = sample.matrix.ageRing[3].corner;
  ok(c30.value === 7 && c30.start === '2020-06-15' && c30.end === '2021-06-15',
    `ring dates: the 30 corner runs from the 30th birthday to the 31st (${c30.value}: ${c30.start} → ${c30.end})`);

  // the dates sit beside the ring: arcana and printed ages stay the engine's
  const shape = (mx) => JSON.stringify(mx.ageRing.map((s) => s.points.map((p) => [p.value, p.label, p.bold])));
  ok(shape(sample.matrix) === shape(matrixChart(MX_FIX.date)), 'ring dates: arcana and printed ages match the raw engine ring');
  ok(sample.matrix.ageRing[0].points.map((p) => p.value).join() === MX_FIX.sectorA_NW.join(), 'ring dates: the pinned sector still reads true through the cast');

  // the calendar edges: no month rolls over, and a leap-day birth keeps its own day when it can
  ok(dateAtAge({ year: 1992, month: 8, day: 31 }, 2.5) === '1995-02-28', 'ring dates: Aug 31 + 2.5y stays in February');
  ok(dateAtAge({ year: 2000, month: 2, day: 29 }, 1) === '2001-02-28' && dateAtAge({ year: 2000, month: 2, day: 29 }, 4) === '2004-02-29',
    'ring dates: a Feb 29 birth lands on Feb 28 or 29, never March');
  ok(dateAtAge({ year: 2000, month: 12, day: 15 }, 1.5) === '2002-06-15', 'ring dates: a half-year crosses New Year cleanly');

  // no stretch of a life left off the dial: seamless, birth to 80, on the ring's own beat
  const months = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
  const bad = [];
  for (const date of ['1990-06-15', '2000-02-29', '1992-08-31', '1985-12-31', '1970-01-01']) {
    const list = periods(castOn(date).matrix);
    if (list.length !== 64) bad.push(`${date} has ${list.length} periods`);
    if (list[0].start !== date) bad.push(`${date} opens ${list[0].start}`);
    if (months(list[0].start, list.at(-1).end) !== 960) bad.push(`${date} closes ${list.at(-1).end}`);
    list.forEach((p, i) => {
      if (i && list[i - 1].end !== p.start) bad.push(`${date} seam at ${p.label}y`);
      if (![12, 18].includes(months(p.start, p.end))) bad.push(`${date} ${p.label}y spans ${months(p.start, p.end)}mo`);
    });
  }
  ok(bad.length === 0, `ring dates: every period opens where the last closed, birth to 80, 12 or 18 months each, 15 on average (${bad.slice(0, 5).join(', ') || 'five births hold'})`);
  const noon = castAll({ date: '1990-06-15', time: null, timeUnknown: true, lat: 40.7128, lon: -74.006, tz: 'America/New_York' }).matrix;
  ok(noon.ageRing[3].corner.start === '2020-06-15', 'ring dates: a noon cast loses nothing, the ring needs only the date');

  // every surface carries them
  const today = new Date().toISOString().slice(0, 10);
  const rows = matrixMd(sample, { name: 'QA' }).split('\n').filter((l) => /^\| .*\d{4}-\d{2}-\d{2} \| \d{4}-\d{2}-\d{2} \|/.test(l));
  const running = rows.filter((l) => l.includes('●'));
  const [, , from, to] = (running[0] ?? '').split('|').map((s) => s.trim());
  ok(rows.length === 64 && running.length === 1 && from <= today && today < to,
    `ring dates: matrix.md lists all 64 periods, the one running now marked (${running.length} marked, ${from} → ${to})`);
  ok(!matrixMd(castOn('1900-01-15'), { name: 'QA' }).includes(' ● |'), 'ring dates: past 80 the dial has ended, nothing is marked running');
  const plate = matrixGraphSVG(sample.matrix);
  ok(plate.includes('Ages 31–32.5 (2021-06-15 to 2022-12-15)'), 'ring dates: a ring dot’s hover carries its dates');
  ok(['1990', '2000', '2010', '2020', '2030', '2040', '2050', '2060'].every((y) => plate.includes(`>${y}</text>`)),
    'ring dates: the octagram prints each decade mark’s year');
}

// ————— 6g · PDF export: no line may fall out of the font —————
{
  const { createRequire } = await import('node:module');
  const { jsPDF } = createRequire(import.meta.url)('jspdf');
  const F = await import('../lib/md/format.mjs');
  const src = readFileSync(join(ROOT_DIR, 'ui/app.js'), 'utf8');
  const pdfText = new Function(`${src.match(/const PDF_OFF_FONT[\s\S]*?'\?'\);/)[0]}\nreturn pdfText;`)();
  // a line jsPDF could not encode goes out as 16-bit text, NUL before every character
  const garbled = (lines) => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFont('courier', 'normal'); doc.setFontSize(7.6);
    lines.forEach((l, i) => doc.text(l || ' ', 46, 46 + (i % 70) * 10));
    return /\u0000/.test(doc.output());
  };
  ok(garbled(['| 30y ● | 2020-06-15 |']), 'pdf: the check itself works, a raw ● does break a line');
  ok(pdfText('● 17°29′ → Șerban') === "* 17°29' -> Serban", `pdf: off-font characters become plain stand-ins (${pdfText('● 17°29′ → Șerban')})`);
  ok(pdfText('0–10 · é — “x”') === '0–10 · é — “x”', 'pdf: what the font can print is left alone');
  const cast = castAll({ date: '1990-06-15', time: '14:30', lat: 40.7128, lon: -74.006, tz: 'America/New_York' });
  const lines = Object.entries(F).filter(([k, fn]) => k.endsWith('Md') && typeof fn === 'function')
    .flatMap(([, fn]) => fn(cast, { name: 'QA Șțăîâ Name' }).split('\n'));
  {
    // the timing and tropical exports live in their own modules
    const { transitsFor } = await import('../lib/atlas/transits.mjs');
    const { varshaphal } = await import('../lib/atlas/varshaphal.mjs');
    const { tropicalReturn, synastry } = await import('../lib/atlas/tropical.mjs');
    const TM = await import('../lib/md/timing.mjs');
    const TR = await import('../lib/md/tropical.mjs');
    const other = castAll({ date: '1975-11-02', time: '06:15', lat: 51.5074, lon: -0.1278, tz: 'Europe/London' });
    lines.push(...[
      TM.transitsMd(transitsFor(cast, new Date('2026-11-28T12:00:00Z')), { name: 'QA Șțăîâ Name' }),
      TM.yearMd(varshaphal(cast, 2026), { name: 'QA Șțăîâ Name' }, 'America/New_York'),
      TR.solarReturnMd(tropicalReturn(cast, 2026), { name: 'QA Șțăîâ Name' }, 'America/New_York'),
      TR.synastryMd(synastry(cast, other), 'QA Șțăîâ Name', 'Other'),
      (await import('../lib/md/compat.mjs')).compatMd((await import('../lib/atlas/compat.mjs')).compatibility(cast, other, 'QA Șțăîâ Name', 'Other'), 'QA Șțăîâ Name', 'Other'),
      (await import('../lib/md/pairdate.mjs')).pairOnMd((await import('../lib/atlas/pairdate.mjs')).pairOn(cast, other, 'QA Șțăîâ', 'Other', new Date('2023-04-25T12:00:00Z'))),
      (await import('../lib/md/journal.mjs')).journalMd((await import('../lib/atlas/journal.mjs')).journalOf(cast, { Jupiter: { text: 'notă Șțăîâ — “quoted” ’' } }), { name: 'QA Șțăîâ Name' }),
    ].join('\n').split('\n'));
  }
  ok(lines.length > 300 && !garbled(lines.map((l) => pdfText(l.replace(/\*\*/g, '')))), `pdf: all ${lines.length} lines of every export print cleanly`);
  ok((src.match(/splitTextToSize\(pdfText\(/g) ?? []).length === 2 && (src.match(/doc\.text\(pdfText\(/g) ?? []).length === 1 && (src.match(/doc\.text\(l, /g) ?? []).length === 2, 'pdf: the title, the header lines and the body go through pdfText');
}

// ————— 6h · timing: transits, Sade Sati, the annual chart (2026-11-28) —————
{
  const { ingresses } = await import('../lib/atlas/sky.mjs');
  const { transitsFor, sadeSati } = await import('../lib/atlas/transits.mjs');
  const { varshaphal, runningYear, solarReturn, sunSidereal, sunTropical, TROPICAL_YEAR } = await import('../lib/atlas/varshaphal.mjs');
  const { transitsMd, yearMd } = await import('../lib/md/timing.mjs');
  const day = (iso) => iso.slice(0, 10);

  // Saturn's sidereal (Lahiri) sign changes 2020–2027: the most widely published
  // transit dates in Jyotish, retrograde re-entries included
  const sat = ingresses('saturn', Date.UTC(2020, 0, 1), Date.UTC(2027, 11, 31)).map((x) => `${day(x.at)} ${x.to}`);
  const want = ['2020-01-24 Capricorn', '2022-04-29 Aquarius', '2022-07-12 Capricorn', '2023-01-17 Aquarius', '2025-03-29 Pisces', '2027-06-03 Aries', '2027-10-19 Pisces'];
  ok(want.every((w, i) => sat[i] === w), `transits: Saturn's sidereal ingresses land on the published days (${sat.slice(0, 7).join(', ')})`);

  // Sade Sati: first entry into the 12th from the Moon → last exit from the 2nd,
  // a retrograde step back out counted inside it
  const aq = sadeSati(10, Date.parse('2026-11-28'));
  ok(aq.active && aq.phase === 'setting' && day(aq.current.start) === '2020-01-24' && day(aq.current.end) === '2028-02-23',
    `sade sati: Moon in Aquarius runs 2020-01-24 → 2028-02-23, setting now (${aq.phase}: ${day(aq.current.start)} → ${day(aq.current.end)})`);
  ok(day(aq.current.phases[0].to) === '2023-01-17' && day(aq.current.phases[1].from) === '2022-04-29',
    'sade sati: the rising and peak phases overlap through Saturn’s retrograde back into Capricorn');
  ok(sadeSati(10, Date.parse('2027-07-15')).phase === 'pause', 'sade sati: briefly past the 2nd (retrograde to come) reads as a pause, not an end');
  const after = sadeSati(10, Date.parse('2028-03-01'));
  ok(!after.active && after.next && Number(after.next.start.slice(0, 4)) >= 2048, `sade sati: after it ends, the next one is a Saturn cycle away (${after.next && day(after.next.start)})`);
  const pi = sadeSati(11, Date.parse('2026-11-28'));
  ok(pi.active && pi.phase === 'peak' && day(pi.current.start) === '2022-04-29' && day(pi.current.end) === '2030-04-17',
    `sade sati: Moon in Pisces runs 2022-04-29 → 2030-04-17, at its peak now (${day(pi.current.start)} → ${day(pi.current.end)})`);

  // transits: houses counted whole-sign from the natal Moon and lagna
  const ref = castAll({ date: '1990-06-15', time: '14:30', lat: 40.7128, lon: -74.006, tz: 'America/New_York' });
  const tr = transitsFor(ref, new Date('2026-11-28T12:00:00Z'));
  const satRow = tr.rows.find((r) => r.key === 'saturn');
  ok(tr.natal.moonSign === 'Aquarius' && satRow.sign === 'Pisces' && satRow.fromMoon === 2 && satRow.fromLagna === 7,
    `transits: Saturn in Pisces is 2nd from an Aquarius Moon and 7th from a Virgo lagna (${satRow.fromMoon}, ${satRow.fromLagna})`);
  ok(tr.rows.length === 9 && tr.rows.every((r) => r.stay.until && r.nakshatra?.name), 'transits: nine grahas, each with its nakshatra and when it leaves its sign');
  const noonTr = transitsFor(castAll({ date: '1990-06-15', time: null, timeUnknown: true, lat: 40.7128, lon: -74.006, tz: 'America/New_York' }), new Date('2026-11-28T12:00:00Z'));
  ok(noonTr.natal.lagnaSign === null && noonTr.rows.every((r) => r.fromLagna === null), 'transits: no birth time, no lagna column');

  // the annual chart: the sidereal Sun back at its exact natal degree
  const y = varshaphal(ref, 2026);
  const natalSid = ref.vedic.planets.find((p) => p.body === 'sun').siderealLon;
  ok(Math.abs(sunSidereal(Date.parse(y.start)) - natalSid) * 3600 < 1 && Math.abs(sunSidereal(Date.parse(y.end)) - natalSid) * 3600 < 1,
    'year: the sidereal Sun at both returns is within 1″ of its natal degree');
  // later than the tropical return by the ayanamsa's growth (~50.3″ a year) at the Sun's speed that day
  const trop = solarReturn(ref.tropical.bodies.find((b) => b.key === 'sun').lon, Date.parse(ref.meta.utc) + 36 * TROPICAL_YEAR, sunTropical);
  const speed = ref.vedic.planets.find((p) => p.body === 'sun').speed;
  const expectMin = (36 * 50.29 / 3600 / speed) * 1440;
  const gotMin = (Date.parse(y.start) - trop) / 60e3;
  ok(Math.abs(gotMin - expectMin) / expectMin < 0.03, `year: the sidereal return lands ~${Math.round(expectMin)} min after the tropical one at 36 (got ${gotMin.toFixed(0)})`);
  ok(y.completedYears === 36 && y.muntha.sign === 'Virgo' && y.muntha.house === 11 && y.lagna.sign === 'Scorpio',
    `year: Muntha = natal lagna + 36 signs = Virgo, 11th from a Scorpio year lagna (${y.muntha.sign}, ${y.muntha.house}, ${y.lagna.sign})`);
  // the return falls either side of the mean-year estimate, so check several years
  const turns = [1991, 2000, 2013, 2026, 2040].every((yr) => {
    const st = Date.parse(varshaphal(ref, yr).start);
    return runningYear(ref, st - 60e3) === yr - 1 + (yr === 1991 ? 1 : 0) && runningYear(ref, st + 60e3) === yr;
  });
  ok(turns, 'year: the running year turns over at the return itself (1991, 2000, 2013, 2026, 2040)');
  const noonY = varshaphal(castAll({ date: '1990-06-15', time: null, timeUnknown: true, lat: 40.7128, lon: -74.006, tz: 'America/New_York' }), 2026);
  ok(noonY.lagna === null && noonY.muntha === null && noonY.caveats.length === 1, 'year: no birth time withholds the year lagna and Muntha, and says why');
  let threw = false; try { varshaphal(ref, 1990); } catch (e) { threw = /bad year/.test(e.message); }
  ok(threw, 'year: the birth year itself has no annual chart (a bad request, not a crash)');

  // published annual charts: P.V.R. Narasimha Rao, Vedic Astrology: An Integrated Approach (2000),
  // ch. 27–30, cast in JHora. Return moments within 45 s; lagna, Muntha and the five year-lord
  // candidates exactly as printed.
  const { muddaParts, TRI_RASI } = await import('../lib/atlas/varshaphal.mjs');
  // the tri-rasi lords, sign by sign, day / night, as Rao prints them (Table 73 = Nilakanthi 1.60)
  const triRasi = 'Sun Jupiter|Venus Moon|Saturn Mercury|Venus Mars|Jupiter Sun|Moon Venus|Mercury Saturn|Mars Venus|Saturn Saturn|Mars Mars|Jupiter Jupiter|Moon Moon';
  const up = (w) => w[0].toUpperCase() + w.slice(1);
  ok(TRI_RASI.day.map((d, i) => `${up(d)} ${up(TRI_RASI.night[i])}`).join('|') === triRasi, 'year: the tri-rasi table matches the published one, all twelve signs by day and night');
  const IST = 'Asia/Kolkata';
  const istOf = (iso) => new Date(Date.parse(iso) + 5.5 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');
  const near = (iso, want) => Math.abs(Date.parse(iso) - Date.parse(`${want.replace(' ', 'T')}+05:30`)) <= 45e3;
  const e118 = castAll({ date: '1967-03-08', time: '17:40', lat: 26.3, lon: 73.0667, tz: IST });
  const y93 = varshaphal(e118, 1993), y00 = varshaphal(e118, 2000);
  ok(near(y93.start, '1993-03-08 09:36:18') && near(y00.start, '2000-03-08 04:41:21'),
    `year: Rao's example 118 returns at 09:36:18 (1993) and 04:41:21 (2000) IST (${istOf(y93.start)}, ${istOf(y00.start)})`);
  const lords = (y) => y.yearLords.candidates.map((c) => c.lord).join(' ');
  ok(y00.lagna.sign === 'Capricorn' && y00.muntha.sign === 'Taurus' && !y00.yearLords.day && lords(y00) === 'venus sun saturn mars jupiter',
    `year: example 120 (2000) is a night return, Capricorn rising, Muntha Taurus, candidates Venus, Sun, Saturn, Mars, Jupiter (${lords(y00)})`);
  const e122 = castAll({ date: '1972-06-01', time: '04:16', lat: 16.25, lon: 81.2, tz: IST });
  const y122 = varshaphal(e122, 1993);
  ok(near(y122.start, '1993-06-01 13:30:04') && y122.lagna.sign === 'Virgo' && y122.muntha.sign === 'Capricorn' && y122.yearLords.candidates.some((c) => c.lord === 'mercury'),
    `year: example 122 (1993) returns at 13:30:04 IST, Virgo rising, Muntha Capricorn, Mercury among the candidates (${istOf(y122.start)})`);
  // the Mudda dasha: Hayanaratna 7.9's own example (Rohini with a third left, the 8th year) in 360 parts
  const parts = muddaParts(3, 7, 1 / 3).map((x) => `${x.lord.slice(0, 2)} ${+x.parts.toFixed(6)}`).join(' ');
  ok(parts === 've 20 su 18 mo 30 ma 21 ra 54 ju 48 sa 57 me 51 ke 21 ve 40', `mudda: the Hayanaratna example's 360 parts (${parts})`);
  // Rao's example 122: Rahu's balance (0.79 × 54 parts) runs 1 Jun to 14 Jul 1993, then Jupiter
  const md = y122.mudda.periods;
  ok(md[0].lord === 'rahu' && md[0].part === 'balance' && istOf(md[0].end).startsWith('1993-07-14') && md[1].lord === 'jupiter',
    `mudda: example 122's Rahu balance ends on 14 Jul 1993, then Jupiter (${istOf(md[0].end)})`);
  ok(md.length === 10 && md[0].start === y122.start && md[9].end === y122.end && md[9].lord === 'rahu' && md[9].part === 'rest'
    && md.every((m, i) => i === 0 || m.start === md[i - 1].end), 'mudda: ten periods fill the year edge to edge, the first lord’s rest closing it');
  // the five candidates against Prokerala's published report (17 Feb 1990, 10:00, Kottayam; 2024)
  const pk = varshaphal(castAll({ date: '1990-02-17', time: '10:00', lat: 9.5916, lon: 76.5222, tz: IST }), 2024);
  ok(!pk.yearLords.day && pk.muntha.sign === 'Aquarius' && pk.lagna.sign === 'Sagittarius' && lords(pk) === 'saturn mars jupiter saturn venus',
    `year: Prokerala's 2024 sample: night, Sagittarius rising, Muntha Aquarius, candidates Saturn, Mars, Jupiter, Saturn, Venus (${lords(pk)})`);
  ok(noonY.mudda === null && noonY.yearLords === null, 'year: no birth time withholds the Mudda dasha and the candidates too');

  // the exports read cleanly
  ok(/\| Saturn ℞ \| Pisces \|/.test(transitsMd(tr, { name: 'QA' })) || /\| Saturn \| Pisces \|/.test(transitsMd(tr, { name: 'QA' })), 'transits.md: the table carries each graha');
  const ymd = yearMd(y, { name: 'QA' }, 'America/New_York');
  ok(ymd.includes('**Muntha:** Virgo, in the 11th') && ymd.includes('## Mudda dasha') && ymd.includes('## Year-lord candidates'), 'year.md: states the Muntha, the Mudda dasha and the candidates');
}

// ————— 6i · the Tropical tab: solar return, profections, synastry (2026-11-28) —————
{
  const { tropicalAt, tropicalReturn, runningReturnYear, crossAspects, synastry } = await import('../lib/atlas/tropical.mjs');
  const { sunTropical } = await import('../lib/atlas/varshaphal.mjs');
  const { solarReturnMd, synastryMd } = await import('../lib/md/tropical.mjs');
  const NY = { lat: 40.7128, lon: -74.006, tz: 'America/New_York' };
  const a = castAll({ date: '1990-06-15', time: '14:30', ...NY });
  const b = castAll({ date: '1975-11-02', time: '06:15', lat: 51.5074, lon: -0.1278, tz: 'Europe/London' });
  const noon = castAll({ date: '1990-06-15', time: null, timeUnknown: true, ...NY });

  // the chart-at-any-moment helper agrees with the natal tropical view exactly
  const at = tropicalAt(new Date(a.meta.utc), NY.lat, NY.lon);
  const same = at.bodies.every((x) => {
    const n = a.tropical.bodies.find((y) => y.key === x.key);
    return n && Math.abs(n.lon - x.lon) < 1e-9 && n.house === x.house && n.sign === x.sign;
  });
  ok(same && Math.abs(at.ascendant.lon - a.tropical.ascendant.lon) < 1e-9 && Math.abs(at.mc.lon - a.tropical.mc.lon) < 1e-9,
    'tropical: a chart cast for the birth moment matches the natal tropical positions, angles and houses');

  // the solar return: the tropical Sun back on its natal degree, at both ends of the year
  const natalSun = a.tropical.bodies.find((x) => x.key === 'sun').lon;
  const r = tropicalReturn(a, 2026);
  const arc = (ms) => Math.abs(((sunTropical(ms) - natalSun + 540) % 360) - 180) * 3600;
  ok(arc(Date.parse(r.start)) < 1 && arc(Date.parse(r.end)) < 1, `solar return: the Sun is within 1″ of its natal degree at both returns (${arc(Date.parse(r.start)).toFixed(3)}″)`);
  ok(r.start.slice(0, 10) === '2026-06-15' && r.completedYears === 36, `solar return: 2026's return falls on the birthday (${r.start})`);
  // profections: the rising sign moved one sign per completed year, traditional rulers
  ok(r.profection.house === 1 && r.profection.sign === 'Libra' && r.profection.lordOfYear === 'venus',
    `profection: at 36 the year returns to the rising sign, Libra, lord Venus (${r.profection.house}, ${r.profection.sign}, ${r.profection.lordOfYear})`);
  const r27 = tropicalReturn(a, 2027);
  ok(r27.profection.house === 2 && r27.profection.sign === 'Scorpio' && r27.profection.lordOfYear === 'mars',
    'profection: at 37, a 2nd-house Scorpio year ruled by Mars (traditional, not Pluto)');
  const turns = [1991, 2000, 2013, 2026, 2040].every((yr) => {
    const st = Date.parse(tropicalReturn(a, yr).start);
    return runningReturnYear(a, st - 60e3) === yr - 1 + (yr === 1991 ? 1 : 0) && runningReturnYear(a, st + 60e3) === yr;
  });
  ok(turns, 'solar return: the running year turns over at the return itself (1991, 2000, 2013, 2026, 2040)');
  const rn = tropicalReturn(noon, 2026);
  ok(rn.chart.ascendant === null && rn.profection === null && rn.caveats.length === 1, 'solar return: no birth time withholds the angles and the profection, and says why');
  let threw = false; try { tropicalReturn(a, 1990); } catch (e) { threw = /bad year/.test(e.message); }
  ok(threw, 'solar return: the birth year itself has none (a bad request, not a crash)');

  // synastry: each pair once, North Node only, within the natal grid's orbs
  const s = synastry(a, b);
  const radius = (k) => (k === 'sun' || k === 'moon' ? 10 : 7);
  const keyOf = (x) => `${x.a}|${x.b}|${x.type}`;
  ok(s.aspects.length > 20 && new Set(s.aspects.map(keyOf)).size === s.aspects.length, `synastry: ${s.aspects.length} aspects, no pair listed twice`);
  ok(s.aspects.every((x) => x.a !== 'ketu' && x.b !== 'ketu'), 'synastry: the South Node is left out (it only mirrors the North)');
  ok(s.aspects.every((x) => x.orb <= Math.max(radius(x.a), radius(x.b)) * (x.type === 'sextile' ? 0.5 : 1) + 1e-9), 'synastry: every aspect is inside its orb');
  ok(s.aspects.every((x, i) => i === 0 || s.aspects[i - 1].orb <= x.orb), 'synastry: tightest first');
  const back = synastry(b, a);
  ok(back.aspects.length === s.aspects.length && back.aspects.every((x) => s.aspects.some((y) => y.a === x.b && y.b === x.a && y.type === x.type)),
    'synastry: the same aspects whichever person comes first');
  ok(!s.aspects.some((x) => ['asc', 'mc'].includes(x.a) && ['asc', 'mc'].includes(x.b)), 'synastry: no angle-to-angle contacts');
  const sunA = a.tropical.bodies.find((x) => x.key === 'sun');
  ok(s.aInB.length === 11 && s.aInB.find((x) => x.key === 'sun').house === ((sunA.sign - b.tropical.ascendant.sign + 12) % 12) + 1,
    'synastry: the house overlay counts whole signs from the other person’s ascendant');
  const sn = synastry(a, noon);
  ok(sn.aInB === null && sn.bInA !== null && sn.caveats.length === 1, 'synastry: no birth time on one side, no overlay into that chart, and it says so');
  ok(crossAspects(a.tropical, a.tropical).some((x) => x.a === 'sun' && x.b === 'sun' && x.orb === 0), 'synastry: a chart against itself puts each body conjunct its own place');

  ok(solarReturnMd(r, { name: 'QA' }, 'America/New_York').includes('**Profection:** a 1st-house year · Libra'), 'solar-return.md: states the profection');
  ok(synastryMd(s, 'River', 'Nadia').includes(`## Aspects (${s.aspects.length}, tightest first)`), 'synastry.md: carries every aspect');
}

// ————— 6j · compatibility: Ashtakoota and Mangal dosha (2026-11-28) —————
{
  const { ashtakoota, compatibility, YONI_POINTS, grahaMaitri } = await import('../lib/atlas/compat.mjs');
  const { compatMd } = await import('../lib/md/compat.mjs');
  const { SIGN_LORDS, SIGNS } = await import('../lib/engine/jyotish.js');
  const NAKS = ['Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu', 'Pushya', 'Ashlesha',
    'Magha', 'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha',
    'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha', 'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'];
  const moon = (nak, sign, deg = 10) => ({ nak: NAKS.indexOf(nak), sign: SIGNS.indexOf(sign), deg, lord: SIGN_LORDS[SIGNS.indexOf(sign)] });

  // published scores, groom first, koota by koota (Varna Vashya Tara Yoni Maitri Gana Bhakoot Nadi)
  const fixtures = [
    ['Prokerala’s sample report', moon('Magha', 'Leo'), moon('Ashwini', 'Aries'), [1, 0, 3, 2, 5, 1, 0, 8], 20],
    ['AstroSage’s published match', moon('Rohini', 'Taurus'), moon('Krittika', 'Aries', 28), [0, 2, 3, 2, 3, 0, 0, 0], 10],
    ['RoxyAPI’s sample', moon('Anuradha', 'Scorpio'), moon('Jyeshtha', 'Scorpio', 20), [1, 2, 3, 4, 5, 0, 7, 8], 30],
    ['Divine API’s docs (one Moon twice)', moon('Bharani', 'Aries', 20), moon('Bharani', 'Aries', 20), [1, 2, 3, 4, 5, 6, 7, 0], 28],
  ];
  for (const [src, g, b, k, total] of fixtures) {
    const r = ashtakoota(g, b);
    ok(r.total === total && r.kootas.every((x, i) => x.points === k[i]), `ashtakoota: ${src} scores ${total}, koota by koota (${r.kootas.map((x) => x.points).join(' ')})`);
  }

  // the tables themselves
  ok(YONI_POINTS.every((row, i) => row.every((v, j) => v === YONI_POINTS[j][i])), 'yoni: the table is symmetric');
  const zeros = [];
  YONI_POINTS.forEach((row, i) => row.forEach((v, j) => { if (v === 0 && i < j) zeros.push(`${i}-${j}`); }));
  ok(zeros.join(' ') === '0-8 1-13 2-11 3-12 4-10 5-6 7-9', `yoni: only the seven classical enemy pairs score 0 (${zeros.join(' ')})`);
  const L = ['sun', 'moon', 'mars', 'mercury', 'jupiter', 'venus', 'saturn'];
  const gm = L.map((a) => L.map((b) => grahaMaitri(a, b).points).join(' ')).join(' | ');
  ok(gm === '5 5 5 4 5 0 0 | 5 5 4 1 4 0.5 0.5 | 5 4 5 0.5 5 3 0.5 | 4 1 0.5 5 0.5 5 4 | 5 4 5 0.5 5 0.5 3 | 0 0.5 3 5 0.5 5 5 | 0 0.5 0.5 4 3 5 5',
    'graha maitri: the seven lords score as the published table, half points included');
  let taraMin = 3;
  for (let i = 0; i < 27; i++) for (let j = 0; j < 27; j++) {
    taraMin = Math.min(taraMin, ashtakoota({ ...moon('Ashwini', 'Aries'), nak: i }, { ...moon('Ashwini', 'Aries'), nak: j }).kootas[2].points);
  }
  ok(taraMin === 1.5, 'tara: across all 729 pairs it scores 1.5 or 3, never 0 (a bad count one way is a good one the other)');
  const swap = [ashtakoota(moon('Magha', 'Leo'), moon('Ashwini', 'Aries')), ashtakoota(moon('Ashwini', 'Aries'), moon('Magha', 'Leo'))];
  ok(swap[0].kootas[5].points === 1 && swap[1].kootas[5].points === 0, 'gana: scored by role, a Rakshasa groom with a Deva bride 1, the other way round 0');
  const vs = (deg) => ashtakoota(moon('Purva Ashadha', 'Sagittarius', deg), moon('Rohini', 'Taurus')).kootas[1].groom;
  ok(vs(14.9) === 'Manava' && vs(15.1) === 'Chatushpada', 'vashya: a Sagittarius Moon is human to 15°, four-legged after');

  // two charts: both readings, Mangal dosha from the lagna, Moon and Venus
  const NY = { lat: 40.7128, lon: -74.006, tz: 'America/New_York' };
  const A = castAll({ date: '1990-06-15', time: '14:30', ...NY });
  const B = castAll({ date: '1975-11-02', time: '06:15', lat: 51.5074, lon: -0.1278, tz: 'Europe/London' });
  const m = compatibility(A, B, 'River', 'Nadia');
  ok(m.readings.map((r) => r.groom).join() === 'a,b' && m.readings.every((r) => r.kootas.length === 8 && r.total === r.kootas.reduce((s, k) => s + k.points, 0)),
    'compatibility: both readings, eight kootas each, totals add up');
  // River: Mars in Pisces, 7th from a Virgo lagna, 2nd from an Aquarius Moon, 12th from Venus in Aries
  const ma = m.mangal.a;
  ok(ma.lagna.house === 7 && ma.moon.house === 2 && ma.venus.house === 12 && ma.present && ma.from.join() === 'lagna,moon,venus',
    `mangal: Mars 7th from the lagna, 2nd from the Moon, 12th from Venus (${ma.lagna.house}, ${ma.moon.house}, ${ma.venus.house})`);
  const noon = castAll({ date: '1990-06-15', time: null, timeUnknown: true, ...NY });
  const mn = compatibility(noon, B, 'River', 'Nadia');
  ok(mn.mangal.a.lagna === null && mn.timing.a.time === null && mn.timing.a.note.startsWith('River has no birth time') && !mn.notes.some((n) => n.includes('no birth time')),
    'compatibility: no birth time, no lagna for Mangal dosha, and the note on where the Moon could be sits with the birth times');
  const md = compatMd(m, 'River', 'Nadia');
  ok(md.startsWith('# Compatibility — River and Nadia') && md.includes('## Mangal dosha') && md.includes('| Nadi |'), 'compatibility.md: both people, the kootas and Mangal dosha');
  // genders fix the roles: a man and a woman read one way, anything else both (2026-11-28)
  const { rolesOf } = await import('../lib/atlas/compat.mjs');
  const roles = [['male', 'female'], ['female', 'male'], ['female', 'female'], [undefined, 'male'], ['nonbinary', 'female']].map(([a, b]) => rolesOf(a, b, 'River', 'Nadia').groom);
  ok(roles.join() === 'a,b,,,', `compatibility: genders pick the groom only for a man and a woman (${roles.map((x) => x ?? '—').join(' ')})`);
  const mg = compatibility(A, B, 'River', 'Nadia', { a: 'female', b: 'male' });
  const mdg = compatMd(mg, 'River', 'Nadia');
  ok(mg.roles.groom === 'b' && (mdg.match(/^## Ashtakoota/gm) || []).length === 1 && mdg.includes('## Ashtakoota · 17.5 / 36 · Nadia in the groom’s place'),
    'compatibility.md: with genders set, the one reading, Nadia in the groom’s place');


  // what the eight parts say (2026-11-28): every koota glossed, sorted into agree / partly / rub
  const { kootaGroups, placements, spouseMarkers } = await import('../lib/atlas/compat.mjs');
  const r0 = m.readings[0], grp = kootaGroups(r0.kootas);
  ok(r0.kootas.every((k) => k.theme) && grp.agree.length + grp.partly.length + grp.rub.length === 8
    && grp.agree.every((k) => k.points === k.max) && grp.rub.every((k) => k.points === 0),
    `compatibility: the eight kootas glossed and split agree ${grp.agree.length} · partly ${grp.partly.length} · rub ${grp.rub.length}`);
  ok(/\*\*Agree:\*\* Vashya, attraction and who leads · Nadi, health and children/.test(md) && /Gana, temperament \(the texts give a cancellation/.test(md),
    'compatibility.md: leads each reading with where the Moons agree and rub, cancellations pointed to');

  // how long each recorded time holds: one minute inside each edge reads the same, one minute outside does not
  const { positions, ayanamsa, ascendant: ascOf } = await import('../lib/engine/ephemeris.js');
  const lonMoon = (ms) => norm360(positions(new Date(ms)).bodies.moon.lon - ayanamsa(new Date(ms)));
  const lonAsc = (c) => (ms) => norm360(ascOf(new Date(ms), c.meta.input.lat, c.meta.input.lon).asc.lon - ayanamsa(new Date(ms)));
  const scoreKey = (l) => { const s = Math.floor(l / 30); return `${Math.floor(l / (360 / 27))}/${s}/${s === 8 || s === 9 ? l - s * 30 < 15 : ''}`; };
  const signKey = (l) => Math.floor(l / 30), navKey = (l) => Math.floor(l / (10 / 3));
  const edgesOk = [];
  for (const [c, t] of [[A, m.timing.a], [B, m.timing.b]]) {
    const t0 = Date.parse(c.meta.utc);
    for (const [k, f, key] of [['score', lonMoon, scoreKey], ['lagna', lonAsc(c), signKey], ['navLagna', lonAsc(c), navKey], ['navMoon', lonMoon, navKey]]) {
      const w = t[k], at = (iso, d) => key(f(Date.parse(iso) + d * 60e3)), here = key(f(t0));
      edgesOk.push(at(w.from, 0) === here && at(w.to, 0) === here && at(w.from, -1) !== here && at(w.to, 1) !== here
        && Date.parse(w.from) <= t0 && t0 <= Date.parse(w.to) + 60e3);
    }
  }
  ok(edgesOk.length === 8 && edgesOk.every(Boolean), `birth-time windows: all eight edges sit where the sign or nakshatra really changes (${edgesOk.map((x) => (x ? '✓' : '✗')).join('')})`);
  ok(m.timing.a.score.fromClock.time === '05:05' && m.timing.a.score.toClock.time === '22:54' && m.timing.a.score.while === 'Purva Bhadrapada, Aquarius'
    && m.timing.b.score.fromClock.day === -1 && m.timing.b.score.fromClock.time === '23:01' && m.timing.b.navLagna.fromClock.time === '06:09',
    `birth-time windows: on each person's own clock, the day before marked (River ${m.timing.a.score.fromClock.time}–${m.timing.a.score.toClock.time}, Nadia from ${m.timing.b.score.fromClock.time})`);

  // in each other's charts: worked by hand from the two sample charts
  const row = (r) => `${r.d1.signName} ${r.d1.fromLagna}/${r.d1.fromMoon} ${r.d9.signName} ${r.d9.fromLagna}/${r.d9.fromMoon}`;
  ok(m.cross.aInB.map(row).join(' | ') === 'Virgo 12/1 Gemini 7/10 | Aquarius 5/6 Taurus 6/9 | Aries 7/8 Scorpio 12/3'
    && m.cross.bInA.map(row).join(' | ') === 'Libra 2/9 Sagittarius 7/8 | Virgo 1/8 Virgo 4/5 | Leo 12/7 Sagittarius 7/8',
    'cross-chart: lagna, Moon and Venus each way, D1 and D9, from the lagna and the Moon');
  ok(mn.cross.aInB[0].d1.sign === null && mn.cross.aInB[1].d9.sign === null && mn.cross.aInB[1].d1.sign !== null && mn.cross.bInA.every((r) => r.d1.fromLagna === null && r.d9.fromMoon === null),
    'cross-chart: no birth time leaves out the lagna and the navamsa Moon, both as a point and as a place to count from');

  // Upapada and Darakaraka: Nadia's Libra lagna is the 7th from River's Upapada (Aries)
  const sp = m.spouse;
  ok(sp.bOnA.refs.ul.signName === A.vedic.upapada.ul.signName && sp.bOnA.refs.ul.signName === 'Aries' && sp.bOnA.refs.dk.body === 'saturn'
    && sp.bOnA.hits.length === 1 && sp.bOnA.hits[0].ref === 'ul7' && sp.bOnA.hits[0].point === 'lagna' && sp.aOnB.hits.length === 0,
    `upapada: Nadia's lagna on the 7th from River's Upapada, nothing the other way (${sp.bOnA.hits.map((x) => x.text).join('; ')})`);
  ok(mn.spouse.bOnA.withheld && mn.spouse.aOnB.timeUnknown && !mn.spouse.aOnB.hits.some((x) => x.point === 'lagna'),
    'upapada: no birth time, no Upapada for that person and no lagna checked');
  // a Rahu Darakaraka reads its sign from the nodes; a lagna and a Moon can both land
  const fake = (ascSign, moonSign, { ul = 0, dk = 'venus', rahuSign = 0 } = {}) => ({
    meta: { timeUnknown: false },
    vedic: {
      ascendant: { sign: ascSign }, upapada: { ul: { sign: ul } },
      planets: [{ body: 'moon', sign: moonSign }, { body: 'venus', sign: 3 }],
      nodes: { rahu: { sign: rahuSign }, ketu: { sign: (rahuSign + 6) % 12 } },
      karakas: { ranked: [{ karaka: 'DK', body: dk }] },
      vargas: { D9: { asc: { sign: 0 }, moon: { sign: 0 }, venus: { sign: 0 } } },
    },
  });
  const sx = spouseMarkers(fake(4, 10), fake(0, 0, { ul: 4, dk: 'rahu', rahuSign: 10 }), 'X', 'Y');
  ok(sx.refs.dk.signName === 'Aquarius' && sx.hits.map((x) => `${x.point}:${x.ref}`).join() === 'lagna:ul,moon:ul7,moon:dk',
    `upapada: a Rahu Darakaraka counts from its own sign, and every landing is listed (${sx.hits.map((x) => `${x.point}:${x.ref}`).join()})`);
  ok(placements(fake(0, 6), fake(6, 0)).map((r) => r.d1.fromLagna).join() === '7,1,10', 'cross-chart: houses run from the other chart (Aries lagna 7th from Libra, a Libra Moon on it, Cancer Venus 10th)');
  ok(['## How long the birth times hold', '## In each other’s charts', '### River in Nadia’s chart', '## Upapada and Darakaraka', 'Nadia’s lagna is in Libra, the 7th from River’s Upapada'].every((x) => md.includes(x)),
    'compatibility.md: the birth times, the cross-chart tables and the Upapada lines');
}

// ————— 6k · the Sky page: the planetarium's math, its catalog, its home —————
// The page draws on astronomy-engine in the browser; ui/sky-math.js is pure
// and runs here on the npm package, so these are the page's own numbers.
{
  const A = await import('astronomy-engine');
  const { skyMath, unit, rotate, altAz, sphere, camera, project, unproject, aimAt, separation, AYANAMSA_RATE, NODE_RATE, SIDEREAL_DAY } = await import('../ui/sky-math.js');
  const { NAKSHATRAS: SKY_NAKS, SIGN_TINTS, STEPS: SKY_STEPS, SPEEDS: SKY_SPEEDS, paceWords, playFps, loopStart, labelGrid, chooseSpot, HOLD_MS, PLEIADES, M31, drifts, driftTurn, homeFrom, stepFrom } = await import('../ui/sky.js');
  // the signs' tints on the band: twelve colors, each still the color its name here says
  {
    const hsl = (c) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      const hue = d === 0 ? 0 : mx === r ? 60 * (((g - b) / d + 6) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
      return { h: hue, l: (mx + mn) / 2 };
    };
    ok(SIGN_TINTS.length === 12 && SIGN_TINTS.every(([c, w]) => /^#[0-9a-f]{6}$/i.test(c) && w > 0 && w <= 3),
      'sky: twelve sign tints, each a color and a strength');
    const T = SIGN_TINTS.map(([c]) => hsl(c));
    const named = [
      ['Aries red', (t) => (t.h >= 345 || t.h <= 15) && t.l > 0.4], ['Taurus green', (t) => t.h >= 90 && t.h <= 160],
      ['Gemini bright yellow', (t) => t.h >= 40 && t.h <= 65 && t.l >= 0.5], ['Cancer light blue', (t) => t.h >= 195 && t.h <= 235 && t.l >= 0.7],
      ['Leo orange', (t) => t.h >= 20 && t.h <= 40 && t.l >= 0.5], ['Virgo brown', (t) => t.h >= 15 && t.h <= 40 && t.l <= 0.5],
      ['Libra white', (t) => t.l >= 0.9], ['Scorpio reddish brown', (t) => t.h >= 5 && t.h <= 25 && t.l <= 0.55],
      ['Sagittarius orange-red', (t) => t.h >= 5 && t.h <= 20 && t.l >= 0.5], ['Capricorn dark brown', (t) => t.h >= 10 && t.h <= 40 && t.l <= 0.2],
      ['Aquarius icy blue', (t) => t.h >= 180 && t.h <= 205 && t.l >= 0.75], ['Pisces deep purple', (t) => t.h >= 255 && t.h <= 290 && t.l <= 0.55],
    ];
    const off = named.filter(([, test], k) => !test(T[k])).map(([n]) => n);
    ok(!off.length && Math.abs(T[3].h - T[10].h) >= 20, `sky: each sign's tint is the color it is named for, Aquarius well apart from Cancer${off.length ? ` (off: ${off.join(', ')})` : ''}`);
  }
  const { NAKSHATRAS } = await import('../lib/engine/ephemeris.js');
  const M = skyMath(A);
  const OVER = [23.18, 75.78];                   // seen from Ujjain, where the page opens
  const moments = [new Date('2026-06-21T04:00:00Z'), new Date('1990-03-21T18:30:00Z'), new Date('2210-08-01T00:00:00Z')];
  let worstHor = 0, worstLon = 0;
  for (const at of moments) {
    const fr = M.frame(at, ...OVER);
    const pos = positions(at).bodies;
    for (const name of M.BODIES) {
      // where the page puts it vs the library's own horizon coordinates
      const p = altAz(M.bodyVec(fr, name));
      const eq = A.Equator(A.Body[name], fr.time, fr.obs, true, true);
      const hor = A.Horizon(fr.time, fr.obs, eq.ra, eq.dec, null);
      const v1 = unit(-p.az, p.alt), v2 = unit(-hor.azimuth, hor.altitude);
      worstHor = Math.max(worstHor, separation(v1, v2));
      // the panel's longitude vs the engine's tropical longitude
      const key = name.toLowerCase();
      if (pos[key]) worstLon = Math.max(worstLon, Math.abs(norm360(M.geoLon(fr, name) - pos[key].lon + 180) - 180) * 60);
    }
  }
  ok(worstHor < 0.01, `sky page: every body sits where the library's Horizon() puts it (worst ${worstHor.toFixed(4)}°)`);
  ok(worstLon < 0.05, `sky page: the panel's tropical longitudes are the engine's (worst ${worstLon.toFixed(3)}′)`);

  // the ecliptic frame: a point at a tropical longitude comes back as that longitude
  {
    const fr = M.frame(moments[0], ...OVER);
    const back = [0, 93.5, 181, 275.25, 359.9].map((L) => Math.abs(norm360(M.eclOf(fr, M.eclVec(fr, L, 0)).lon - L + 180) - 180));
    ok(Math.max(...back) < 1e-9, 'sky page: ecliptic longitudes round-trip through the horizon frame');
  }

  // the camera: what is projected unprojects to itself; the view is not mirrored
  {
    const cam = camera(180, 30, 100, 1200, 800);
    let worst = 0;
    for (const [az, alt] of [[180, 30], [140, 10], [230, 70], [100, -10], [200, 85]]) {
      const v = unit(-az, alt);
      const s = project(cam, v);
      if (s) worst = Math.max(worst, separation(v, unproject(cam, s[0], s[1])));
    }
    const se = project(cam, unit(-135, 20)), sw = project(cam, unit(-225, 20)), hi = project(cam, unit(-180, 60));
    ok(worst < 1e-5 && se[0] < 600 && sw[0] > 600 && hi[1] < 400,   // 1e-5°: the acos in separation() rounds at ~1e-6
      'sky page: projection round-trips, and facing south the southeast is on the left, the southwest right, higher is up');
  }

  // Find lays what it found clear of the detail panel: on a phone above the sheet, 0.27 of the way down; in a narrow
  // window left of the card. aimAt() works that view out. A search for it lost its way high in the sky (up to
  // 184 px off at 390 × 844, so a tap in the middle picked a neighbor).
  {
    const miss = (az, alt, fx, fy, fov, w, h) => {
      const v = unit(-az, alt), look = aimAt(v, fx, fy, fov, w, h), at = project(camera(look.az, look.alt, fov, w, h), v);
      return at && look.alt >= -20 && look.alt <= 90 ? Math.hypot(at[0] - fx * w, at[1] - fy * h) : Infinity;
    };
    const PHONES = [[320, 474], [375, 573], [390, 570], [390, 750], [430, 838], [580, 305]];   // the sky's own size, upright and on its side
    let high = 0, rest = 0;
    for (const az of [0, 77, 180, 291.5, 359.9]) {
      for (const [w, h] of PHONES) for (const fov of [20, 70, 80, 100]) for (let alt = 45; alt <= 90; alt++) high = Math.max(high, miss(az, alt, 0.5, 0.27, fov, w, h));
      for (const alt of [15, 33, 60]) rest = Math.max(rest, miss(az, alt, 0.5, 0.27, 70, 390, 750), miss(az, alt, (800 - 312) / 2 / 800, 0.5, 70, 800, 700), miss(az, alt, 0.5, 0.5, 70, 1176, 849));
    }
    ok(high < 1 && rest < 1, `sky page: Find lands on its spot within a pixel, from 45° up to the zenith at ${PHONES.length} phone sizes (worst ${high.toFixed(2)} px), and lower down on a phone, in a narrow and a wide window (${rest.toFixed(2)} px)`);
  }

  // the rates that carry the ayanamsa and the node between readings
  {
    const t1 = new Date('2026-01-01T00:00:00Z'), t2 = new Date('2027-01-01T00:00:00Z');
    const days = (t2 - t1) / 86400e3;
    const dAy = (ayanamsa(t2) - ayanamsa(t1)) * 3600, dAyRate = AYANAMSA_RATE * days * 3600;
    const n1 = positions(t1).bodies.meanNode.lon, n2 = positions(t2).bodies.meanNode.lon;
    const dNode = norm360(n2 - n1 + 180) - 180, dNodeRate = NODE_RATE * days;
    ok(Math.abs(dAy - dAyRate) < 20 && Math.abs(dNode - dNodeRate) < 0.05,
      `sky page: the carried rates match the engine over a year (ayanamsa ${dAy.toFixed(1)}″ vs ${dAyRate.toFixed(1)}″, node ${dNode.toFixed(3)}° vs ${dNodeRate.toFixed(3)}°)`);
  }

  // Play: from a day up the sky is shown at one time of day while the planets move on. A held frame
  // a whole number of sidereal days on stands as the first; with its turn at its own moment it is
  // the plain frame; and every step plays at 1× at a pace one can follow, with speeds either side.
  {
    const t0 = new Date('2026-10-12T20:00:00Z'), fr0 = M.frame(t0, ...OVER);
    const stars = [[279.2347, 38.7837], [152.093, 11.9672], [24.4285, -57.2368], [37.9546, 89.2641]];   // Vega, Regulus, Achernar, Polaris
    let drift = 0;
    for (const n of [1, 30, 365]) {
      const turn = new Date(+t0 + n * SIDEREAL_DAY);
      const fr = M.frame(new Date(+turn + 0.4 * 86400e3), ...OVER, turn);     // the planets ten hours on from the held turn
      for (const [ra, dec] of stars) drift = Math.max(drift, separation(rotate(fr0.eqjHor, unit(ra, dec)), rotate(fr.eqjHor, unit(ra, dec))));
    }
    let same = 0;
    for (const at of moments) {
      const plain = M.frame(at, ...OVER), heldAt = M.frame(at, ...OVER, at);
      for (const name of M.BODIES) same = Math.max(same, separation(M.bodyVec(plain, name), M.bodyVec(heldAt, name)));
    }
    ok(drift < 0.02 && same < 1e-5,
      `sky page: Play's held sky keeps every star where it stood, a day, a month and a year on (worst ${(drift * 3600).toFixed(1)}″), and is the plain sky when nothing is held`);
    const DAY = 86400e3;
    const paces = SKY_STEPS.map(([k, , len, pace]) => {
      const heldSky = typeof len !== 'number' || len >= DAY;
      return { k, heldSky, deg: (pace / DAY) * (heldSky ? 0.9856 : 360.9856) };   // the Sun across held stars, or the turning sky
    });
    const words = [['1d', 1], ['10m', 2], ['1y', 1], ['1mo', 0.25], ['1h', 8]].map(([k, x]) => paceWords(k, x)).join(' | ');
    ok(paces.every((p) => p.deg <= (p.heldSky ? 100 : 15.1)) && SKY_SPEEDS.includes(1) && Math.min(...SKY_SPEEDS) < 1 && Math.max(...SKY_SPEEDS) > 1
      && words === '1 day a second | 20 minutes a second | 1 year every 4 seconds | 1 month every 8 seconds | 8 hours a second',
      `sky page: every step plays at 1× at a pace one can follow (${paces.map((p) => `${p.k} ${p.deg.toFixed(1)}°/s`).join(', ')}), slower and faster speeds either side`);
    // on days, weeks and months, up to the speeds where it would blur, Play shows the same clock time each day, so
    // the stars turn with the seasons: about a degree a day, and smoothly where one day's moment hands on to the next
    {
      const t1 = Date.UTC(2026, 9, 12, 19, 0), eq = unit(90, 0);
      const at = (ms) => rotate(M.frame(new Date(ms), ...OVER, new Date(driftTurn(ms, t1))).eqjHor, eq);
      const which = [['1d', 8], ['1w', 4], ['1w', 8], ['1mo', 2], ['1mo', 4], ['1y', 0.25], ['1h', 1]].map(([k, x]) => (drifts(k, x) ? 'y' : 'n')).join('');
      const whole = [1, 30, 365].every((n) => driftTurn(t1 + n * DAY, t1) === t1 + n * DAY);
      const month = separation(at(t1), at(t1 + 30 * DAY));
      const seam = separation(at(t1 + 10.5 * DAY - 60e3), at(t1 + 10.5 * DAY + 60e3)), mid = separation(at(t1 + 10.2 * DAY - 60e3), at(t1 + 10.2 * DAY + 60e3));
      ok(which === 'yynynnn' && whole && Math.abs(month - 30 * 0.98565) < 0.05 && seam < 0.01 && Math.abs(seam - mid) < 0.5 / 3600,
        `sky page: Play turns the stars with the seasons on days, weeks to 4× and months to 2× (years and faster still), the same clock time each day, ${month.toFixed(2)}° a month, no jump between days (${(seam * 3600).toFixed(1)}″ a minute either side, ${(mid * 3600).toFixed(1)}″ mid-day)`);
    }
    // Play draws as often as its motion shows (a desktop view at the default zoom), and runs on
    // past the last year by going round from where it began
    const px = 1.5 * 425 / (2 * Math.tan(100 * Math.PI / 720)), turn = 2 * Math.PI / SIDEREAL_DAY, moon = 13.18 * Math.PI / 180 / DAY;
    const fps = [playFps(turn, 60e3, px), playFps(turn, 150e3, px), playFps(turn, 3600e3, px), playFps(moon, DAY / 4, px)].map((x) => Math.round(x));
    const YEAR = 365.2425 * DAY, LAST = Date.UTC(2400, 0, 1) - 60e3, from = Date.UTC(2026, 9, 12);
    const rounds = [loopStart(from, YEAR / 4), loopStart(Date.UTC(2399, 11, 20), DAY), loopStart(Date.UTC(2399, 6, 1), 2 * YEAR)];
    ok(fps.join() === '8,15,30,30' && rounds[0] === from && rounds[1] === LAST - 30 * DAY && rounds[2] === LAST - 60 * YEAR,
      `sky page: Play draws 8 to 30 frames a second as its motion needs (1 min, 10 min at ¼×, 1 hour, 1 day at ¼×: ${fps.join(', ')}), and goes round from where it began, at least half a minute back`);
    // a step keeps the clock time, and a month too short for the day ends on its last
    const step = (from, key, dir) => { const d = new Date(stepFrom(+new Date(from), key, dir)); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
    const steps = [step('2026-01-31T12:00', '1mo', 1), step('2026-03-31T12:00', '1mo', -1), step('2024-02-29T09:05', '1y', 1), step('2026-12-15T12:00', '1mo', 1), step('2026-03-28T12:00', '1d', 1), step('2026-10-24T12:00', '1w', 1), step('2026-12-31T23:30', '1h', 1)];
    ok(steps.join() === '2026-2-28 12:00,2026-2-28 12:00,2025-2-28 9:05,2027-1-15 12:00,2026-3-29 12:00,2026-10-31 12:00,2027-1-1 0:30', `sky page: steps stay on the calendar (${steps.join(', ')})`);
    // a label on a moving sky keeps its spot until another truly covers it (checked a cell inside its
    // edges), and slides off the picture's edge with its point; a new one needs all its room
    const room = labelGrid(100, 50);
    const grid = [room(10, 10, 20, 10), room(28, 10, 20, 10), room(28, 10, 20, 10, 4), room(90, 30, 20, 10), room(90, 30, 20, 10, 4), room(120, 30, 20, 10, 4)];
    ok(grid.join() === 'true,false,true,false,true,true',
      `sky page: a label keeps its place on a moving sky: a pixel or two of overlap, or the picture's edge, turn out only a new one (${grid.join(', ')})`);
    // in Play a name moves only once the reason has lasted a moment: one the Moon races past holds its place, drawn
    // over, one covered longer steps aside (a cover back within the moment counts from when it began), and one aside
    // goes back once its better side has stayed free as long; at rest it moves at once. The grid can look without
    // taking (peek), and a held name takes its room whatever is there.
    const fakeRoom = (...free) => (j, slack) => slack === Infinity || !!free[j];
    const HM = HOLD_MS, T0 = 1e3;
    const moves = [
      chooseSpot(4, fakeRoom(0, 1, 1, 1), { k: 0 }, T0, true),
      chooseSpot(4, fakeRoom(0, 1, 1, 1), { k: 0, cover: T0, seen: T0 + HM - 34 }, T0 + HM - 1, true),
      chooseSpot(4, fakeRoom(0, 1, 1, 1), { k: 0, cover: T0, seen: T0 + HM - 34 }, T0 + HM, true),
      chooseSpot(4, fakeRoom(0, 1, 1, 1), { k: 0 }, T0, false),
      chooseSpot(4, fakeRoom(1, 1, 1, 1), { k: 1 }, T0, true),
      chooseSpot(4, fakeRoom(1, 1, 1, 1), { k: 1, free: T0 }, T0 + HM, true),
      chooseSpot(4, fakeRoom(0, 0, 0, 0), { k: 2, cover: T0, seen: T0 + HM - 34 }, T0 + HM, true),
      chooseSpot(4, fakeRoom(0, 1, 1, 1), { k: 0, cover: T0, seen: T0 + 100 }, T0 + HM + 50, true),
      chooseSpot(4, fakeRoom(0, 1, 1, 1), { k: 0, cover: T0, seen: T0 + 100 }, T0 + 100 + HM, true),
      chooseSpot(4, fakeRoom(1, 0, 1, 1), { k: 1 }, T0, true),
      chooseSpot(4, fakeRoom(1, 0, 1, 1), { k: 1, cover: T0, seen: T0 + HM - 34, free: T0 }, T0 + HM, true),
      chooseSpot(4, fakeRoom(1, 1, 1, 1), { k: 0 }, 9e3, true),
    ].map((sp) => `${sp.k}${sp.cover !== undefined || sp.free !== undefined ? '*' : ''}`);
    const look = labelGrid(100, 50);
    const peeks = [look(10, 10, 20, 10, 0, true), look(10, 10, 20, 10, 0, true), look(10, 10, 20, 10), look(10, 10, 20, 10, 0, true), look(10, 10, 20, 10, Infinity)];
    ok(moves.join() === '0*,0*,1,1,1*,0,-1,1,0*,1*,0,0' && peeks.join() === 'true,true,true,false,true' && HM >= 200 && HM <= 500,
      `sky page: in Play a name waits ${HM} ms before it moves: holds its place while the Moon races past, steps aside if covered longer, goes back once its side stays free (${moves.join(' ')}; ${peeks.join(', ')})`);
    // the Pleiades sparkle in their blue haze, every member whatever the star setting, so all nine must be in the
    // catalog, by name, where the cluster is; the Andromeda Galaxy glows in Andromeda, about 3° long
    const skyDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'ui', 'sky');
    const cat = new Map(JSON.parse(readFileSync(join(skyDir, 'stars.json'), 'utf8')).stars.map((st) => [st[0], st]));
    const starNm = JSON.parse(readFileSync(join(skyDir, 'names.json'), 'utf8')).stars;
    const sisters = PLEIADES.map((id) => starNm[id]?.[0] ?? '?');
    const together = PLEIADES.every((id) => cat.has(id) && Math.abs(cat.get(id)[1] - 56.75) < 0.7 && Math.abs(cat.get(id)[2] - 24.12) < 0.6);
    ok(sisters.join() === 'Alcyone,Atlas,Electra,Maia,Merope,Taygeta,Pleione,Celaeno,Asterope' && together
      && M31[0] > 10 && M31[0] < 11 && M31[1] > 41 && M31[1] < 41.5 && 2 * M31[2] >= 2.8 && 2 * M31[2] <= 3.6,
      `sky page: the Pleiades' nine stars are in the catalog by name, all in the cluster (${sisters.join(', ')}), and the Andromeda Galaxy glows in Andromeda, ${2 * M31[2]}° long`);
  }

  ok(JSON.stringify(SKY_NAKS) === JSON.stringify(NAKSHATRAS), 'sky page: its nakshatra names are the engine\'s');
  const vendored = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'ui', 'vendor', 'astronomy.browser.min.js'));
  const shipped = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'node_modules', 'astronomy-engine', 'astronomy.browser.min.js'));
  ok(vendored.equals(shipped), 'sky page: the vendored browser library is byte-for-byte the npm package\'s (same engine on both sides)');

  // the star catalog (built by scripts/build-sky-data.mjs from d3-celestial)
  const skyDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'ui', 'sky');
  const J = (f) => JSON.parse(readFileSync(join(skyDir, f), 'utf8'));
  const stars = J('stars.json').stars, names = J('names.json'), lines = J('lines.json').lines, mw = J('milkyway.json');
  const byHip = new Map(stars.map((x) => [x[0], x]));
  const sirius = stars[0], polaris = byHip.get(11767), vega = byHip.get(91262);
  ok(stars.length > 4500 && sirius[0] === 32349 && stars.every((x, i) => i === 0 || x[3] >= stars[i - 1][3])
    && Math.abs(polaris[2] - 89.26) < 0.01 && Math.abs(vega[1] - 279.23) < 0.01,
    'sky catalog: thousands of stars, brightest first (Sirius), RA in 0–360° (Vega 279.23°), Polaris at the pole');
  ok(Object.keys(lines).length === 88 && lines.Ser.length >= 2 && new Set(names.constellations.map((c) => c[0])).size === 88,
    'sky catalog: 88 constellations, each with its figure (Serpens in its two halves)');
  // each junction star lies near its own nakshatra (sidereal, at J2000)
  const yt = Object.entries(names.yogatara);
  const j2000 = new Date('2000-01-01T12:00:00Z'), ay2000 = ayanamsa(j2000);
  const eqj2ect = A.Rotation_EQJ_ECT(A.MakeTime(j2000)).rot;
  const off = yt.map(([nak, hip]) => {
    const [, ra, dec] = byHip.get(hip);
    const v = unit(ra, dec);
    const e = [0, 1, 2].map((k) => eqj2ect[0][k] * v[0] + eqj2ect[1][k] * v[1] + eqj2ect[2][k] * v[2]);
    const sid = norm360(sphere(e).lon - ay2000);
    const i = NAKSHATRAS.indexOf(nak), lo = i * 360 / 27, hi = lo + 360 / 27;
    return sid >= lo && sid < hi ? 0 : Math.min(Math.abs(norm360(sid - lo + 180) - 180), Math.abs(norm360(sid - hi + 180) - 180));
  });
  ok(yt.length === 27 && yt.every(([nak]) => NAKSHATRAS.includes(nak)) && Math.max(...off) < 13.34,
    `sky catalog: all 27 junction stars, each within one nakshatra of its own (farthest ${Math.max(...off).toFixed(1)}° outside)`);
  const g = Buffer.from(mw.data, 'base64');
  const at = (l, b) => g[Math.min(mw.h - 1, Math.floor((90 - b) / (180 / mw.h))) * mw.w + Math.floor(l / (360 / mw.w)) % mw.w];
  // just south of the center: right on it at b = +0.5 runs the dark dust lane
  ok(mw.frame === 'galactic' && g.length === mw.w * mw.h && at(0.5, -1.5) > 200 && at(180.5, 0.5) > 20 && at(0.5, 89.5) === 0 && at(90.5, -60) === 0,
    'sky catalog: the Milky Way map is bright at the galactic center, present at the anticenter, empty at the galactic poles');
  ok(existsSync(join(skyDir, 'LICENSE-d3-celestial.txt')) && readFileSync(join(skyDir, 'LICENSE-d3-celestial.txt'), 'utf8').includes('Olaf Frohn'),
    'sky catalog: the d3-celestial license travels with its data');

  // the constellation figures, each pinned to its stars: the stored placement must still match its anchors
  const figs = J('figures.json');
  const abbrs = new Set(names.constellations.map((c) => c[0]));
  // a WebP's own width and height (extended, lossless or lossy header)
  const webpSize = (b) => {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (kind === 'VP8L') { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  };
  const bad = [], misses = [];
  for (const f of figs.figures) {
    const file = join(skyDir, 'figures', f.file);
    if (!abbrs.has(f.abbr)) bad.push(`${f.abbr}: not a constellation`);
    if (!existsSync(file)) { bad.push(`${f.abbr}: no ${f.file}`); continue; }
    const buf = readFileSync(file);
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') bad.push(`${f.abbr}: not a WebP`);
    else if (webpSize(buf).join() !== f.size.join()) bad.push(`${f.abbr}: ${webpSize(buf).join('×')} is not ${f.size.join('×')}`);
    if (!Array.isArray(f.map) || f.map.length !== 6 || !Array.isArray(f.center)) { bad.push(`${f.abbr}: no placement`); continue; }
    // where the stored map puts each anchor, against its star (the gnomonic plane at the center)
    const ra = f.center[0] * Math.PI / 180, dec = f.center[1] * Math.PI / 180;
    const c = unit(f.center[0], f.center[1]);
    const east = [-Math.sin(ra), Math.cos(ra), 0], north = [-Math.sin(dec) * Math.cos(ra), -Math.sin(dec) * Math.sin(ra), Math.cos(dec)];
    const [a, b, c0, d, e, f0] = f.map;
    const used = [];
    for (const [hip, x, y, label, weight = 1] of f.anchors) {
      const s = byHip.get(hip);
      if (!s) { bad.push(`${f.abbr}: HIP ${hip} (${label}) is not in the catalog`); continue; }
      const E = a * x + b * y + c0, N = d * x + e * y + f0;
      const p = [0, 1, 2].map((k) => c[k] + E * east[k] + N * north[k]);
      const miss = separation(p.map((v) => v / Math.hypot(...p)), unit(s[1], s[2]));
      if (weight > 0) used.push(miss);
      if (weight > 0 && miss > 8) misses.push(`${f.abbr} ${label} ${miss.toFixed(1)}°`);
    }
    const rms = Math.sqrt(used.reduce((t, m) => t + m * m, 0) / Math.max(1, used.length));
    if (used.length < 3 || rms > 5) misses.push(`${f.abbr} rms ${rms.toFixed(1)}° over ${used.length}`);
  }
  // every one of the 88 constellations has its figure
  const without = [...abbrs].filter((a) => !figs.figures.some((f) => f.abbr === a));
  ok(abbrs.size === 88 && without.length === 0 && bad.length === 0,
    `sky figures: all ${abbrs.size} constellations have a figure, each with its WebP at its stated size, every anchor a catalog star (${[...bad, ...(without.length ? [`none yet for ${without.join(' ')}`] : [])].join('; ') || 'all hold'})`);
  ok(misses.length === 0, `sky figures: each stored placement still lays its anchors on their stars (every one within 8°, each figure within 5° rms) (${misses.join('; ') || 'all hold'})`);
  ok(/made for this project with an image generator/.test(figs.about), 'sky figures: where the pictures come from travels with them');

  // home: the place kept on this device, or Ujjain when nothing usable was kept (a bad time zone would throw while drawing)
  {
    const PARIS = { name: 'Paris', lat: 48.8534, lon: 2.3488, tz: 'Europe/Paris' };
    const kept = homeFrom({ ...PARIS, extra: 1 });
    const broken = [null, undefined, 'Paris', 7, [], {}, { ...PARIS, name: '' }, { ...PARIS, name: 5 }, { ...PARIS, lat: '48.85' }, { ...PARIS, lat: 95 },
      { ...PARIS, lon: null }, { ...PARIS, lon: -200 }, { ...PARIS, tz: undefined }, { ...PARIS, tz: 'Mars/Olympus' }];
    const wrong = broken.filter((b) => homeFrom(b).name !== 'Ujjain');
    ok(JSON.stringify(kept) === JSON.stringify(PARIS) && !wrong.length,
      `sky page: a kept home is used as it is, anything broken opens over Ujjain${wrong.length ? ` (not for ${JSON.stringify(wrong)})` : ''}`);
  }
}

// ————— 6l · the dasha journal —————
{
  const { journalOf, spanOf, isNoteKey, periodOf } = await import('../lib/atlas/journal.mjs');
  const { journalMd } = await import('../lib/md/journal.mjs');
  const c = castAll({ date: '1990-06-15', time: '14:30', lat: 40.7128, lon: -74.006, tz: 'America/New_York' });
  const notes = { 'Mercury/Moon': { text: 'new keys\nand a new door', at: '2026-01-01' }, 'Mercury/Moon/Saturn': { text: 'a pd note', at: '2026-01-01' } };
  const j = journalOf(c, notes, Date.parse('2026-12-01T12:00:00Z'));
  const P = j.periods;
  ok(P.length === 9 && P[0].start === c.meta.utc && P[0].fromBirth && P[0].ageStart === 0, 'journal: nine mahadashas, the first from birth');
  const joined = (xs) => xs.every((x, i) => i === 0 || xs[i - 1].end === x.start);
  ok(joined(P) && P.every((md) => joined(md.antardashas) && md.antardashas.at(-1).end === md.end && md.antardashas.every((ad) => joined(ad.pratyantardashas) && ad.pratyantardashas.at(-1).end === ad.end)),
    'journal: every level runs end to end with no gaps, sub-periods closing their period');
  ok(P.slice(1).every((md) => md.antardashas.length === 9 && md.antardashas.every((ad) => ad.pratyantardashas.length === 9)), 'journal: nine sub-periods under each, nine under those');
  const keys = P.flatMap((md) => [md.key, ...md.antardashas.flatMap((ad) => [ad.key, ...ad.pratyantardashas.map((pd) => pd.key)])]);
  ok(new Set(keys).size === keys.length && keys.every(isNoteKey) && !isNoteKey('Jupiter/Pluto') && !isNoteKey('a/b/c/d'), `journal: ${keys.length} period keys, all distinct and valid`);
  ok(P.map((md) => md.tara).join() === 'Janma,Sampat,Vipat,Kshema,Pratyari,Sadhana,Naidhana,Mitra,Parama Mitra' && P.map((md) => md.sequence).join() === '7,8,9,1,2,3,4,5,6',
    'journal: each mahadasha carries its tara from the birth dasha and its place in the Vimshottari order');
  const mer = P[2], moon = mer.antardashas.find((a) => a.lord === 'Moon'), mk = (x) => x.markers.list.map((m) => `${m.tone === 'ease' ? '+' : '-'}${m.text}`);
  const running = [...P, ...P.flatMap((md) => md.antardashas), ...P.flatMap((md) => md.antardashas.flatMap((ad) => ad.pratyantardashas))].filter((x) => x.now).map((x) => x.key);
  ok(running.join() === 'Mercury,Mercury/Moon,Mercury/Moon/Saturn', `journal: one running period on each level (${running.join(', ')})`);
  // combust comes as an object with its own flag: near the Sun is not yet combust (Mercury 18° away in one chart, 13.6° in the other)
  const other = journalOf(castAll({ date: '1954-11-30', time: '06:05', lat: 4.6097, lon: -74.0817, tz: 'America/Bogota' }));
  const burnt = (x) => x.periods.filter((md) => mk(md).includes('-combust')).map((md) => md.lord).join();
  ok(burnt(j) === '' && burnt(other) === 'Mercury', `journal: combustion read from the engine’s flag (none in one chart, ${burnt(other)} in the other)`);
  ok(!mk(P[8]).some((t) => t.includes('in the')) && mk(P[3]).includes('+in the 11th') && ['+own sign', '+in the 5th', '+rules the 5th', '-rules the 6th', '-3 bindus', '+Sampat tara'].every((t) => mk(P[1]).includes(t)),
    'journal: Rahu in the 5th is neither eased nor strained and Ketu in the 11th is eased (nodes ease in the 3rd, 6th, 11th), Saturn in its own sign rules the 5th and the 6th');
  ok(P[4].geometry.karaka?.code === 'AK' && P[6].geometry.karaka?.code === 'AmK' && mer.opensWith?.value === 9, 'journal: karaka roles in the geometry, and each mahadasha opens on its Matrix card');
  const cards = (ad) => ad.arcana.map((a) => a.value + (a.main ? '*' : '')).join(' & '), jupSun = P[0].antardashas.find((a) => a.lord === 'Sun');
  ok(cards(moon) === '8 & 17*' && cards(jupSun) === '15*' && moon.note.startsWith('new keys'),
    `journal: the arcana overlapping a sub-period, the largest marked (${cards(moon)}), slivers under 15 days dropped (${cards(jupSun)})`);
  const span = (a, b) => Object.values(spanOf(`${a}T00:00:00Z`, `${b}T00:00:00Z`)).join('/');
  const short = [span('2023-01-31', '2023-03-01'), span('2058-08-31', '2059-03-01'), span('2024-01-30', '2024-03-01')].join(' ');
  ok(span('2019-02-22', '2021-07-21') === '2/4/29' && short === '0/1/1 0/6/1 0/1/1', `journal: spans read on the calendar, 2y 4m 29d, and never a day below zero after a short February (${short})`);
  const md = journalMd(j, { name: 'QA' });
  ok(md.startsWith('# Dasha journal — QA') && md.includes('## 3. Mercury · 2019-02-22 – 2036-02-23 · (9th) Vipat · running now') && md.includes('new keys / and a new door')
    && md.includes('**Moon / Mercury** · ') === false && md.includes('**Moon / Saturn**') && md.includes('a pd note'),
    'journal.md: mahadashas, the sub-period table with its notes, and the sub-sub-period notes');
  const noon = journalOf(castAll({ date: '1990-06-15', time: null, timeUnknown: true, lat: 40.7128, lon: -74.006, tz: 'America/New_York' }));
  ok(noon.timeUnknown && noon.periods.every((x) => x.geometry.house === null && !x.geometry.rules.length) && journalMd(noon, { name: 'QA' }).includes('No birth time'),
    'journal: with no birth time the houses and lordships stay out, and the export says so');
  ok(noon.periods.every((x) => x.geometry.bindus === null && !mk(x).some((t) => t.includes('bindus'))) && journalMd(noon, { name: 'QA' }).includes('can be off by years'),
    'journal: nor the bindus, which count from the lagna too, and it says the dates are uncertain');
  // a note stays with the years it was written about when the birth details change
  const kept = { Jupiter: { text: 'a childhood', at: '2026-01-01', from: '1990-06-15' }, 'Ketu/Moon': { text: 'by hand, no date' }, Venus: 'only text' };
  const moved = journalOf(castAll({ date: '1990-06-17', time: '02:30', lat: 40.7128, lon: -74.006, tz: 'America/New_York' }), kept);
  const jup = moved.periods.find((x) => x.key === 'Jupiter');
  ok(jup.ageStart > 60 && jup.note === '' && moved.loose.length === 1 && moved.loose[0].key === 'Jupiter@1990-06-15' && moved.loose[0].from === '1990-06-15'
    && journalMd(moved, { name: 'QA' }).includes('**Jupiter** · 1990-06-15: a childhood'),
    `journal: after a corrected birth date the note of a first period does not jump to age ${jup.ageStart}, it is listed on its own`);
  ok(moved.periods.find((x) => x.key === 'Venus').note === 'only text' && journalOf(c, kept).loose.length === 0, 'journal: a note written into the file by hand counts, as text alone or without its date');
  ok(periodOf(c, 'Jupiter').from === '1990-06-15' && periodOf(c, 'Mercury/Moon').from === moon.start.slice(0, 10) && periodOf(c, 'Mercury/Moon').to === moon.end.slice(0, 10) && periodOf(c, 'Jupiter/Saturn/Sun') === null,
    'journal: the days a period runs on this chart, from birth at the earliest, or none when it ended before');
  ok(isNoteKey('Jupiter/Saturn@2004-03-14') && !['Jupiter@', 'Jupiter@2004', 'Jupiter@2004-02-31x', '@2004-03-14', 'Jupiter@2004-03-14@2004-03-14', ''].some(isNoteKey) && !isNoteKey(['Jupiter']), 'journal: a note set aside is named by its period and the day that began');
  // the same birth, corrected: a note follows its period while that still has the years it was written about
  const born = { date: '1990-06-15', time: '14:30', lat: 40.7128, lon: -74.006, tz: 'America/New_York' };
  const written = Object.fromEntries(['Jupiter', 'Saturn', 'Mercury/Moon', 'Mercury/Moon/Saturn'].map((k) => [k, { text: `about ${k}`, at: '2026-01-01', ...periodOf(c, k) }]));
  const after = (b, notes = written) => { const x = journalOf(castAll({ ...born, ...b }), notes); return { on: x.periods.flatMap((md) => [md, ...md.antardashas, ...md.antardashas.flatMap((ad) => ad.pratyantardashas)]).filter((y) => y.note).map((y) => y.key).join(), loose: x.loose.map((y) => y.key).join(), x }; };
  const few = after({ time: '14:34' }), hour = after({ time: '15:30' }), dayBefore = after({ date: '1990-06-14' });
  ok(few.on === 'Jupiter,Saturn,Mercury/Moon,Mercury/Moon/Saturn' && !few.loose, 'journal: a birth time corrected by minutes leaves every note where it was');
  ok(hour.on === 'Jupiter,Saturn,Mercury/Moon' && hour.loose === `Mercury/Moon/Saturn@${written['Mercury/Moon/Saturn'].from}` && /^Mercury\/\w+\/\w+$/.test(hour.x.loose[0].now) && hour.x.loose[0].now !== 'Mercury/Moon/Saturn', 'journal: by an hour, the note of a few weeks is set aside, with the period that has those weeks now');
  ok(dayBefore.on === '' && dayBefore.loose.split(',').length === 4, 'journal: by a day, no note stays under a name that has other years now');
  const aside = Object.fromEntries(dayBefore.x.loose.map((y) => [y.key, { text: y.note, at: y.noteAt, to: y.to }]));
  ok(after({}, aside).on === few.on && after({}, { ...aside, Saturn: { text: 'a newer one', at: '2026-02-01', ...periodOf(c, 'Saturn') } }).loose === `Saturn@${written.Saturn.from}`, 'journal: when the birth is put back, so are the notes, and none is written over');
}

// ————— 6m · two people on a date —————
{
  const { pairOn } = await import('../lib/atlas/pairdate.mjs');
  const { pairOnMd } = await import('../lib/md/pairdate.mjs');
  const one = castAll({ date: '1990-06-15', time: '14:30', lat: 40.7128, lon: -74.006, tz: 'America/New_York' });
  const two = castAll({ date: '1987-06-21', time: '14:35', lat: 48.8534, lon: 2.3488, tz: 'Europe/Paris' });
  const on = (d, a = one, b = two) => pairOn(a, b, 'One', 'Two', new Date(`${d}T12:00:00Z`));
  const r = on('2023-04-25');
  const chain = (c) => `${c.md.lord}/${c.ad.lord}/${c.pd.lord}`;
  ok(chain(r.people.a.chain) === 'Mercury/Venus/Moon' && chain(r.people.b.chain) === 'Moon/Sun/Rahu' && r.people.a.sadeSati === 'peak' && r.people.b.sadeSati === null,
    `on a date: both dasha chains and Sade Sati (${chain(r.people.a.chain)}, ${r.people.a.sadeSati} · ${chain(r.people.b.chain)})`);
  const st = (x) => x.stations.map((s) => `${s.body} ${s.turns} ${s.at}`).join(', ');
  ok(st(r) === 'mercury retrograde 2023-04-21' && st(on('2020-09-05')) === 'mars retrograde 2020-09-09, jupiter direct 2020-09-13',
    `on a date: the stations within two weeks, found to the day (${st(r)}; ${st(on('2020-09-05'))})`);
  const ec = r.eclipses.map((e) => `${e.at} ${e.solar ? 'solar' : 'lunar'}`).join(', ');
  ok(ec === '2023-04-20 solar, 2023-05-05 lunar' && Math.floor(r.eclipses[0].sun) === 5 && r.eclipses[1].kind === 'penumbral' && Math.floor(r.eclipses[1].moon) === 200,
    `on a date: the eclipses within six weeks, the solar one at Aries 5°, the lunar one at Libra 20° (${ec})`);
  ok(r.links.some((l) => l.startsWith('Two’s Mercury on One’s Jupiter (Gemini 23°, 0.9° apart)')) && r.links.includes('Two’s Moon is in Aries, One’s Upapada') && r.links.length === 3,
    'on a date: where the two charts touch, a planet on a planet and a Moon in the other’s Upapada');
  const texts = r.shared.map((x) => x.text);
  ok(texts.includes('Mars at Gemini 21°: on Two’s Mercury (1.3°), and One’s Jupiter (0.4°), where the two charts touch')
    && texts.includes('Rahu and Ketu are on both Upapadas at once: One’s Upapada (Aries) and Two’s Upapada (Aries)')
    && texts.some((t) => /solar eclipse of 20 Apr 2023 at Aries 5° falls on One’s Upapada \(Aries\) and Two’s Upapada \(Aries\)$/.test(t)) && texts.length === 4,
    'on a date: what lands between them, a transit where the charts touch, the nodes and the eclipses on the Upapadas');
  const three = castAll({ date: '1975-11-02', time: '06:15', lat: 51.5074, lon: -0.1278, tz: 'Europe/London' });   // Upapada in Scorpio
  ok(!on('2023-04-25', one, three).shared.some((x) => x.text.startsWith('Rahu and Ketu')), 'on a date: the nodes on one Upapada only are not an overlap');
  // a planet that turns within two weeks is one line, its station, on the shared places and on each one's own
  const turn = on('2020-09-05'), jup = (xs) => xs.filter((x) => x.text.startsWith('Jupiter')).map((x) => x.kind).join();
  ok(jup(turn.shared) === 'station' && jup(turn.hits.a) === 'station' && jup(turn.hits.b) === 'station', 'on a date: a station speaks for its planet, with no second line for the plain transit');
  ok(r.hits.b.some((x) => x.text === 'Jupiter at Aries 0°: on natal Jupiter (0°), a Jupiter return') && r.hits.a.some((x) => x.text === 'Mars at Gemini 21°: on natal Jupiter (0.4°)'),
    'on a date: each one’s own hits, with the returns named');
  // the same chart twice: its Mercury and Mars are 3.5° apart, so all four points are one place and one line
  const merged = on('2023-05-01', two, two).shared.filter((x) => x.text.startsWith('Mars'));
  ok(merged.map((x) => x.text).join(' | ') === 'Mars at Gemini 25°: on Two’s Mars (1.5°) and Mercury (2°), and One’s Mars (1.5°) and Mercury (2°), where the two charts touch',
    `on a date: links that share a point are one place, read on one line (${merged.map((x) => x.text).join(' | ')})`);
  const sat = r.sky.find((x) => x.key === 'saturn');
  ok(sat.sign === 'Aquarius' && [sat.a.fromLagna, sat.a.fromMoon, sat.b.fromLagna, sat.b.fromMoon].join() === '6,1,6,11', 'on a date: the sky read from the lagna and the Moon of each');
  const md = pairOnMd(r);
  ok(md.startsWith('# One and Two on 2023-04-25') && md.includes('- **One:** Mercury / Venus / Moon (the Moon sub-sub-period ') && md.includes('## Where it lands between them')
    && md.includes('| Saturn | Aquarius 10.8° | 6th / 1st | 6th / 11th |'), 'on a date: the Markdown');
  // no birth time: no lagna and no Upapada to land on, and the Markdown shows a dash for those houses
  const noon = castAll({ date: '1990-06-15', time: null, timeUnknown: true, lat: 40.7128, lon: -74.006, tz: 'America/New_York' });
  const n = on('2023-04-25', noon);
  ok(!n.shared.some((x) => x.text.includes('One’s Upapada')) && !n.links.some((l) => l.includes('One’s lagna') || l.includes('One’s Upapada')) && n.sky.every((x) => x.a.fromLagna === null && x.a.fromMoon)
    && pairOnMd(n).includes('| Saturn | Aquarius 10.8° | — / 1st | 6th / 11th |'), 'on a date: with no birth time the lagna and the Upapada stay out');
  // past the 120 years of dashas there is still a sky to read
  const late = on('2200-01-01');
  ok(late.people.a.chain === null && late.sky.length === 9 && pairOnMd(late).includes('- **One:** past the 120 years the dashas cover'), 'on a date: past the dashas the sky is still read, and it says why no period is named');
  // before someone is born there is nothing of theirs to read
  const early = on('1988-05-01'), earlyMd = pairOnMd(early);
  ok(early.people.a.notYetBorn && !early.people.b.notYetBorn && early.people.a.chain === null && early.people.b.chain && !early.shared.length && !early.hits.a.length
    && early.sky.every((x) => x.a.fromMoon === null && x.b.fromMoon) && earlyMd.includes('- **One:** not born yet') && earlyMd.includes('One was not born yet'),
    'on a date: before a birth only the other person is read');
  ok(on('1990-06-15').people.a.chain?.md.lord === 'Jupiter', 'on a date: the day of the birth itself has its dasha');
  const own = (d) => Object.values(on(d).hits).flat().map((x) => x.text).join(' ');
  ok(!/return|reversed/.test(own('1990-07-01')) && /Saturn return/.test(['2019-01-15', '2019-06-15', '2019-12-15', '2020-02-01', '2020-10-15'].map(own).join(' ')),
    'on a date: a planet that has barely moved since the birth is no return, thirty years on it is');
}

// ————— 6n · the sidebar's folders: a folder is someone's first tag, "family/cousins" a folder in a folder —————
{
  const T = await import('../ui/folders.js'), tagged = (...tags) => ({ tags });
  ok([tagged('friend', 'work'), tagged(), {}].map(T.folderOf).join() === 'friend,,', 'folders: the first tag is the folder; without a tag, in none');
  ok(T.foldersOf([tagged('b'), tagged('a/x'), tagged('b', 'z')], ['c', 'b']).join() === 'c,b,a,a/x', 'folders: the ones a section keeps, then those its people bring, each after the one it is in');
  ok(T.renamed(['family', 'family/cousins', 'familyfriend'], 'family', 'kin').join() === 'kin,kin/cousins,familyfriend' && T.renamed(['family', 'family/cousins'], 'family', '').join() === 'cousins'
    && T.renamed(['family/cousins', 'family/cousins/north'], 'family/cousins', 'family').join() === 'family,family/north', 'folders: a new name reaches what is inside, never a name that only starts the same; a removed one leaves its insides one level up');
  ok(T.placed(['a', 'b', 'c'], ['d', 'd/e'], 'b').join() === 'a,d,d/e,b,c' && T.placed(['a', 'b'], ['c']).join() === 'a,b,c', 'folders: put above another, or at the end');
  ok(T.tagsIn(tagged('friend', 'work'), 'family').join() === 'family,work' && T.tagsIn(tagged('family'), null).length === 0 && T.tagsIn({}, 'family').join() === 'family', 'folders: moving someone swaps the first tag and keeps the others');
  const at = (order) => ({ order });
  ok([[at(10), at(20)], [at(10)], [undefined, at(0)], [], [at(10), at(null)], [at(null)], [at(10), at(10)]].map((x) => String(T.orderBetween(...x))).join() === '15,20,-10,0,20,null,null', 'folders: a place between two neighbors, or none when the section has to be numbered again');
  const { normTag, hasTag, listProfiles, getProfile } = await import('../lib/profiles.mjs'), typed = ['Family', ' Family /  Big  Cousins/', '//', 'a//b', 'Mum’s side'];
  ok(typed.map(normTag).join('|') === 'family|family/big cousins||a/b|mum’s side' && typed.every((t) => T.normTag(t) === normTag(t)), 'folders: the page and the server tidy a tag the same way');
  ok(hasTag(tagged('x', 'family/cousins'), 'family') && hasTag(tagged('family/cousins'), 'Family / Cousins') && !hasTag(tagged('family'), 'family/cousins') && !hasTag(tagged('familyfriend'), 'family') && !hasTag({}, 'family') && !hasTag(tagged('family'), '/'),
    'folders: someone in Cousins is family too');
  // files written by hand
  const slug = 'zz-by-hand-qa', file = join(ROOT_DIR, 'data/profiles', `${slug}.json`);
  const read = (tags) => { writeFileSync(file, JSON.stringify({ slug, name: 'ZZ By Hand QA', tags })); return [getProfile(slug), listProfiles().find((p) => p.slug === slug)].map((p) => String(p.tags)).join('|'); };
  const tidy = [['Family', ' family ', 'Work//Old'], 'family', null, undefined].map(read);
  rmSync(file);
  ok(tidy.join(' ') === 'family,work/old|family,work/old | | |', 'folders: a file written by hand is read with its tags tidied, and one without a list of them as having none');
}

// ————— 7 · API end-to-end on a throwaway port —————
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const TEST_PORT = Number(process.env.CHARTDESK_TEST_PORT ?? 4799);
await new Promise((resolve) => {
  const srv = spawn('node', [join(ROOT, 'server.mjs')], {
    env: { ...process.env, CHARTDESK_PORT: String(TEST_PORT) },
    stdio: 'ignore',
  });
  const done = (fn) => { srv.kill(); resolve(); if (fn) fn(); };
  setTimeout(async () => {
    try {
      const base = `http://127.0.0.1:${TEST_PORT}`;
      const j = (p, o) => fetch(base + p, o).then(async (r) => ({ status: r.status, body: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() : await r.text() }));

      let r = await j('/api/health');
      ok(r.status === 200 && r.body.ok, 'api: health');
      for (const path of ['/', '/api/health']) {
        const { headers } = await fetch(base + path);
        ok(headers.get('x-frame-options') === 'SAMEORIGIN' && headers.get('content-security-policy') === "frame-ancestors 'self'", `security: no other site may frame ${path}`);
      }
      r = await j('/llms.txt');
      ok(r.status === 200 && r.body.includes('atlas.md'), 'api: llms.txt');
      r = await j('/api/cities?q=buchar');
      ok(r.status === 200 && r.body[0]?.name === 'Bucharest', 'api: city search');
      r = await j('/api/profiles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Test Person QA', category: 'research', birth: { date: '1988-11-20', time: '08:30', lat: 41.4, lon: -75.6, tz: 'America/New_York', place: 'Scranton' } }) });
      ok(r.status === 201 && r.body.slug === 'test-person-qa', 'api: create profile');
      r = await j('/api/profiles/test-person-qa/atlas.md');
      ok(r.status === 200 && r.body.includes('# Vedic chart') && r.body.includes('# Human Design chart'), 'api: atlas.md');
      r = await j('/api/profiles/test-person-qa/chart.svg?style=south&varga=9');
      ok(r.status === 200 && r.body.startsWith('<svg'), 'api: chart.svg');
      ok(/^<svg[^>]* class="varga-svg"/.test(r.body) && /<style>\.varga-svg text\{/.test(r.body), 'api: a chart drawn into a page styles only its own text');
      r = await j('/api/profiles/test-person-qa/varga?n=30');
      ok(r.status === 200 && r.body.bodies?.length > 0, 'api: varga view');
      r = await j('/api/profiles/test-person-qa', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Test Person QA', category: 'other' }) });
      ok(r.status === 200 && r.body.category === 'other', 'api: patch profile');
      r = await j('/api/profiles/test-person-qa', { method: 'DELETE' });
      const gone = r.body.file, restore = (more) => j('/api/profiles/restore', { method: 'POST', headers: { 'Content-Type': 'application/json', ...more }, body: JSON.stringify({ file: gone }) });
      ok(r.status === 200 && /^test-person-qa--.+\.json$/.test(gone), 'api: delete profile, and the name of its file in the trash');
      r = await j('/api/profiles/test-person-qa');
      ok(r.status === 404, 'api: deleted profile 404s');
      const foreign = await restore({ Origin: 'https://evil.example.com' });
      r = await restore();
      const back = await j('/api/profiles/test-person-qa'), twice = await restore();
      ok(foreign.status === 403 && r.status === 200 && back.body.birth?.time === '08:30' && back.body.category === 'other' && twice.status === 404 && twice.body.error, 'api: restore brings them back with everything, once, and not for another site');
      await j('/api/profiles/test-person-qa', { method: 'DELETE' });
      r = await j('/api/cast/vedic.md?date=1990-03-15&time=06:30&lat=46.77&lon=23.6&tz=Europe/Bucharest&place=Cluj');
      ok(r.status === 200 && r.body.includes('Vimshottari'), 'api: ad-hoc cast md');
      // ————— bulk export: archive + research —————
      r = await j('/api/research.md?columns=moon.nakshatra,lagna.sign');
      ok(r.status === 200 && r.body.includes('| Name | Birth | moon.nakshatra | lagna.sign |'),
        'bulk: research table renders the requested columns');
      ok(r.body.includes('## Distribution'), 'bulk: research table tallies each column');

      // the cohort filter is the point — placement terms, not just category/tag.
      // Derive a moon.nakshatra that actually occurs, then prove where= narrows to it.
      const dataRows = (md) => md.split('\n').filter((l) => /^\| [^|]+ \| \d{4}-\d{2}-\d{2} \|/.test(l));
      r = await j('/api/research.md?columns=moon.nakshatra');
      const everyoneRows = dataRows(r.body);
      const everyone = everyoneRows.length;
      const someNak = everyoneRows[0].split('|')[3].trim();
      r = await j(`/api/research.md?where=moon.nakshatra=${encodeURIComponent(someNak)}&columns=moon.pada`);
      ok(r.status === 200 && /# Research table — \d+ native/.test(r.body),
        'bulk: where= narrows by placement');
      const cohort = dataRows(r.body).length;
      ok(cohort > 0 && cohort <= everyone, `bulk: the cohort is a real subset (${cohort} of ${everyone})`);

      r = await j('/api/research.md?where=moon.nakshatra=NoSuchNakshatra');
      ok(r.status === 404, 'bulk: an empty cohort 404s rather than returning an empty table');
      r = await j('/api/research.md?where=garbage');
      ok(r.status === 400, 'bulk: a malformed where term is a 400');

      r = await j('/api/research.csv?columns=moon.sign');
      ok(r.status === 200 && r.body.split('\n')[0] === 'name,birth,category,tags,time_unknown,moon.sign',
        'bulk: csv header');

      r = await j('/api/archive.md?tag=sample&sections=vedic&vargas=D1,D9');
      ok(r.status === 200 && r.body.startsWith('# Chart Desk archive'), 'bulk: archive builds');
      ok(/^## Contents$/m.test(r.body), 'bulk: archive has a contents list');
      // each person's own sections must nest UNDER their name, or the file is
      // one flat run of identically-titled headings
      ok(/^# [^#\n]+$/m.test(r.body) && /^## Vedic chart/m.test(r.body),
        'bulk: sections are demoted under each person');
      r = await j('/api/archive.md?sections=nonsense');
      ok(r.status === 400, 'bulk: unknown section is a 400');

      // ————— bulk import (the collaborative write layer) —————
      const importBody = {
        category: 'research', tags: ['import-qa'], dryRun: true,
        people: [
          { name: 'Zz Import Geocode', date: '1970-07-07', time: '07:07', place: 'Cluj-Napoca, Romania', gender: 'F', tags: ['Import-QA'] },
          { name: 'Zz Import NoPlace', date: '1990-01-01', time: '09:00' },
          { name: 'Zz Import BadDate', date: '1990-13-45', place: 'Paris, France' },
        ],
      };
      r = await j('/api/profiles/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(importBody) });
      ok(r.status === 200 && r.body.dryRun === true, 'import: dry-run returns 200 without writing');
      ok(r.body.created.length === 1 && r.body.created[0].birth.tz === 'Europe/Bucharest',
        'import: a place name is geocoded to lat/lon/tz');
      ok(r.body.errors.some((e) => /BadDate/.test(e.name) && /real YYYY-MM-DD/.test(e.reason)),
        'import: a bad calendar date is rejected per-person, not fatal');
      ok(r.body.errors.some((e) => /NoPlace/.test(e.name)), 'import: a person with no place or coords errors');
      // dry-run must not have written anything
      r = await j('/api/profiles/zz-import-geocode');
      ok(r.status === 404, 'import: dry-run wrote nothing to disk');

      // real write, then confirm it casts, then clean up
      r = await j('/api/profiles/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...importBody, dryRun: false, people: [importBody.people[0]] }) });
      ok(r.status === 200 && r.body.created.length === 1, 'import: real write creates the profile');
      r = await j('/api/profiles/zz-import-geocode');
      ok(r.status === 200 && r.body.birth.lat > 46 && r.body.tags.join() === 'import-qa' && r.body.gender === 'female',
        'import: the written profile has the geocoded birth, its tags merged lowercase, and its gender');
      r = await j('/api/profiles/zz-import-geocode', { method: 'DELETE' });
      ok(r.status === 200, 'import: cleanup delete');
      // a non-JSON import body is refused like every write
      r = await j('/api/profiles/import', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
      ok(r.status === 400, 'import: non-JSON body refused');

      r = await j('/api/cast?date=bad');
      ok(r.status === 400, 'api: bad input 400s');

      // ————— the browser boundary (audit 2026-08-11) —————
      // Every one of these was exploitable from any web page open in the same browser.
      const raw = (p, o) => fetch(base + p, o);
      let h = await raw('/api/profiles');
      ok(h.headers.get('access-control-allow-origin') === null,
        'security: no Access-Control-Allow-Origin header anywhere');

      r = await j('/api/profiles', { headers: { Origin: 'https://evil.example.com' } });
      ok(r.status === 403, 'security: cross-origin read refused');
      r = await j('/api/profiles/test-x', { method: 'DELETE', headers: { Origin: 'https://evil.example.com' } });
      ok(r.status === 403, 'security: cross-origin DELETE refused');

      // fetch() refuses to set Host (a forbidden header name), so the Host
      // allowlist has to be probed with the raw client or the test proves nothing.
      const rawReq = (path, headers) => new Promise((res2) => {
        const req = httpRequest({ host: '127.0.0.1', port: TEST_PORT, path, method: 'GET', headers }, (rr) => {
          rr.resume(); rr.on('end', () => res2(rr.statusCode));
        });
        req.on('error', () => res2(0));
        req.end();
      });

      // DNS rebinding does not use CORS at all — only the Host allowlist stops it
      ok(await rawReq('/api/profiles', { Host: 'evil.com' }) === 403,
        'security: foreign Host refused (DNS rebinding)');

      // same-origin, and any tailnet name a device arrives under (*.ts.net)
      r = await j('/api/health', { headers: { Origin: base } });
      ok(r.status === 200, 'security: same-origin allowed');
      ok(await rawReq('/api/health', { Host: 'mymachine.tailnet.ts.net:9443', Origin: 'https://mymachine.tailnet.ts.net:9443' }) === 200,
        'security: tailnet origin allowed');
      ok(await rawReq('/api/health', { Host: 'mymachine.tailnet.ts.net:9443', Origin: 'https://evil.example.com' }) === 403,
        'security: foreign Origin on a valid Host still refused');
      const machine = 'mymachine.tailnet', onPort = `${machine}.ts.net:${TEST_PORT}`;
      ok(await rawReq('/api/profiles', { Host: onPort }) === 403 && await rawReq('/api/health', { Host: onPort, 'Sec-Fetch-Site': 'same-origin' }) === 200,
        'security: a made-up tailnet name that comes straight to our own port is refused; over https it passes');
      ok(await rawReq('/api/profiles', { 'Sec-Purpose': 'prefetch', 'Sec-Fetch-Site': 'none' }) === 403 && await rawReq('/api/profiles', { 'Sec-Purpose': 'prefetch;prerender', 'Sec-Fetch-Site': 'same-origin' }) === 200,
        'security: an API link the browser fetches ahead of time is refused; our own page, got ready ahead of time, is served');

      // a text/plain POST is a CORS "simple request" — no preflight to refuse
      r = await j('/api/profiles', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"name":"x"}' });
      ok(r.status === 400, 'security: non-JSON Content-Type refused');

      // the create route took body.slug verbatim into a file path
      r = await j('/api/profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Traversal QA', slug: '../../../../tmp/chartdesk-qa-evil', birth: { date: '1990-01-01', time: '01:00', lat: 1, lon: 1, tz: 'UTC' } }),
      });
      ok(r.status === 400, 'security: traversal slug refused on create');
      ok(!existsSync('/tmp/chartdesk-qa-evil.json'), 'security: no file written outside data/profiles');

      // one malformed Host used to throw outside the try — a launchd respawn
      ok(await rawReq('/', { Host: 'a b c' }) === 400, 'robustness: malformed Host is a 400');
      r = await j('/api/health');
      ok(r.status === 200 && r.body.ok, 'robustness: server survived the malformed Host');

      // — v2: tags/order, sections, dashboard, tropical, graph SVGs —
      r = await j('/api/profiles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Tag Test QA', category: 'research', tags: ['alpha', 'beta'], birth: { date: '1985-03-03', time: '10:10', lat: 40, lon: -83, tz: 'America/New_York', place: 'Ohio' } }) });
      ok(r.status === 201 && r.body.tags.join(',') === 'alpha,beta', 'api: create with tags');
      r = await j('/api/profiles/tag-test-qa', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Tag Test QA', order: 30, category: 'circle' }) });
      ok(r.status === 200 && r.body.order === 30 && r.body.category === 'circle' && r.body.tags.length === 2, 'api: patch order+category keeps tags');
      // tags are saved lowercase and single-spaced; gender takes plain words (2026-11-28)
      const patch = (slug, body) => j(`/api/profiles/${slug}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Tag Test QA', ...body }) });
      r = await patch('tag-test-qa', { tags: ['Family', ' family ', 'Public  Figure', ''], gender: 'Woman' });
      ok(r.status === 200 && r.body.tags.join(',') === 'family,public figure' && r.body.gender === 'female',
        `api: tags saved lowercase without duplicates, gender read from a plain word (${r.body.tags} · ${r.body.gender})`);
      r = await patch('tag-test-qa', { order: 31 });
      ok(r.status === 200 && r.body.gender === 'female' && r.body.tags.length === 2, 'api: a patch without gender or tags keeps both');
      r = await patch('tag-test-qa', { tags: ['QA Kin / Cousins', 'beta'] });
      const inKin = async (tag) => JSON.stringify((await j(`/api/research.csv?tag=${encodeURIComponent(tag)}&columns=moon.sign`)).body).includes('Tag Test QA'), tagsNow = Object.fromEntries((await j('/api/dashboard')).body.totals.tags.map((t) => [t.key, t.count]));
      ok(r.body.tags.join() === 'qa kin/cousins,beta' && await inKin('QA Kin') && await inKin('qa kin/cousins') && !(await inKin('cousins')) && tagsNow['qa kin'] === 1 && tagsNow['qa kin/cousins'] === 1,
        'api: a folder in a folder is found by its own name and by the one it is in');
      r = await j('/folders.js');
      ok(r.status === 200, 'api: the page gets the folder rules');
      r = await patch('tag-test-qa', { gender: 'robot' });
      ok(r.status === 400 && /want female, male or nonbinary/.test(r.body.error), 'api: an unknown gender is a 400, not a 500');
      r = await j('/api/profiles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Gender Test QA', gender: 'M', category: 'research', birth: { date: '1987-03-03', time: '12:00', lat: 40, lon: -83, tz: 'America/New_York', place: 'Ohio' } }) });
      ok(r.status === 201 && r.body.gender === 'male', 'api: create with a gender');
      r = await j('/api/profiles/tag-test-qa/compatibility?with=gender-test-qa');
      ok(r.status === 200 && r.body.roles?.groom === 'b' && r.body.roles.why === 'Gender Test QA is a man and Tag Test QA a woman',
        'api: compatibility puts the man in the groom’s place');
      r = await j('/api/profiles/tag-test-qa/compatibility.md?with=gender-test-qa');
      ok(r.status === 200 && (r.body.match(/^## Ashtakoota/gm) || []).length === 1 && r.body.includes('Read one way: Gender Test QA is a man and Tag Test QA a woman.'),
        'api: compatibility.md shows the one reading and says why');
      r = await patch('tag-test-qa', { gender: '' });
      ok(r.status === 200 && r.body.gender === undefined, 'api: an empty gender clears it');
      r = await j('/api/profiles/tag-test-qa/compatibility?with=gender-test-qa');
      ok(r.status === 200 && r.body.roles.groom === null && /Tag Test QA has no gender set/.test(r.body.roles.why), 'api: with one gender missing, both readings again');
      // two people on a date
      r = await j('/api/profiles/tag-test-qa/compatibility/on?with=gender-test-qa&date=2023-04-25');
      ok(r.status === 200 && r.body.date === '2023-04-25' && r.body.people.a.name === 'Tag' && r.body.people.b.fullName === 'Gender Test QA' && r.body.sky.length === 9 && r.body.with.slug === 'gender-test-qa',
        'api: two people on a date, first names in the lines and full names kept');
      r = await j('/api/profiles/tag-test-qa/compatibility/on.md?with=gender-test-qa&date=2023-04-25');
      ok(r.status === 200 && r.body.startsWith('# Tag and Gender on 2023-04-25'), 'api: and as Markdown');
      r = await j('/api/profiles/tag-test-qa/compatibility/on?with=gender-test-qa');
      ok(r.status === 200 && r.body.date === new Date().toISOString().slice(0, 10), 'api: with no date it reads today');
      for (const d of ['2020-13-45', '2023-02-30', '0002-03-04', '9999-12-31']) {
        r = await j(`/api/profiles/tag-test-qa/compatibility/on?with=gender-test-qa&date=${d}`);
        ok(r.status === 400, `api: a date that is not real or outside 1800 to 2399 is a 400 (${d})`);
      }
      r = await j('/api/profiles/tag-test-qa/compatibility/on?date=2023-04-25');
      ok(r.status === 400, 'api: on a date without with= is a 400');
      r = await j('/api/profiles/tag-test-qa/compatibility/on?with=nobody-here');
      ok(r.status === 404, 'api: on a date with somebody who is not saved is a 404');
      r = await j('/api/cast/compatibility/on?date=1990-06-15&time=14:30&lat=40.7128&lon=-74.006&tz=America/New_York&with=gender-test-qa&on=2023-04-25');
      ok(r.status === 200 && r.body.date === '2023-04-25' && r.body.people.a.name === 'The first person' && r.body.people.a.chain.md.lord === 'Mercury',
        'api: on /api/cast the day is on=, since date= is the birth date');
      r = await j('/api/profiles/gender-test-qa', { method: 'DELETE' });
      ok(r.status === 200, 'api: cleanup delete (gender)');
      // the dasha journal: one note at a time, kept through other edits, removed when emptied
      const note = (body) => j('/api/profiles/tag-test-qa/journal/note', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      r = await note({ key: 'Mercury/Moon', text: 'QA note' });
      ok(r.status === 200 && r.body.text === 'QA note' && r.body.at, 'api: a journal note saves on its own');
      r = await patch('tag-test-qa', { gender: 'male' });
      ok(r.status === 200 && r.body.dashaNotes?.['Mercury/Moon']?.text === 'QA note', 'api: a profile edit keeps the journal notes');
      r = await j('/api/profiles/tag-test-qa/journal');
      ok(r.status === 200 && r.body.periods.length === 9 && r.body.periods.some((md) => md.antardashas.some((ad) => ad.key === 'Mercury/Moon' && ad.note === 'QA note')), 'api: the journal carries the note on its period');
      r = await j('/api/profiles/tag-test-qa/journal.md');
      ok(r.status === 200 && r.body.includes('QA note'), 'api: journal.md carries it too');
      r = await note({ key: 'Jupiter/Pluto', text: 'x' });
      ok(r.status === 400, 'api: a note on a period that does not exist is a 400');
      r = await note({ key: 'Mercury/Moon', text: '  ' });
      ok(r.status === 200 && r.body.text === '', 'api: an emptied note is removed');
      r = await j('/api/profiles/tag-test-qa');
      ok(r.status === 200 && r.body.dashaNotes === undefined, 'api: with no notes left, the profile carries none');
      r = await j('/api/profiles/tag-test-qa/journal/note');
      ok(r.status === 405, 'api: a journal note is written with POST');
      // nothing written in the journal is lost: long notes, two windows, odd requests, corrected births
      const file = join(ROOT_DIR, 'data/profiles/tag-test-qa.json'), read = () => JSON.parse(readFileSync(file, 'utf8'));
      const copies = () => readdirSync(join(ROOT_DIR, 'data/history')).filter((f) => f.startsWith('tag-test-qa')).length;
      const long = 'A long year. '.repeat(5000);
      r = await note({ key: 'Mercury', text: long });
      ok(r.status === 200 && read().dashaNotes.Mercury.text === long && /^\d{4}-\d{2}-\d{2}$/.test(read().dashaNotes.Mercury.from), `api: a note of ${long.length} characters is kept whole, with the day its period starts`);
      r = await note({ key: 'Mercury', text: 'x'.repeat(200001) });
      ok(r.status === 400 && read().dashaNotes.Mercury.text === long, 'api: a note past 200,000 characters is refused, never cut');
      r = await note({ key: 'Venus', text: 'one', base: null });
      const first = r.body.at;
      r = await note({ key: 'Venus', text: 'one, from the desk', base: first });
      const second = r.body.at;
      r = await note({ key: 'Venus', text: 'one, from the phone', base: first });
      ok(r.status === 409 && r.body.current.text === 'one, from the desk' && r.body.current.at === second && read().dashaNotes.Venus.text === 'one, from the desk', 'api: a note changed elsewhere since is not written over (409, with what is there now)');
      const before = copies();
      r = await note({ key: 'Venus', text: 'one, from the desk and the phone', base: first });
      ok(r.status === 409 && read().dashaNotes.Venus.text === 'one, from the desk', 'api: nor when it seems to add words only: a sentence taken out elsewhere would come back');
      r = await note({ key: 'Venus', text: 'one, from the desk and the phone', base: second });
      ok(r.status === 200 && copies() === before, 'api: words added to the newest version are saved, and need no copy of the old file');
      r = await note({ key: 'Venus', text: 'other words', base: r.body.at });
      ok(r.status === 200 && copies() === before + 1, 'api: when words go, the old file is kept in data/history');
      for (const [was, now] of [['Paid 1000', 'Paid 100'], ['a\na\n', 'a\n'], ['banana', 'bana']]) {
        await note({ key: 'Sun', text: was });
        r = await note({ key: 'Sun', text: now, base: '2020-01-01T00:00:00.000Z' });
        ok(r.status === 409 && read().dashaNotes.Sun.text === was, `api: ${JSON.stringify(was)} → ${JSON.stringify(now)} drops something, so an old base is refused`);
      }
      for (const [was, now, kept] of [['We met in May.', 'We met in Mallorca, on a Friday.', 1], ['We met in May.', 'We met in March, and got engaged in May.', 0], ['Moved.', 'Mother was relieved.', 1], ['Rain and cold.', 'Rain, wind and cold.', 0], ['Rain', 'Rainy days', 0], ['the end', 'Late: the end', 0]]) {
        await note({ key: 'Sun', text: was });
        const n = copies();
        await note({ key: 'Sun', text: now, base: read().dashaNotes.Sun.at });
        ok(copies() - n === kept, `api: ${JSON.stringify(was)} → ${JSON.stringify(now)} keeps ${kept ? 'a copy: a word was replaced' : 'none: words were only added'}`);
      }
      // each version has a mark: one that is sent again, or was left behind by a window that closed at once, is known
      const run = `qa-${Date.now()}-`, m = (x) => run + x;
      const written = (mark) => note({ mark, check: true }).then((x) => x.body.saved);
      const typed = (await note({ key: 'Rahu', text: 'typed and closed', base: null, mark: m('w1-0'), after: [m('w1-0')] })).body.at;
      ok(await written(m('w1-0')) && !(await written(m('w1-1'))) && !(await written()) && read().dashaNotes.Rahu.at === typed, 'api: a version is known by its mark once it was written, and one that never came is not');
      const phone = (await note({ key: 'Rahu', text: 'typed and closed. Later, on the phone', base: typed })).body.at;
      r = await note({ key: 'Rahu', text: 'typed and closed', base: null, mark: m('w1-0'), after: [m('w1-0')] });
      ok(r.status === 200 && r.body.at === typed && r.body.now.at === phone && read().dashaNotes.Rahu.at === phone, 'api: sent again, it is not written twice, and the answer says what the note is now');
      r = await note({ key: 'Rahu', text: 'typed', base: null, mark: m('w1-1'), after: [m('w1-0'), m('w1-1')] });
      ok(r.status === 409 && r.body.current.at === phone && !(await written(m('w1-1'))), 'api: words that go on from a version whose answer got lost are refused when the note was changed after it');
      const lost = (await note({ key: 'Rahu', text: 'Hello. A secret.', base: phone, mark: m('w2-0') })).body.at;
      r = await note({ key: 'Rahu', text: 'Hello.', base: phone, mark: m('w2-2'), after: [m('w2-0'), m('w2-1'), m('w2-2')] });
      ok(r.status === 200 && r.body.at > lost && read().dashaNotes.Rahu.text === 'Hello.', 'api: and are written when it was not');
      await note({ key: 'Rahu', text: '', base: r.body.at });
      r = await note({ key: 'Rahu', text: 'typed and closed', base: null, mark: m('w1-0') });
      ok(r.status === 200 && r.body.now.text === '' && r.body.now.at === null && !read().dashaNotes.Rahu, 'api: a note deleted elsewhere doesn’t come back when it is sent again');
      r = await note({ key: 'Rahu', text: 'typed and closed, and more', base: null, mark: m('w1-3'), after: [m('w1-0'), m('w1-3')] });
      ok(r.status === 409 && r.body.current.text === '' && r.body.current.at === null && !read().dashaNotes.Rahu, 'api: nor with more words to it: the page asks');
      r = await note({ key: 'Rahu', text: '', base: null, mark: m('w3-1'), after: [m('w3-0'), m('w3-1')] });
      const late = await note({ key: 'Rahu', text: 'A secret I regret.', base: null, mark: m('w3-0'), after: [m('w3-0')] });
      ok(r.status === 200 && late.status === 200 && late.body.now.text === '' && !read().dashaNotes.Rahu && await written(m('w3-0')), 'api: a version that arrives after a later one is not written any more');
      r = await note({ key: 'Rahu', text: 'A secret I regret. More.', base: null, mark: m('w4-0'), after: [m('w3-0'), m('w4-0')] });
      ok(r.status === 409 && r.body.current.at === null, 'api: and another window whose words go on from it is asked');
      ok((await note({ key: 'Rahu', text: 'x', mark: 7 })).status === 400 && (await note({ key: 'Rahu', text: 'x', after: ['y'.repeat(65)] })).status === 400 && !read().dashaNotes.Rahu, 'api: a mark that is not a short string is a 400');
      // a version given up for the other one goes into the history
      const venus = read().dashaNotes.Venus, kept = copies();
      r = await note({ key: 'Venus', text: venus.text, base: venus.at, gaveUp: 'my own version' });
      const last = readdirSync(join(ROOT_DIR, 'data/history')).filter((f) => f.startsWith('tag-test-qa')).sort().at(-1);
      ok(r.status === 200 && r.body.at === venus.at && copies() === kept + 1 && JSON.parse(readFileSync(join(ROOT_DIR, 'data/history', last), 'utf8')).dashaNotes.Venus.text === 'my own version', 'api: a version put aside for another one is kept in data/history');
      // a page that still shows the chart from before a correction
      const old = read(), { from: sat0, to: sat1 } = (({ start, end }) => ({ from: start.slice(0, 10), to: end.slice(0, 10) }))((await j('/api/profiles/tag-test-qa/journal')).body.periods.find((x) => x.key === 'Saturn'));
      await note({ key: 'Saturn', text: 'the first years', from: sat0, to: sat1, base: null });
      r = await patch('tag-test-qa', { birth: { ...old.birth, date: '1985-03-02' } });
      const { loose } = (await j('/api/profiles/tag-test-qa/journal')).body, saturn = loose.find((x) => x.key === `Saturn@${sat0}`);
      ok(saturn?.note === 'the first years' && saturn.to === sat1, 'api: after a corrected birth date a note is listed with the years it was written about');
      r = await note({ key: 'Saturn', text: 'the first years, and more', from: sat0, to: sat1, base: saturn.noteAt });
      ok(r.status === 200 && r.body.key === `Saturn@${sat0}` && read().dashaNotes[`Saturn@${sat0}`].text === 'the first years, and more' && !read().dashaNotes.Saturn, 'api: words from a page with the older chart stay with those years');
      r = await note({ key: 'Saturn', text: 'other words', from: sat0, to: sat1, base: null });
      ok(r.body.text === 'the first years, and more\n\nother words', 'api: and when they differ from what is there, both are kept');
      const page = { key: 'Saturn', from: sat0, to: sat1, base: null }, theirs = r.body.text, aside = () => read().dashaNotes[`Saturn@${sat0}`]?.text;
      const joined = await note({ ...page, text: 'mine', mark: m('w5-0'), after: [m('w5-0')] });
      ok(joined.body.text === `${theirs}\n\nmine` && joined.body.kept === theirs.length, 'api: the answer says which part is not from this page');
      const again = await note({ ...page, text: 'mine', mark: m('w5-0'), after: [m('w5-0')] });
      ok(again.body.kept === theirs.length && again.body.now.text === `${theirs}\n\nmine`, 'api: also when it is sent again');
      await note({ ...page, text: 'mine, and more', mark: m('w5-1'), after: [m('w5-0'), m('w5-1')] });
      const typedOn = aside();
      await note({ ...page, text: '', mark: m('w5-2'), after: [m('w5-0'), m('w5-1'), m('w5-2')] });
      ok(typedOn === `${theirs}\n\nmine, and more` && aside() === theirs, `api: what that page sends next changes its own part only (${JSON.stringify([typedOn, aside()])})`);
      r = await note({ key: 'Saturn', text: 'Saturn as it is now', base: null });
      ok(r.status === 200 && read().dashaNotes.Saturn.text === 'Saturn as it is now' && read().dashaNotes[`Saturn@${sat0}`].text.startsWith('the first years'), 'api: the period of the same name on the new chart has a note of its own');
      r = await note({ key: `Saturn@${sat0}`, text: '' });
      ok(r.status === 200 && !read().dashaNotes[`Saturn@${sat0}`] && read().dashaNotes.Saturn, 'api: a note set aside can be removed');
      r = await note({ ...page, text: 'the first years, typed on', base: saturn.noteAt });
      ok(r.status === 409 && r.body.current.at === null && !aside(), 'api: and doesn’t come back from a page that still shows it: that page asks');
      writeFileSync(file, JSON.stringify({ ...read(), dashaNotes: { ...read().dashaNotes, Ketu: 'by hand, no years', Moon: { note: 'a field we do not know' }, 'my own list': ['x'] } }, null, 2));
      const ketu = (await j('/api/profiles/tag-test-qa/journal')).body.periods.find((x) => x.key === 'Ketu');
      await patch('tag-test-qa', { birth: old.birth });
      ok(ketu.note === 'by hand, no years' && read().dashaNotes[`Ketu@${ketu.start.slice(0, 10)}`]?.text === ketu.note && read().dashaNotes.Venus, 'api: a note without years learns them before the birth details change, and the notes of the first chart come back with it');
      await note({ key: 'Rahu', text: 'one more' });
      ok(read().dashaNotes.Moon?.note === 'a field we do not know' && read().dashaNotes['my own list'][0] === 'x' && read().dashaNotes.Rahu.text === 'one more', 'api: what the journal cannot read stays in the file');
      writeFileSync(file, JSON.stringify({ ...read(), birth: { ...old.birth, tz: 'Nowhere/Land' } }, null, 2));
      r = await patch('tag-test-qa', { birth: old.birth });
      ok(r.status === 200 && read().dashaNotes.Venus, 'api: birth details broken by hand can still be corrected');
      // someone deleted, and someone new with the same name
      r = await note({ key: 'Venus', text: 'for the first one', created: '2020-01-01T00:00:00.000Z' });
      ok(r.status === 404 && !JSON.stringify(read()).includes('for the first one'), 'api: a draft for someone deleted is not written to a new person with the same name');
      r = await note({ key: 'Venus', text: 'x', from: 'yesterday' });
      ok(r.status === 400, 'api: a day that is not one is a 400');
      // a whole profile read a while ago and sent back
      const stale = read();
      await note({ key: 'Venus', text: 'newer words', base: stale.dashaNotes.Venus.at });
      r = await patch('tag-test-qa', { ...stale, name: 'Tag Test QA' });
      ok(r.status === 409 && read().dashaNotes.Venus.text === 'newer words', 'api: an older profile sent back whole does not put its notes over newer ones (409)');
      const fresh = read(), at = fresh.dashaNotes.Venus.at;
      r = await patch('tag-test-qa', { ...fresh, dashaNotes: { ...fresh.dashaNotes, Venus: { ...fresh.dashaNotes.Venus, text: 'edited by an agent' } } });
      ok(r.status === 200 && read().dashaNotes.Venus.text === 'edited by an agent' && read().dashaNotes.Venus.at > at, 'api: one read just now can be edited and sent back, and open pages notice');
      if (process.platform !== 'win32') {
        chmodSync(file, 0o600);
        await note({ key: 'Venus/Venus', text: 'x' });
        ok((statSync(file).mode & 0o777) === 0o600, 'api: a profile file keeps its permissions');
      }
      await patch('tag-test-qa', { dashaNotes: null });
      await note({ key: 'Mercury', text: 'x' });
      await note({ key: 'Venus', text: 'other words' });
      for (const [what, body] of [['no text', { key: 'Venus' }], ['an object for text', { key: 'Venus', text: { a: 1 } }], ['a list for a key', { key: ['Venus'], text: 'x' }], ['null', null]]) {
        r = await note(body);
        ok(r.status === 400 && read().dashaNotes.Venus.text === 'other words', `api: a journal note with ${what} is a 400 and changes nothing`);
      }
      writeFileSync(file, JSON.stringify({ ...read(), myOwnField: 'by hand' }, null, 2));
      r = await note({ key: 'Venus/Venus', text: 'a small one' });
      ok(r.status === 200 && read().myOwnField === 'by hand', 'api: saving a note leaves what someone added to the file by hand');
      r = await patch('tag-test-qa', { dashaNotes: { 'Venus/Sun': { text: 'from an agent' }, 'Venus/Venus': null } });
      ok(r.status === 200 && Object.keys(read().dashaNotes).sort().join() === 'Mercury,Venus,Venus/Sun', 'api: a PATCH with some notes changes those and keeps the rest');
      r = await patch('tag-test-qa', { dashaNotes: { 'Venus/Sun': { txt: 'misspelled' } } });
      ok(r.status === 400 && read().dashaNotes['Venus/Sun'].text === 'from an agent', 'api: a PATCH with a note it cannot read is a 400');
      r = await patch('tag-test-qa', { dashaNotes: null });
      ok(r.status === 200 && read().dashaNotes === undefined, 'api: a PATCH with dashaNotes: null clears them');
      // a day by either name, and only days that exist
      const days = await Promise.all(['date', 'on'].map((k) => j(`/api/profiles/tag-test-qa/transits?${k}=2024-03-15`)));
      ok(days.every((x) => JSON.stringify(x.body).includes('2024-03-15')) && (await j('/api/profiles/tag-test-qa/compatibility/on?with=river-okafor&on=2024-03-15')).body.date === '2024-03-15',
        'api: for a saved person the day is read as date= or on=');
      for (const at of ['5', '2026', '2026-02-30T10:00:00Z', '27 Dec 2026']) {
        r = await j(`/api/sky?at=${encodeURIComponent(at)}`);
        ok(r.status === 400, `api: /api/sky?at=${at} is a 400, not some other day`);
      }
      ok((await Promise.all(['2026-12-27', '2026-12-27T10:00Z', '2026-12-27T10:00:00.000Z', '2026-12-27T12:00:00+02:00'].map((at) => j(`/api/sky?at=${encodeURIComponent(at)}`)))).every((x) => x.status === 200 && x.body.at.startsWith('2026-12-27')), 'api: the usual ways to write a moment all read');
      const { get } = await import('node:http');   // fetch() sets these headers itself
      const from = (site, dest, path) => new Promise((done, bad) => get(base + path, { headers: { 'Sec-Fetch-Site': site, 'Sec-Fetch-Dest': dest } }, (x) => { x.resume(); done(x.statusCode); }).on('error', bad));
      ok(await from('cross-site', 'image', '/api/sky') === 403 && await from('cross-site', 'iframe', '/api/sky') === 403 && await from('cross-site', 'document', '/api/sky') === 200 && await from('same-origin', 'empty', '/api/sky') === 200
        && await from('cross-site', 'image', '/api/profiles/tag-test-qa/chart.svg') === 200, 'api: another site cannot load the API as pictures or in frames; links and a chart in a notes app still work');
      r = await j('/api/profiles/tag-test-qa/tropical');
      ok(r.status === 200 && r.body.zodiac === 'tropical' && r.body.bodies.length === 12 && r.body.ascendant, 'api: tropical view');
      for (const svg of ['wheel.svg', 'hd.svg', 'matrix.svg']) {
        r = await j(`/api/profiles/tag-test-qa/${svg}`);
        ok(r.status === 200 && r.body.startsWith('<svg'), `api: ${svg}`);
      }
      r = await j('/api/profiles/tag-test-qa/varga?n=9');
      ok(r.status === 200 && r.body.aspects?.main, 'api: varga carries aspects');
      r = await j('/api/cast/wheel.svg?date=1985-03-03&lat=40&lon=-83&tz=America/New_York');
      ok(r.status === 400, 'api: wheel without birth time 400s');
      r = await j('/api/categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: 'QA Section' }) });
      ok(r.status === 201 && r.body.some((c) => c.key === 'qa-section'), 'api: add section');
      r = await j('/api/categories', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r.body.map((c) => (c.key === 'qa-section' ? { ...c, folders: ['Kin', 'kin / Cousins', 'kin', ''] } : c))) });
      ok(r.body.find((c) => c.key === 'qa-section').folders.join() === 'kin,kin/cousins' && (await j('/api/categories')).body.find((c) => c.key === 'qa-section').folders.length === 2, 'api: a section keeps its folders, tidied');
      r = await j('/api/dashboard');
      ok(r.status === 200 && r.body.totals.profiles > 0 && Array.isArray(r.body.distributions.lagnaSigns) && Array.isArray(r.body.upcomingTransitions), 'api: dashboard');
      r = await j('/api/profiles/river-okafor/matrix');
      ok(r.status === 200 && r.body.ageRing[3].corner.start === '2020-06-15' && r.body.ageRing[3].points[0].end === '2022-12-15',
        'api: the matrix view carries the ring dates');
      r = await j('/api/profiles/river-okafor/year?year=2026');
      ok(r.status === 200 && r.body.year === 2026 && r.body.muntha?.sign === 'Virgo' && !('chart' in r.body), 'api: the year view (lean JSON, no raw chart)');
      r = await j('/api/profiles/river-okafor/year.svg?year=2026');
      ok(r.status === 200 && r.body.startsWith('<svg'), 'api: the annual chart draws');
      r = await j('/api/profiles/river-okafor/year?year=1800');
      ok(r.status === 400, 'api: a year before birth is a 400');
      r = await j('/api/profiles/river-okafor/transits?on=2026-11-28');
      ok(r.status === 200 && r.body.rows.length === 9 && r.body.sadeSati?.active, 'api: transits on a given day (Sade Sati running for an Aquarius Moon)');
      r = await j('/api/profiles/river-okafor/transits?on=0002-03-04');
      ok(r.status === 400, 'api: transits in a year far from ours is a 400 at once, not a long search');
      r = await j('/api/profiles/river-okafor/transits?on=nope');
      ok(r.status === 400, 'api: a bad transit date is a 400');
      r = await j('/api/profiles/river-okafor/solar-return?year=2026');
      ok(r.status === 200 && r.body.profection?.sign === 'Libra' && r.body.chart?.ascendant, 'api: the solar return with its profection');
      r = await j('/api/profiles/river-okafor/solar-return.svg?year=2026');
      ok(r.status === 200 && r.body.startsWith('<svg'), 'api: the solar return wheel draws');
      r = await j('/api/profiles/river-okafor/synastry?with=nadia-fournier');
      ok(r.status === 200 && r.body.with?.name === 'Nadia Fournier' && r.body.aspects.length > 20 && r.body.aInB?.length === 11, 'api: synastry with a second saved person');
      r = await j('/api/profiles/river-okafor/synastry');
      ok(r.status === 400, 'api: synastry without with= is a 400');
      r = await j('/api/profiles/river-okafor/synastry?with=nobody-here');
      ok(r.status === 404, 'api: synastry with an unknown person is a 404');
      r = await j('/api/profiles/river-okafor/synastry.md?with=nadia-fournier');
      ok(r.status === 200 && r.body.startsWith('# Synastry — River Okafor and Nadia Fournier'), 'api: synastry.md names both people');
      r = await j('/api/cast/solar-return.md?date=1990-06-15&time=14:30&lat=40.7128&lon=-74.006&tz=America/New_York&year=2027');
      ok(r.status === 200 && r.body.includes('a 2nd-house year · Scorpio'), 'api: an ad-hoc cast has a solar return too');
      r = await j('/api/profiles/river-okafor/compatibility?with=nadia-fournier');
      ok(r.status === 200 && r.body.with?.name === 'Nadia Fournier' && r.body.readings?.length === 2 && r.body.mangal?.a, 'api: compatibility with a second saved person');
      ok(r.body.cross?.bInA?.[0]?.d1?.fromLagna === 2 && r.body.spouse?.bOnA?.hits?.[0]?.ref === 'ul7' && r.body.timing?.a?.score?.while === 'Purva Bhadrapada, Aquarius',
        'api: compatibility carries the birth times, the cross-chart and the Upapada checks');
      r = await j('/api/profiles/river-okafor/compatibility.md?with=nadia-fournier');
      ok(r.status === 200 && r.body.startsWith('# Compatibility — River Okafor and Nadia Fournier') && r.body.includes('## In each other’s charts') && r.body.includes('## Upapada and Darakaraka'),
        'api: compatibility.md names both people and carries the cross-chart sections');
      r = await j('/api/profiles/river-okafor/compatibility');
      ok(r.status === 400, 'api: compatibility without with= is a 400');
      r = await j('/api/profiles/river-okafor/compatibility?with=nobody-here');
      ok(r.status === 404, 'api: compatibility with an unknown person is a 404');
      r = await j('/api/profiles/river-okafor/tropical.md');
      ok(r.status === 200 && r.body.startsWith('# Tropical positions — River Okafor'), 'api: tropical.md');
      r = await j('/api/sky');
      ok(r.status === 200 && r.body.vedic?.length === 9 && r.body.tropical?.length === 11
        && r.body.vedic.every((x) => x.stay?.until && x.nakshatra?.until), 'api: /api/sky — both zodiacs, every body with its stay');
      r = await j('/api/sky?at=2020-06-20T12:00:00Z');
      ok(r.status === 200 && r.body.at === '2020-06-20T12:00:00.000Z' && r.body.vedic.find((x) => x.key === 'sun')?.sign === 'Gemini'
        && r.body.tropical.find((x) => x.key === 'sun')?.sign === 'Gemini' && /^2020-06-20/.test(r.body.tropical.find((x) => x.key === 'sun').stay.until),
        'api: /api/sky?at= reads that moment (20 Jun 2020: the Sun in Gemini both ways, tropical Cancer from the solstice that day)');
      r = await j('/api/sky?at=not-a-date');
      ok(r.status === 400, 'api: /api/sky with a bad at= is a 400');
      r = await j('/api/sky?at=1700-01-01T00:00:00Z');
      ok(r.status === 400, 'api: /api/sky before 1800 is a 400');
      {
        const got = await Promise.all(['/sky.js', '/sky-math.js', '/vendor/astronomy.browser.min.js', '/sky/stars.json'].map((p) => fetch(base + p)));
        ok(got.every((x) => x.status === 200) && got[0].headers.get('content-type').includes('javascript') && got[3].headers.get('content-type').includes('json'),
          'api: the Sky page\'s files are served (its two modules, the browser library, the star catalog)');
        const figJson = await fetch(base + '/sky/figures.json');
        const first = figJson.ok ? (await figJson.json()).figures[0] : null;
        const pic = first ? await fetch(base + '/sky/figures/' + first.file) : null;
        ok(first && pic.status === 200 && pic.headers.get('content-type') === 'image/webp',
          'api: the constellation figures are served, their pictures as image/webp (a browser that refuses to guess types still shows them)');
      }
      // svg text carries an explicit currentColor fill (the dark-mode fix)
      r = await j('/api/profiles/tag-test-qa/chart.svg');
      ok(r.body.includes('fill:currentColor'), 'api: chart text inherits currentColor');

      // — smart city search + varga-filtered vedic.md —
      r = await j('/api/cities?q=' + encodeURIComponent('berlin new hampshire'));
      ok(r.status === 200 && r.body[0]?.name === 'Berlin' && r.body[0]?.admin1 === 'NH' && r.body[0]?.adminName === 'New Hampshire', 'api: city search "berlin new hampshire"');
      r = await j('/api/cities?q=' + encodeURIComponent('new hampshire berlin'));
      ok(r.status === 200 && r.body[0]?.admin1 === 'NH', 'api: region-first "new hampshire berlin"');
      r = await j('/api/cities?q=' + encodeURIComponent('berlin germany'));
      ok(r.status === 200 && r.body[0]?.country === 'DE' && r.body[0]?.population > 1000000, 'api: "berlin germany" finds the capital');
      // hand-added places (under the GeoNames cities500 cut) stay findable
      for (const q of ['naseby new zealand', 'new zealand naseby', 'naseby nz']) {
        r = await j('/api/cities?q=' + encodeURIComponent(q));
        ok(r.status === 200 && r.body[0]?.name === 'Naseby' && r.body[0]?.tz === 'Pacific/Auckland', `api: custom place found via "${q}"`);
      }
      r = await j('/api/cities?q=naseby');
      ok(r.body[0]?.country === 'GB', 'api: a bare "naseby" still ranks the larger one first');
      // the search reads only the start of a very long query, so it can't keep the server busy
      for (const [q, what] of [['berlin ' + 'germany '.repeat(11) + 'zz', 'words past the twelfth'], ['berlin' + ' '.repeat(120) + 'zz', 'text past 120 characters']]) {
        r = await j('/api/cities?q=' + encodeURIComponent(q));
        ok(r.status === 200 && r.body[0]?.name === 'Berlin', `security: place search ignores ${what}`);
      }
      r = await j('/api/cities?q=' + encodeURIComponent('paris texas'));
      ok(r.status === 200 && r.body[0]?.name === 'Paris' && r.body[0]?.admin1 === 'TX', 'api: "paris texas"');
      r = await j('/api/cities?q=' + encodeURIComponent('cluj romania'));
      ok(r.status === 200 && r.body[0]?.countryName === 'Romania', 'api: "cluj romania" enriched');
      r = await j('/api/cast/vedic.md?date=1990-06-15&time=14:30&lat=40.7128&lon=-74.006&tz=America/New_York&vargas=D1,D9,D60');
      ok(r.status === 200 && r.body.includes('Selected charts: D1, D9, D60') && !r.body.match(/^\| D30 /m), 'api: vedic.md varga filter');
      r = await j('/api/cast/vedic.md?date=1990-06-15&time=14:30&lat=40.7128&lon=-74.006&tz=America/New_York');
      ok(r.body.includes('Chara Dasha (K.N. Rao standard)') && r.body.includes('Strength (dignity'), 'api: vedic.md carries strength + chara sections');
      // fresh=1 recomputes (castAt moves)
      const c1 = (await j('/api/cast?date=1985-03-03&time=10:10&lat=40&lon=-83&tz=America/New_York')).body.meta.castAt;
      await new Promise((res2) => setTimeout(res2, 25));
      const c2 = (await j('/api/cast?date=1985-03-03&time=10:10&lat=40&lon=-83&tz=America/New_York&fresh=1')).body.meta.castAt;
      const c3 = (await j('/api/cast?date=1985-03-03&time=10:10&lat=40&lon=-83&tz=America/New_York')).body.meta.castAt;
      ok(c2 !== c1, 'api: fresh=1 recasts (castAt moves)');
      ok(c3 === c2, 'api: without fresh the daily cache serves');
      // cleanup
      await j('/api/profiles/tag-test-qa', { method: 'DELETE' });
      const cats = (await j('/api/categories')).body.filter((c) => c.key !== 'qa-section');
      await j('/api/categories', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cats) });
      // Deletes are recoverable now, which means the suite's own fixtures pile
      // up in data/trash and data/history on every run. Sweep only the QA slugs.
      for (const dir of ['data/trash', 'data/history']) {
        const full = join(ROOT_DIR, dir);
        if (!existsSync(full)) continue;
        for (const f of readdirSync(full)) {
          if (/^(test-person-qa|tag-test-qa|gender-test-qa|zz-durability-qa|recover-qa|traversal-qa|zz-import-geocode)--/.test(f)) {
            rmSync(join(full, f));
          }
        }
      }
      const saves = join(ROOT_DIR, 'data/history/journal-saves.json'), others = JSON.parse(readFileSync(saves, 'utf8')).filter(([mark]) => !mark.startsWith('qa-'));
      if (others.length) writeFileSync(saves, JSON.stringify(others)); else rmSync(saves);
    } catch (e) {
      ok(false, `api suite crashed: ${e.message}`);
    }
    done();
  }, 900);
});

// ————— report —————
console.log(`\n${pass} passed, ${fail} failed`);
if (failures.length) {
  console.log('failures:');
  for (const f of failures) console.log('  ✗', f);
  process.exit(1);
}
