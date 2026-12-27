// Builds the Sky page's star catalog (ui/sky/*.json) from the d3-celestial
// data files: github.com/ofrohn/d3-celestial, BSD-3-Clause, © 2015 Olaf
// Frohn (the license travels along as ui/sky/LICENSE-d3-celestial.txt).
//
//   node scripts/build-sky-data.mjs <folder>
//
// <folder> holds stars.6.json, constellations.lines.json, constellations.json,
// starnames.json, mw.json and LICENSE as downloaded from the project's data/
// folder. Run once; the page reads only what this writes:
//   stars.json      [hip, ra, dec, mag, b−v], brightest first (J2000, to magnitude 6)
//   lines.json      the constellation figures, as flat ra,dec runs
//   names.json      constellation names and label points, star names and
//                   designations, the 27 nakshatra junction stars (yogataras)
//   milkyway.json   the Milky Way as a 1° brightness grid in galactic
//                   coordinates (the five d3-celestial contours, stacked)
// Positions are J2000 without proper motion: over the app's 1800–2399 range
// the fastest bright stars drift a few arcminutes, too little to see here.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as A from 'astronomy-engine';

const src = process.argv[2];
if (!src) { console.error('usage: node scripts/build-sky-data.mjs <folder with the d3-celestial files>'); process.exit(1); }
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'ui', 'sky');
mkdirSync(out, { recursive: true });
const read = (f) => JSON.parse(readFileSync(join(src, f), 'utf8'));
const ra360 = (lon) => (lon < 0 ? lon + 360 : lon);   // d3-celestial keeps RA in −180…180
const r = (x, d) => Number(x.toFixed(d));
const SOURCE = 'Star data: d3-celestial (BSD-3-Clause, © 2015 Olaf Frohn), from the Hipparcos catalog.';

// ————— stars —————
const starsIn = read('stars.6.json').features;
const stars = starsIn
  .map((f) => {
    const bv = Number.parseFloat(f.properties.bv);
    return [f.id, r(ra360(f.geometry.coordinates[0]), 4), r(f.geometry.coordinates[1], 4), r(f.properties.mag, 2), Number.isFinite(bv) ? r(bv, 3) : null];
  })
  .sort((a, b) => a[3] - b[3]);
const inCatalog = new Set(stars.map((s) => s[0]));
const limit = Math.max(...stars.map((s) => s[3]));

// ————— constellation figures —————
const lines = {};
for (const f of read('constellations.lines.json').features) {
  // Serpens comes in two halves under one name: keep both
  (lines[f.id] ??= []).push(...f.geometry.coordinates.map((run) => run.flatMap(([lon, lat]) => [r(ra360(lon), 3), r(lat, 3)])));
}

// ————— names —————
const constellations = read('constellations.json').features
  .map((f) => [f.id, f.properties.name, r(ra360(f.geometry.coordinates[0]), 2), r(f.geometry.coordinates[1], 2)]);
const starnames = read('starnames.json');
const names = {};
for (const [hip, v] of Object.entries(starnames)) {
  if (!inCatalog.has(Number(hip))) continue;
  const desig = v.bayer ? `${v.bayer} ${v.c}` : v.flam ? `${v.flam} ${v.c}` : '';
  if (v.name || desig) names[hip] = [v.name ?? '', desig];
}
// the junction stars, as the commonly cited list has them (Surya Siddhanta as
// identified by Burgess and later writers; a few are read differently elsewhere)
const YOGATARA = [
  ['Ashwini', 'β', '', 'Ari'], ['Bharani', '', '41', 'Ari'], ['Krittika', 'η', '', 'Tau'], ['Rohini', 'α', '', 'Tau'],
  ['Mrigashira', 'λ', '', 'Ori'], ['Ardra', 'α', '', 'Ori'], ['Punarvasu', 'β', '', 'Gem'], ['Pushya', 'δ', '', 'Cnc'],
  ['Ashlesha', 'ε', '', 'Hya'], ['Magha', 'α', '', 'Leo'], ['Purva Phalguni', 'δ', '', 'Leo'], ['Uttara Phalguni', 'β', '', 'Leo'],
  ['Hasta', 'δ', '', 'Crv'], ['Chitra', 'α', '', 'Vir'], ['Swati', 'α', '', 'Boo'], ['Vishakha', 'ι', '', 'Lib'],
  ['Anuradha', 'δ', '', 'Sco'], ['Jyeshtha', 'α', '', 'Sco'], ['Mula', 'λ', '', 'Sco'], ['Purva Ashadha', 'δ', '', 'Sgr'],
  ['Uttara Ashadha', 'σ', '', 'Sgr'], ['Shravana', 'α', '', 'Aql'], ['Dhanishta', 'β', '', 'Del'], ['Shatabhisha', 'λ', '', 'Aqr'],
  ['Purva Bhadrapada', 'α', '', 'Peg'], ['Uttara Bhadrapada', 'γ', '', 'Peg'], ['Revati', 'ζ', '', 'Psc'],
];
const yogatara = {};
for (const [nak, bayer, flam, con] of YOGATARA) {
  const hits = Object.entries(starnames).filter(([hip, v]) => inCatalog.has(Number(hip)) && v.c === con
    && (bayer ? v.bayer === bayer : v.flam === flam));
  if (hits.length !== 1) throw new Error(`yogatara of ${nak} (${bayer || flam} ${con}): ${hits.length} matches`);
  yogatara[nak] = Number(hits[0][0]);
}

