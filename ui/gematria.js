// ============================================================
// Gematria — the cipher engine behind the Calculator page.
//
// Every cipher's rule, the per-word values, plexenomy, the numogram zones, what
// a typed search line asks for, letter charts and number facts. Pure functions,
// no DOM: the page and the server (lib/gematria) both import this file, and
// test/calculator.mjs checks it against test/fixtures/ciphers.json, worked out
// by a second program written from the same rules (scripts/cipher-fixture.py).
// ============================================================

const DIGITS = '0123456789';
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
// AQ counts 0 to 9, then a = 10 up to z = 35
const AQ_ORDER = DIGITS + LETTERS;
// Numeric QWERTY counts the keyboard's rows: 1 = 0 up to 0 = 9, then q = 10 up to m = 35
const NQ_ORDER = '1234567890qwertyuiopasdfghjklzxcvbnm';
// QWERTY counts the letter rows only: q = 1 up to m = 26
const QWERTY_ORDER = 'qwertyuiopasdfghjklzxcvbnm';

const keyOf = (order, value) => new Map([...order].map((ch, i) => [ch, value(i)]));

function firstPrimes(count) {
  const found = [];
  for (let n = 2; found.length < count; n++) if (found.every((p) => n % p !== 0)) found.push(n);
  return found;
}
const divisors = (n) => Array.from({ length: n }, (_, i) => i + 1).filter((d) => n % d === 0);

const PRIMES = firstPrimes(35);
const SYNX_DIVISORS = divisors(1260);   // 36 divisors, one per AQ place
const DIVISORS_1296 = divisors(1296);   // 25 divisors, for b to z
const DIVISORS_5184 = divisors(5184);   // 35 divisors, for 1 to z

const square = (i) => i * i;
const triangle = (i) => (i * (i + 1)) / 2;
const prime = (i) => (i === 0 ? 1 : PRIMES[i - 1]);   // place 0 counts 1, then the primes

const AQ = keyOf(AQ_ORDER, (i) => i);
const AQ_PRIMES = keyOf(AQ_ORDER, prime);
const AQ_SQUARES = keyOf(AQ_ORDER, square);
const AQ_TRIGONAL = keyOf(AQ_ORDER, triangle);
const NQ = keyOf(NQ_ORDER, (i) => i);
const NQ_PRIMES = keyOf(NQ_ORDER, prime);
const NQ_SQUARES = keyOf(NQ_ORDER, square);
const NQ_TRIGONAL = keyOf(NQ_ORDER, triangle);
const QWERTY = keyOf(QWERTY_ORDER, (i) => i + 1);
const ORDINAL = keyOf(LETTERS, (i) => i + 1);
const SATANIC = keyOf(LETTERS, (i) => i + 36);
// a to i count 1 to 9, j to r count 10 to 90, s to z count 100 to 800
const STANDARD = keyOf(LETTERS, (i) => ((i % 9) + 1) * 10 ** Math.floor(i / 9));
const REDUCTION = keyOf(LETTERS, (i) => (i % 9) + 1);
// Synx gives each AQ place a divisor of 1260, in order
const SYNX = keyOf(AQ_ORDER, (i) => SYNX_DIVISORS[i]);
// Standard minus AQ, letter by letter (always a multiple of 9). Digits count nothing.
const ATLANTEAN = keyOf(LETTERS, (i) => STANDARD.get(LETTERS[i]) - (i + 10));
// digits keep their face value, a counts 0, b to z take the divisors of 1296 in order
const DIV_1296 = keyOf(AQ_ORDER, (i) => (i < 10 ? i : i === 10 ? 0 : DIVISORS_1296[i - 11]));
// 0 counts 0, then 1 to z take the divisors of 5184 in order
const DIV_5184 = keyOf(AQ_ORDER, (i) => (i === 0 ? 0 : DIVISORS_5184[i - 1]));

