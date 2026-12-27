// ============================================================
// "Closest to": how near a phrase is to a theme, read from Wiktionary's definitions.
//
// scripts/build-dictionary.mjs gives each word in the word list the stems of its first
// definitions (data/dictionary/theme-index.txt, a line per word, numbers into
// theme-stems.txt). A theme's own stems count in full, the stems of the theme words'
// definitions at half, and words whose definitions use the theme at a quarter; an entry
// scores for each of them in its own words (double) and in its definitions, rarer stems
// counting more. Pure functions: the build script and the search share them, so a change
// here means building the files again.
// ============================================================
const STOP = new Set(`
a about above according act action acts after again against all almost also although always am among an and another any
anything are around as at be became because become becomes been before being below between both but by can cannot certain
characteristic characterized common commonly could did do does doing done during each either especially etc even ever
every few for form forms from further generally given had has have having he her here herself him himself his how however
i if in including into is it its itself just kind kinds less like made make makes many may more most much must my no nor
not now of off often on once one ones only onto or other others otherwise our out over own part particular particularly
pertaining per person persons plural quality rather related relating same several shall she should similar so some
someone something sometimes somewhat state such than that the their them themselves then there these they thing things
this those though through thus to too type types under until up upon us use used uses using usually various very was way
ways we well were what when where whether which while who whom whose why will with within without would yet you your
alternative archaic dated informal obsolete rare slang spelling synonym variant abbreviation participle tense singular
present past simple third indicative comparative superlative
`.trim().split(/\s+/));

/** A light stemmer: plurals, -ing, -ed, -ly, -ness, -ment, -ity, -ous, -ic/-al, a final e */
export function stem(w) {
  let s = w;
  if (s.length > 4 && s.endsWith('ies')) s = `${s.slice(0, -3)}y`;
  else if (s.length > 4 && /(?:ss|sh|ch|x|z)es$/.test(s)) s = s.slice(0, -2);
  else if (s.length > 3 && s.endsWith('s') && !/(?:ss|us|is)$/.test(s)) s = s.slice(0, -1);
  if (s.length > 5 && s.endsWith('ing')) s = s.slice(0, -3);
  else if (s.length > 4 && s.endsWith('ed')) s = s.slice(0, -2);
  if (/([b-df-hj-km-np-rtv-z])\1$/.test(s) && !/(?:ll|ss|zz)$/.test(s) && (w.endsWith('ing') || w.endsWith('ed'))) s = s.slice(0, -1);
  if (s.length > 5) s = s.replace(/(?:ically|ally|ly)$/, '');
  if (s.length > 6) s = s.replace(/(?:ness|ment|ity|ous)$/, '');
  if (s.length > 5) s = s.replace(/(?:ical|ic|al)$/, '');
  if (s.length > 3 && s.endsWith('y') && !w.endsWith('y')) s = `${s.slice(0, -1)}i`;
  if (s.length > 3 && s.endsWith('e')) s = s.slice(0, -1);
  return s;
}

/** The words worth matching on: lower case, accents dropped, three letters or more, no small words */
export function contentWords(text) {
  return String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/)
    .filter((t) => t.length >= 3 && !STOP.has(t));
}

/** The different stems of a text, in order */
export const stemsOf = (text) => [...new Set(contentWords(text).map(stem))];

/** Read the two files: per word, its definition stems as one flat list with where each word's starts */
export function readThemeFiles(stemsText, indexText, wordCount) {
  const stems = stemsText.split('\n');
  if (stems.at(-1) === '') stems.pop();
  const lines = indexText.split('\n');
  if (lines.at(-1) === '') lines.pop();
  if (lines.length !== wordCount) return null;
  const off = new Uint32Array(lines.length + 1);
  const flat = [];
  const df = new Uint32Array(stems.length);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]) for (const x of lines[i].split(' ')) { const id = parseInt(x, 36); flat.push(id); df[id]++; }
    off[i + 1] = flat.length;
  }
  return { stems, idOf: new Map(stems.map((s, i) => [s, i])), flat: Uint32Array.from(flat), off, df, n: lines.length };
}

const indexIn = (words, w) => {
  const W = words.lower;
  let lo = 0, hi = W.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (W[mid] < w) lo = mid + 1; else hi = mid; }
  return W[lo] === w ? lo : -1;
};

/**
 * A scorer for one theme: (entry text, its line in the word list or -1) → how close, 0 when
 * nothing matches. Null when the theme has no words worth matching.
 */
export function closenessTo(theme, T, words) {
  const idf = (s) => { const id = T.idOf.get(s); return Math.log(T.n / Math.max(1, id === undefined ? 1 : T.df[id])); };
  const defs = (k) => T.flat.subarray(T.off[k], T.off[k + 1]);
  const want = new Map();
  const add = (s, w) => { if ((want.get(s) ?? 0) < w) want.set(s, w); };
  for (const t of contentWords(theme)) {
    const st = stem(t);
    add(st, 1);
    // what the theme word itself means, at half weight ("drinks" → drink → beverage, alcoholic)
    for (const k of new Set([indexIn(words, t), indexIn(words, st)])) if (k >= 0) for (const id of defs(k)) add(T.stems[id], 0.5);
  }
  if (!want.size) return null;
  // the other way round, at a quarter: words whose definitions use the theme's own stems
  // ("death" → fatal, mortal, lethal), unless a stem is in so many definitions it says little
  const ids = new Set([...want].filter(([s, w]) => w === 1 && T.idOf.has(s) && T.df[T.idOf.get(s)] <= 3000).map(([s]) => T.idOf.get(s)));
  if (ids.size) {
    for (let k = 0; k < T.n; k++) {
      for (let j = T.off[k]; j < T.off[k + 1]; j++) {
        if (!ids.has(T.flat[j])) continue;
        if (!words.lower[k].includes(' ')) add(stem(words.lower[k]), 0.25);
        break;
      }
    }
  }
  const weight = new Map([...want].map(([s, w]) => [s, w * idf(s)]));
  return (text, at = -1) => {
    const own = contentWords(text);
    let score = 0;
    const seen = new Set();
    for (const t of own) { const st = stem(t); if (!seen.has(st)) { seen.add(st); score += 2 * (weight.get(st) ?? 0); } }
    const lines = at >= 0 ? [at] : own.map((t) => indexIn(words, t)).filter((k) => k >= 0);
    let fromDefs = 0, nDefs = 0;
    for (const k of lines) for (const id of defs(k)) {
      const s = T.stems[id];
      if (seen.has(s)) continue;
      seen.add(s); nDefs++;
      fromDefs += weight.get(s) ?? 0;
    }
    return score + fromDefs / Math.sqrt(1 + nDefs / 4);
  };
}