// ————— the Milky Way: five contours → one brightness grid —————
// Each contour is a set of rings on the sphere (some cross RA 0h). Turned to
// galactic coordinates the band lies along b = 0 and neither galactic pole is
// inside it, so a cell is inside a contour when a line down its meridian from
// the north galactic pole crosses the contour an odd number of times.
const eqjGal = A.Rotation_EQJ_GAL().rot;
const toGal = (raDeg, decDeg) => {
  const a = raDeg * Math.PI / 180, d = decDeg * Math.PI / 180;
  const x = Math.cos(d) * Math.cos(a), y = Math.cos(d) * Math.sin(a), z = Math.sin(d);
  const gx = eqjGal[0][0] * x + eqjGal[1][0] * y + eqjGal[2][0] * z;
  const gy = eqjGal[0][1] * x + eqjGal[1][1] * y + eqjGal[2][1] * z;
  const gz = eqjGal[0][2] * x + eqjGal[1][2] * y + eqjGal[2][2] * z;
  return [((Math.atan2(gy, gx) * 180 / Math.PI) + 360) % 360, Math.asin(Math.max(-1, Math.min(1, gz))) * 180 / Math.PI];
};
const wrap180 = (x) => ((x % 360) + 540) % 360 - 180;
const W = 360, H = 180, SUB = 4;                 // 1° cells, 4 × 4 samples each
const levels = read('mw.json').features.map((f) => {
  const edges = [];
  for (const poly of f.geometry.coordinates) for (const ring of poly) {
    const g = ring.map(([lon, lat]) => toGal(ra360(lon), lat));
    for (let i = 0; i < g.length; i++) {
      const p = g[i], q = g[(i + 1) % g.length];
      if (p[0] !== q[0] || p[1] !== q[1]) edges.push([p[0], p[1], wrap180(q[0] - p[0]), q[1]]);
    }
  }
  return edges;
});
const acc = new Float64Array(W * H);
for (let ci = 0; ci < W * SUB; ci++) {
  const l = (ci + 0.5) / SUB;
  for (const edges of levels) {
    const cross = [];                               // the latitudes where this meridian meets the contour
    for (const [l1, b1, d, b2] of edges) {
      const a = wrap180(l - l1);
      if ((a >= 0) !== (a >= d) && d !== 0) cross.push(b1 + (a / d) * (b2 - b1));
    }
    cross.sort((x, y) => y - x);                    // from the pole down
    let k = 0;
    for (let rj = 0; rj < H * SUB; rj++) {
      const b = 90 - (rj + 0.5) / SUB;
      while (k < cross.length && cross[k] > b) k++;
      if (k % 2) acc[Math.floor(rj / SUB) * W + Math.floor(ci / SUB)] += 1;
    }
  }
}
const grid = new Uint8Array(W * H);
const full = SUB * SUB * levels.length;
for (let i = 0; i < grid.length; i++) grid[i] = Math.round((acc[i] / full) * 255);

// ————— write —————
const write = (f, v) => { writeFileSync(join(out, f), JSON.stringify(v)); return `${f} ${(JSON.stringify(v).length / 1024).toFixed(0)} KB`; };
console.log([
  write('stars.json', { source: SOURCE, limit, stars }),
  write('lines.json', { lines }),
  write('names.json', { constellations, stars: names, yogatara }),
  write('milkyway.json', { frame: 'galactic', w: W, h: H, levels: levels.length, data: Buffer.from(grid).toString('base64') }),
].join('\n'));
copyFileSync(join(src, 'LICENSE'), join(out, 'LICENSE-d3-celestial.txt'));
console.log(`${stars.length} stars to magnitude ${limit}, ${Object.keys(lines).length} figures (${Object.values(lines).flat().length} runs), ${constellations.length} constellations, ${Object.values(names).filter((n) => n[0]).length} star names, ${Object.keys(yogatara).length} yogataras`);