// XenoCurrent's ring of 54 digits: start with 1 and keep doubling; at each
// step take the whole-number quotient by nine and its digital root, writing
// zero as nine. Worked modulo 81 so the doubling never overflows.
const RING = [];
for (let step = 0, power = 1; step < 54; step++, power = (power * 2) % 81) {
  const root = (power - (power % 9)) / 9;
  RING.push(root === 0 ? 9 : root);
}

// letters that are no plain letter plus a mark, so taking the marks off doesn't reach them
const SPELLED = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ħ: 'h', ŋ: 'n', ĸ: 'k', ı: 'i' };
/** Lower case, with every accented letter as its plain one: ș counts as s, é as e, ø as o; ﬁ drawn as one sign is f and i, and a wide Ａ an a */
export function plain(text) {
  const t = text.toLowerCase();
  if (!/[^\x00-\x7f]/.test(t)) return t;   // most of the word list: nothing to do
  return t.replace(/[\ufb00-\ufb06\uff01-\uff5e]/g, (ch) => ch.normalize('NFKC')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ßæœøłđðþħŋĸı]/g, (ch) => SPELLED[ch]);
}
// three ciphers leave out a note in square brackets
const withoutBrackets = (text) => plain(text.replace(/\[.+\]/g, ''));

function sum(text, key) {
  let total = 0;
  for (const ch of text) total += key.get(ch) ?? 0;
  return total;
}

// XenoCurrent: two neighboring characters read as one base-36 number point to
// a digit on the ring; move one character along and add the next pair's digit.
// One character points to the ring by itself. XCA first folds the phrase in from
// its ends: first, last, second, next to last, and so on until they meet.
const placesOf = (text) => {
  const places = [];
  for (const ch of plain(text)) if (AQ.has(ch)) places.push(AQ.get(ch));
  return places;
};
const pair = (a, b) => RING[(36 * a + b) % 54];
function inOrder(places, from, to) {
  let total = 0;
  for (let i = from + 1; i < to; i++) total += pair(places[i - 1], places[i]);
  return total;
}
function folded(places, from, to) {
  let total = 0;
  for (let a = from, b = to - 1; a < b; a++, b--) {
    total += pair(places[a], places[b]);
    if (a + 1 < b) total += pair(places[b], places[a + 1]);
  }
  return total;
}
function xenoCurrent(text, antipodal) {
  const places = placesOf(text);
  if (places.length < 2) return places.length ? RING[places[0]] : 0;
  return (antipodal ? folded : inOrder)(places, 0, places.length);
}
/**
 * XC or XCA of a phrase with an ending after it, for one ending after another: (ending) => its value. Only the pairs the
 * ending has a part in are counted again, so a long phrase takes no longer than a short one.
 */
export function xenoWith(phrase, key) {
  const p = placesOf(phrase), m = p.length, own = inOrder(p, 0, m), left = [];   // left[n]: the fold of what n letters of ending don't reach
  return (ending) => {
    const e = placesOf(ending), n = e.length, met = Math.min(m, n);
    if (!met) return m ? xenoCurrent(phrase, key === 'xca') : xenoCurrent(ending, key === 'xca');
    if (key === 'xc') return own + pair(p[m - 1], e[0]) + inOrder(e, 0, n);
    let total = 0;
    for (let j = 0; j < met; j++) {
      total += pair(p[j], e[n - 1 - j]);
      if (j + 1 < met) total += pair(e[n - 1 - j], p[j + 1]);
    }
    if (m > n) total += pair(e[0], p[n]) + (left[n] ??= folded(p, n, m));
    if (n > m) total += pair(e[n - m], e[0]) + folded(e, 0, n - m);
    return total;
  };
}

const aq = (t) => sum(plain(t), AQ);
const synx = (t) => sum(plain(t), SYNX);

// `key` is the short name (API, storage), `label` the tile's, `name` the full
// one. `additive`: a phrase's value is the sum of its words' values, which Find
// completions uses to narrow the candidates before it counts each finished phrase.
const DEFS = [
  // row 1
  { key: 'aq', name: 'Alphanumeric Qabbala', label: 'AQ', family: 'Alphabet & keyboard', count: aq },
  { key: 'ordinal', name: 'Ordinal', label: 'Ordinal', family: 'English alphabet', count: (t) => sum(plain(t), ORDINAL) },
  { key: 'aq-primes', name: 'AQ Primes', label: 'AQ Primes', family: 'Prime sequences', count: (t) => sum(plain(t), AQ_PRIMES) },
  { key: 'aq-trigonal', name: 'AQ Trigonal', label: 'AQ Trigonal', family: 'Squares & triangles', count: (t) => sum(plain(t), AQ_TRIGONAL) },
  { key: 'aq-squares', name: 'AQ Squares', label: 'AQ Squares', family: 'Squares & triangles', count: (t) => sum(plain(t), AQ_SQUARES) },
  // row 2
  { key: 'nq', name: 'Numeric QWERTY', label: 'NQ', family: 'Alphabet & keyboard', count: (t) => sum(plain(t), NQ) },
  { key: 'qwerty', name: 'QWERTY', label: 'QWERTY', family: 'Alphabet & keyboard', count: (t) => sum(plain(t), QWERTY) },
  { key: 'nq-primes', name: 'NQ Primes', label: 'NQ Primes', family: 'Prime sequences', count: (t) => sum(plain(t), NQ_PRIMES) },
  { key: 'nq-squares', name: 'NQ Squares', label: 'NQ Squares', family: 'Squares & triangles', count: (t) => sum(plain(t), NQ_SQUARES) },
  { key: 'nq-trigonal', name: 'NQ Trigonal', label: 'NQ Trigonal', family: 'Squares & triangles', count: (t) => sum(plain(t), NQ_TRIGONAL) },
  // row 3
  { key: 'synx', name: 'Synx', label: 'Synx', family: 'Divisor systems', count: synx },
  { key: 'unun', name: 'Unun', label: 'Unun +', family: 'Unun & Vaxen', count: (t) => aq(t) + synx(t) },
  { key: 'vaxen', name: 'Vaxen', label: 'Vaxen −', family: 'Unun & Vaxen', count: (t) => synx(t) - aq(t) },
  { key: 'ba-denovated', name: 'Based Atlanteanism divided by nine', label: 'BA Denovated', family: 'Based Atlanteanism', count: (t) => sum(plain(t), ATLANTEAN) / 9 },
  { key: 'satanic', name: 'Satanic', label: 'Satanic', family: 'English alphabet', count: (t) => sum(plain(t), SATANIC) },
  // row 4
  { key: 'standard', name: 'Standard', label: 'Standard', family: 'English alphabet', count: (t) => sum(plain(t), STANDARD) },
  { key: 'reduction', name: 'Reduction', label: 'Reduction', family: 'English alphabet', count: (t) => sum(plain(t), REDUCTION) },
  { key: 'based-atlanteanism', name: 'Based Atlanteanism', label: 'Based Atlanteanism', family: 'Based Atlanteanism', skipsBrackets: true, count: (t) => sum(withoutBrackets(t), ATLANTEAN) },
  { key: 'div-1296', name: 'Divisors of 1296', label: 'Divisors of 1296', family: 'Divisor systems', skipsBrackets: true, count: (t) => sum(withoutBrackets(t), DIV_1296) },
  { key: 'div-5184', name: 'Divisors of 5184', label: 'Divisors of 5184', family: 'Divisor systems', skipsBrackets: true, count: (t) => sum(withoutBrackets(t), DIV_5184) },
  // row 5
  { key: 'xc', name: 'XenoCurrent', label: 'XC', family: 'XenoCurrent', additive: false, count: (t) => xenoCurrent(t, false) },
  { key: 'xca', name: 'XenoCurrent antipodal', label: 'XCA', family: 'XenoCurrent', additive: false, count: (t) => xenoCurrent(t, true) },
];

/** The 22 ciphers in grid order: { key, name, label, family, additive, skipsBrackets } */
export const CIPHERS = DEFS.map(({ key, name, label, family, additive = true, skipsBrackets = false }) =>
  ({ key, name, label, family, additive, skipsBrackets }));
const BY_KEY = new Map(DEFS.map((d) => [d.key, d]));

// "AQ", "aq", "Alphanumeric Qabbala", "nq primes", "Vaxen -", "div 1296" all find their cipher
const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const BY_NAME = new Map(CIPHERS.flatMap((c) => [c.key, c.label, c.name].map((n) => [squash(n), c])));

/** The cipher a key, a tile's label or a full name names, or null */
export const cipherOf = (name) => BY_NAME.get(squash(name)) ?? null;

/** One cipher's value for a phrase */
export function valueOf(text, key) {
  const d = BY_KEY.get(key);
  if (!d) throw new Error(`unknown cipher '${key}'`);
  return d.count(String(text ?? ''));
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** Every cipher's value for a phrase, with its letter and word counts */
export function calculate(text) {
  const t = String(text ?? '');
  const values = {};
  for (const d of DEFS) values[d.key] = d.count(t);
  const trimmed = t.trim();
  return {
    text: t,
    letters: Array.from(t).filter((ch) => LETTER_OR_DIGIT.test(ch)).length,
    words: trimmed ? trimmed.split(/\s+/).length : 0,
    values,
  };
}

/** Each word's value in one cipher (AQ unless another is named) */
export function wordValues(text, key = 'aq') {
  const trimmed = String(text ?? '').trim();
  return trimmed ? trimmed.split(/\s+/).map((word) => ({ word, value: valueOf(word, key) })) : [];
}

/** Digit sums down to one digit: 339 → 15 → 6. The numogram's zone is the last. */
export function digitChain(n) {
  let v = Math.abs(Math.trunc(Number(n) || 0));
  const chain = [v];
  while (v > 9) {
    v = String(v).split('').reduce((s, d) => s + Number(d), 0);
    chain.push(v);
  }
  return chain;
}

// ————— the numogram's ten zones, briefly —————
//   region   Plex (0, 9), Warp (3, 6), Torque (the rest)
//   syzygy   the zone and its twin, which add up to nine, larger first, and their demon
//   current  named by the syzygy's difference: 1 Sink, 3 Warp, 5 Hold, 7 Surge, 9 Plex
//   gate     Gt- and the sum 0 + 1 + … up to the zone
const DEMON = { '9::0': 'Uttunul', '8::1': 'Murrumur', '7::2': 'Oddubb', '6::3': 'Djynxx', '5::4': 'Katak' };
const CURRENT = { 1: 'Sink', 3: 'Warp', 5: 'Hold', 7: 'Surge', 9: 'Plex' };
export const ZONES = Array.from({ length: 10 }, (_, zone) => {
  const twin = 9 - zone;
  const syzygy = `${Math.max(zone, twin)}::${Math.min(zone, twin)}`;
  return {
    zone,
    region: zone === 0 || zone === 9 ? 'Plex' : zone === 3 || zone === 6 ? 'Warp' : 'Torque',
    syzygy,
    demon: DEMON[syzygy],
    current: CURRENT[Math.abs(zone - twin)],
    gate: `Gt-${String(triangle(zone)).padStart(2, '0')}`,
  };
});

/** 111, 2222, 99999: three or more of one digit, the values that light up by themselves */
export const isRepdigit = (n) => Number.isInteger(n) && /^(\d)\1{2,}$/.test(String(Math.abs(n)));

// ————— plexenomy —————
// A number written through its prime factors, largest first: 0 is the prime
// 2, and (x) is the x-th prime, with x written the same way. So
// 980 = 7·7·5·2·2 = (00)(00)((0))00. A prime above five million stays as [p].
const SIEVE_CAP = 5000000;
let primes = [];
let sieved = 0;
function sieveTo(limit) {
  const size = Math.min(SIEVE_CAP, Math.max(limit, sieved * 2, 1000));
  const composite = new Uint8Array(size + 1);
  primes = [];
  for (let n = 2; n <= size; n++) {
    if (composite[n]) continue;
    primes.push(n);
    for (let m = n * n; m <= size; m += n) composite[m] = 1;
  }
  sieved = size;
}
function primeIndex(p) {
  if (p > SIEVE_CAP) return undefined;
  if (p > sieved) sieveTo(p);
  let lo = 0, hi = primes.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (primes[mid] === p) return mid + 1;
    if (primes[mid] < p) lo = mid + 1; else hi = mid - 1;
  }
  return undefined;
}
/** A number's prime factors, [[prime, power], …], smallest first */
function factorsOf(n) {
  const factors = [];
  let rest = n;
  for (let d = 2; d * d <= rest; d++) {
    if (rest % d) continue;
    let power = 0;
    while (rest % d === 0) { rest /= d; power++; }
    factors.push([d, power]);
  }
  if (rest > 1) factors.push([rest, 1]);
  return factors;
}
export function plexenomy(n) {
  if (n < 2) return String(n);
  return factorsOf(n).reverse().map(([p, power]) => {
    const i = p === 2 ? 0 : primeIndex(p);
    return (p === 2 ? '0' : i === undefined ? `[${p}]` : `(${plexenomy(i)})`).repeat(power);
  }).join('');
}

// ————— the search box: what a typed line asks for —————
/**
 * What a typed line asks the search for:
 *   text      words that start with it, and your own sources with it in them
 *   values    phrases worth these numbers: 93, 57 goes along the tiles from the first one, AQ=93 names its cipher
 *   complete  endings that take the phrase to the targets on the page ([{ key, value }], '' = not set); they come before anything typed
 *   null      nothing to look for; with error, `description` says what to put right
 */
export function readSearch(input, { targets = [] } = {}) {
  const query = input.trim();
  const cannot = (description) => ({ mode: null, error: true, description });
  const unknown = (name) => cannot(`There’s no cipher called “${name}” here.`);
  if (!query) return { mode: null, description: 'Type a word, a phrase or a number first.' };

  const goals = [];
  for (const { key: named, value } of targets) {
    if (!String(value ?? '').trim()) continue;
    const cipher = cipherOf(named), target = whole(value);
    if (!cipher) return unknown(named);
    const { key, label } = cipher, has = valueOf(query, key);
    if (target === null) return cannot(`The ${label} target has to be a whole number.`);
    if (goals.some((g) => g.key === key)) return cannot(`There are two ${label} targets. Keep one of them.`);
    if (target <= has && onlyAdds(cipher)) return cannot(`${label} is at ${commas(has)} already, and an ending can only add to it.`);
    goals.push({ key, label, target, needed: target - has });
  }
  const skip = goals.filter((g) => cipherOf(g.key).skipsBrackets).map((g) => g.label);   // an ending can't be counted on when part of the phrase isn't
  if (skip.length && /[[\]]/.test(query)) return cannot(`${skip.join(' and ')} ${skip.length > 1 ? 'leave' : 'leaves'} out anything in [square brackets]. Take that part out first.`);
  if (goals.length) return { mode: 'complete', query, goals, description: `To reach ${goals.map((g) => `${g.label} ${commas(g.target)}, add ${commas(g.needed)}`).join(' · ')}` };

  const byName = query.includes('=');
  if (!byName && /[^-\d\s,*]/.test(query)) return { mode: 'text', query, description: `Words starting with “${query}”, and your saved phrases, people, books and notes containing it` };

  // one piece per cipher: the one it names, or the next tile's. A comma can also be part of a number, as the tiles write
  // it: AQ=5,637, or 5,637 alone (as a list it could never match, because Ordinal is always below AQ)
  const pieces = query.replace(byName ? /=\s*-?\d{1,3}(?:,\d{3})+(?!\d)/g : /^\d{1,2},\d{3}$/, (n) => n.replaceAll(',', '')).split(/[,;]/);
  if (!byName && pieces.length > CIPHERS.length) return cannot(`That’s ${pieces.length} numbers, and there are ${CIPHERS.length} ciphers.`);
  const seen = new Set(), conditions = [];
  for (const [i, piece] of pieces.entries()) {
    const cut = piece.indexOf('='), name = piece.slice(0, Math.max(cut, 0)).trim(), typed = piece.slice(cut + 1).trim();
    if (byName && !name) return cannot('Put a cipher before each = and its number after it, like AQ=333, NQ=999.');
    const cipher = byName ? cipherOf(name) : CIPHERS[i];
    if (!cipher) return unknown(name);
    const { key, label } = cipher, value = whole(typed);
    if (seen.has(key)) return cannot(`${label} is in there twice. Keep one of them.`);
    seen.add(key);
    if (typed === '*') continue;   // any value will do
    if (value === null) return cannot(`${label} needs a whole number${byName ? ' after the =' : ', or * to leave it open'}.`);
    conditions.push({ key, label, value });
  }
  if (!conditions.length) return cannot('Every cipher is left open. Put a number in for one of them.');
  return { mode: 'values', query, conditions, description: `Looking for ${conditions.map((c) => `${c.label} ${commas(c.value)}`).join(' · ')}${byName ? '' : ', in the order of the tiles'}` };
}
const commas = (n) => n.toLocaleString('en-US');
// no character takes anything away, as some do in Vaxen and Based Atlanteanism
const onlyAdds = ({ key, additive }) => additive && Array.from(AQ_ORDER).every((ch) => valueOf(ch, key) >= 0);
/** A whole number as people type it (5637, 5,637 or -12), or null */
export const whole = (v) => {
  const t = String(v ?? '').trim(), n = /^-?(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(t) ? Number(t.replaceAll(',', '')) : NaN;
  return Number.isSafeInteger(n) ? n : null;
};

// ————— learning aids: a cipher's letter chart, a number's facts —————
// The rows each chart is shown in, so the cipher's pattern can be seen: the AQ
// places (0–9, then a–z), the keyboard for the QWERTY ciphers, else a–z.
const CHART_ROWS = {
  places: [DIGITS, 'abcdefghijklm', 'nopqrstuvwxyz'],
  keyboard: ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  qwerty: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  letters: ['abcdefghijklm', 'nopqrstuvwxyz'],
};
const CHART_OF = {
  aq: 'places', 'aq-primes': 'places', 'aq-trigonal': 'places', 'aq-squares': 'places', synx: 'places', unun: 'places',
  vaxen: 'places', 'div-1296': 'places', 'div-5184': 'places',
  nq: 'keyboard', 'nq-primes': 'keyboard', 'nq-squares': 'keyboard', 'nq-trigonal': 'keyboard', qwerty: 'qwerty',
};
/**
 * What each letter (and digit) is worth in one cipher, in rows that show its
 * pattern: [[{ ch, value }]]. Null for XC and XCA, which read letters in pairs.
 */
export function letterChart(key) {
  const d = BY_KEY.get(key);
  if (!d || d.additive === false) return null;
  return CHART_ROWS[CHART_OF[d.key] ?? 'letters'].map((row) => Array.from(row, (ch) => ({ ch, value: d.count(ch) })));
}

/**
 * Plain facts about a whole number: its prime factors ([prime, power], smallest
 * first), whether it is prime and which one (73 is the 21st), a square (its
 * root) or triangular (1 + 2 + … + k: its k), and its digit sums. A number
 * below zero is read by its size.
 */
export function numberFacts(n) {
  const size = Math.abs(Math.trunc(Number(n) || 0));
  const factors = size ? factorsOf(size) : [];
  const prime = factors.length === 1 && factors[0][1] === 1;
  const root = Math.round(Math.sqrt(size));
  const k = Math.round((Math.sqrt(8 * size + 1) - 1) / 2);
  return {
    size, factors, prime,
    nthPrime: prime ? primeIndex(size) ?? null : null,
    square: size > 0 && root * root === size ? root : 0,
    triangular: size > 0 && (k * (k + 1)) / 2 === size ? k : 0,
    digits: digitChain(size),
  };
}
