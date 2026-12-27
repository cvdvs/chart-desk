// ============================================================
// The Calculator's search: Search phrases and Find completions.
//
// Where it looks, in this order (the results keep it):
//   saved   the saved phrases (data/gematria/phrases.json)
//   names   the names of the people saved in the app
//   library the added books and notes, cut into short phrases (library.mjs).
//           One list, already in order; shelf= or book= narrow it, and each hit
//           names its book and chapter
//   words   Webster's Second, 310,631 words and short phrases (data/dictionary/)
//
// Three kinds of search (ui/gematria.js readSearch() reads the typed line):
//   text      words that start with the text; the other sources: containing it. Accents make no difference
//   values    every cipher condition met (AQ=93, NQ=62, or values in grid order)
//   complete  endings: phrase + " " + entry hits every target exactly.
//             Additive ciphers narrow the candidates to entries worth the
//             difference, XC and XCA alone by the pairs the entry has a part in
//             (xenoWith); every finished phrase is then counted in full, so
//             any edge case is checked, never assumed.
//
// Grammar and Closest to (from English Wiktionary, dict.mjs and theme.mjs):
// an entry has the parts of speech of the same entry in the word list, if it's
// there (pos=nv keeps entries that can be any of them; for completions, the
// ending's), and a theme sorts the results nearest first.
// ============================================================
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cipherOf, valueOf, plain, xenoWith } from '../../ui/gematria.js';
import { readPhrases, GEMATRIA_DIR } from './store.mjs';
import { makeDictionary, readWordList, asWord } from './dict.mjs';
import { closenessTo } from './theme.mjs';
import { makeLibrary } from './library.mjs';

export const KINDS = ['saved', 'names', 'library', 'words'];
const countWords = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);

// A list: texts with their source, and each cipher's values computed once.
function makeList(kind, name, texts, refs = []) {
  return {
    kind, name, texts, refs,
    lower: texts.map(plain),
    wc: Uint8Array.from(texts, (t) => Math.min(255, countWords(t))),
    cache: new Map(),
  };
}
function valuesOf(list, key) {
  let v = list.cache.get(key);
  if (!v) {
    v = new Int32Array(list.texts.length);   // every value is a whole number well inside 32 bits
    for (let i = 0; i < list.texts.length; i++) v[i] = valueOf(list.texts[i], key);
    list.cache.set(key, v);
  }
  return v;
}

const firstOf = (lower) => {
  const ch = lower.trimStart()[0] ?? '';
  return ch >= 'a' && ch <= 'z' ? ch : '#';
};
// pos: the list's parts of speech per entry (letters), asked for only when the search filters by them
function passes(list, i, suffixLower, { letter, words, pos }, posOfList) {
  if (letter && firstOf(suffixLower) !== letter) return false;
  if (words) {
    const n = list.wc[i];
    if (words >= 10 ? n < 10 : n !== words) return false;
  }
  if (pos) {
    const has = posOfList[i];
    if (!has) return false;
    let any = false;
    for (const p of pos) if (has.includes(p)) { any = true; break; }
    if (!any) return false;
  }
  return true;
}
// something that isn't there yet, or can't be read: not a bad request, so an agent doesn't rewrite its search
const missing = (what) => Object.assign(new Error(what), { status: 503 });
const NO_DICT = 'The dictionary’s files aren’t in data/dictionary: get them again with a fresh copy of Chart Desk.';

export function makeSearch({ listProfiles, dictDir, library = makeLibrary() } = {}) {
  let WORDS = null;
  const wordList = () => (WORDS ??= makeList('words', 'Dictionary', readWordList(dictDir)));
  // Wiktionary (dict.mjs): parts of speech for the word list, line by line, and for any other
  // entry those of the same entry in the word list; worked out per list when a search filters by them
  const dict = makeDictionary(dictDir);
  const wordsPos = () => dict.pos(wordList().texts.length);
  let wordAt = null;   // word → its line, made on the first lookup (a big library asks two million times)
  const lineOf = (w) => (wordAt ??= new Map(wordList().lower.map((x, i) => [x, i]))).get(w);
  function posOf(text) {
    const wp = wordsPos();
    const i = wp ? lineOf(asWord(text)) : undefined;
    return i === undefined ? '' : wp[i];
  }
  function posOfList(list) {
    if (list.kind === 'words') return wordsPos();
    const stamp = dict.stamp();
    if (list.posStamp !== stamp) {
      const wp = wordsPos();   // once: each call checks the files
      const at = (w) => { const i = lineOf(w); return i === undefined ? '' : wp[i]; };
      // the library's phrases are already spelled the word list's way (one space, trimmed)
      list.pos = !wp ? null : list.kind === 'library' ? list.lower.map(at) : list.texts.map((t) => at(asWord(t)));
      list.posStamp = stamp;
    }
    return list.pos;
  }

  // the saved phrases and the people are listed again when they change, and only then
  let saved = { stamp: null, list: null };
  function savedList() {
    const f = join(GEMATRIA_DIR, 'phrases.json');
    const stamp = existsSync(f) ? statSync(f).mtimeMs : 0;
    if (saved.stamp !== stamp) {
      const { phrases } = readPhrases();
      saved = { stamp, list: makeList('saved', 'Saved', phrases.map((p) => p.text), phrases.map((p) => p.id)) };
    }
    return saved.list;
  }
  let names = { stamp: null, list: null };
  function nameList() {
    const rows = listProfiles().map((p) => [p.name, p.slug]);
    const stamp = JSON.stringify(rows);
    if (names.stamp !== stamp) names = { stamp, list: makeList('names', 'People', rows.map((r) => r[0]), rows.map((r) => r[1])) };
    return names.list;
  }
  function listsFor(want, L = null) {
    return [
      ...(want.has('saved') ? [savedList()] : []),
      ...(want.has('names') ? [nameList()] : []),
      ...(want.has('library') && L ? [L.list] : []),
      ...(want.has('words') ? [wordList()] : []),
    ];
  }

  /** Every source the search can read, with its size (for the page's chips) */
  function sources() {
    const out = listsFor(new Set(KINDS)).map((l) => ({ kind: l.kind, name: l.name, size: l.texts.length }));
    const m = library.info();   // books.json only: the phrases themselves wait for a search
    const shelves = (m?.shelves ?? []).filter((s) => s.books);
    if (shelves.length) {
      out.splice(-1, 0, {   // before the dictionary
        kind: 'library', name: 'Books & notes', size: m.phrases, books: shelves.reduce((n, s) => n + s.books, 0), built: m.built, shelves,
      });
    }
    return out;
  }

  /**
   * Run a search read by readSearch(). Filters: letter ('a'–'z' or '#'),
   * words (1–9, or 10 = ten or more), pos (part-of-speech letters, dict.mjs: an
   * entry passes when it can be any of them; one the word list doesn't know never
   * does), from (kinds). theme ("Closest to", theme.mjs) sorts the results nearest
   * first. Results come 50 at a time. For completions the letter, word and grammar
   * filters and the theme read the ending. shelf or book (ids from the sources and
   * the answers) narrow the books and notes and read them alone; the answer's
   * library says how many hits each shelf has (each book of the shelf, when narrowed).
   */
  function search(plan, { letter = null, words = null, pos = null, theme = null, from = null, shelf = null, book = null, page = 0, limit = 50 } = {}) {
    if (!plan?.mode) throw new Error(`bad search: ${plan?.description ?? 'nothing to search'}`);
    if ((shelf || book) && from?.length && !from.includes('library')) throw new Error('bad from= : shelf= and book= narrow the books and notes, so from= has to be library');
    if (shelf || book) from = ['library'];
    const want = new Set(from?.length ? from : KINDS);
    // the books and notes: read when the search wants them; asked for by name, they have to be there
    let L = null, gather = null, onlyBook = null, libFound = null;
    if (want.has('library')) {
      const got = library.load();
      if (got && !got.error) L = got;
      else if (from?.includes('library')) throw missing(got?.error ?? 'No books or notes have been added yet: Books & notes is where to add them.');
    }
    if (L) {
      // a book is read with its whole shelf, so the Book list can count them all, then narrowed to it
      onlyBook = book ? library.scope(L, { book }) : null;
      gather = library.scope(L, { shelf: onlyBook ? L.shelves[L.shelfOfBook[onlyBook.book]].id : shelf });
    }
    if (pos && !wordsPos()) throw missing(NO_DICT);
    let closeness = null;
    if (theme) {
      const T = dict.theme(wordList().texts.length);
      if (!T) throw missing(NO_DICT);
      closeness = closenessTo(theme, T, wordList());
      if (!closeness) throw Object.assign(new Error('A theme needs a word of three letters or more, like “tropical drinks”.'), { status: 400 });
    }
    const hits = [];
    const bySource = [];
    const opts = { letter, words, pos: pos || null };
    for (const list of listsFor(want, L)) {
      const before = hits.length;
      const lp = pos ? posOfList(list) ?? [] : null;
      const inScope = list.kind === 'library' && gather ? gather.test : null;
      const push = (i, extra) => { if (!inScope || inScope(i)) hits.push({ list, i, ...extra }); };
      if (plan.mode === 'text') {
        const q = plain(plan.query);
        if (list.kind === 'words') {
          // sorted: jump to the first entry at or after q, read while it starts with q
          let lo = 0, hi = list.lower.length;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (list.lower[mid] < q) lo = mid + 1; else hi = mid; }
          for (let i = lo; i < list.lower.length && list.lower[i].startsWith(q); i++) if (passes(list, i, list.lower[i], opts, lp)) push(i);
        } else {
          for (let i = 0; i < list.lower.length; i++) if (list.lower[i].includes(q) && passes(list, i, list.lower[i], opts, lp)) push(i);
        }
      } else if (plan.mode === 'values') {
        const [first, ...rest] = plan.conditions;
        const v0 = valuesOf(list, first.key);
        const others = rest.map((c) => [valuesOf(list, c.key), c.value]);
        for (let i = 0; i < v0.length; i++) {
          if (v0[i] !== first.value) continue;
          if (others.every(([vs, value]) => vs[i] === value) && passes(list, i, list.lower[i], opts, lp)) push(i);
        }
      } else if (plan.mode === 'complete') {
        const lead = plan.goals.find((g) => cipherOf(g.key).additive);
        const vs = lead ? valuesOf(list, lead.key) : null, xeno = lead ? null : xenoWith(plan.query, plan.goals[0].key);
        for (let i = 0; i < list.texts.length; i++) {
          if (lead ? vs[i] !== lead.needed : xeno(list.texts[i]) !== plan.goals[0].target) continue;
          if (!passes(list, i, list.lower[i], opts, lp)) continue;
          const full = `${plan.query} ${list.texts[i]}`;
          if (plan.goals.every((g) => valueOf(full, g.key) === g.target)) push(i, { full });
        }
      }
      // the saved phrases and the names read alphabetically; the word list and the library already are
      if (list.kind === 'library') {
        const idx = [];
        for (let k = before; k < hits.length; k++) idx.push(hits[k].i);
        libFound = library.counts(L, idx);
        if (onlyBook) {   // in place: a big library's hits can run to hundreds of thousands
          let w = before;
          for (let k = before; k < hits.length; k++) if (onlyBook.test(hits[k].i)) hits[w++] = hits[k];
          hits.length = w;
        }
      } else if (list.kind !== 'words') {
        const own = hits.splice(before).sort((a, b) => a.list.lower[a.i].localeCompare(b.list.lower[b.i]));
        hits.push(...own);
      }
      bySource.push({ kind: list.kind, name: list.name, found: hits.length - before });
    }
    // Closest to a theme: the nearest first, the rest as they were (the sort keeps ties in order)
    let close = null;
    if (closeness) {
      close = new Map(hits.map((x) => [x, closeness(x.list.texts[x.i], x.list.kind === 'words' ? x.i : -1)]));
      hits.sort((a, b) => close.get(b) - close.get(a));
    }
    const wp = wordsPos();
    const start = page * limit;
    const keys = plan.mode === 'values' ? plan.conditions.map((c) => c.key) : plan.mode === 'complete' ? plan.goals.map((g) => g.key) : [];
    const results = hits.slice(start, start + limit).map((hit) => {
      const { list, i, full } = hit;
      const text = full ?? list.texts[i];
      // the entry's parts of speech (for a completion, the ending's)
      const ps = list.kind === 'words' ? wp?.[i] ?? '' : posOf(list.texts[i]);
      // a library hit: its book (the first one in the shelf or book asked for) and chapter
      const lw = list.kind === 'library' ? library.where(L, i, onlyBook ?? gather) : null;
      return {
        text,
        ...(full ? { ending: list.texts[i] } : {}),
        kind: list.kind, source: list.name,
        ...(lw ? { ref: [lw.title, lw.chapter].filter(Boolean).join(' · '), book: { id: lw.book, title: lw.title, author: lw.author, shelf: lw.shelf, kind: lw.kind, chapter: lw.chapter }, books: lw.books }
          : list.refs[i] ? { ref: list.refs[i] } : {}),
        ...(ps ? { pos: ps } : {}),
        ...(close ? { close: Math.round(close.get(hit) * 100) / 100 } : {}),
        values: Object.fromEntries(keys.map((k) => [k, valueOf(text, k)])),
      };
    });
    // per shelf; narrowed to a shelf, per book of it
    let found;
    if (L) {
      const sid = gather ? L.shelves[gather.shelf].id : null;
      found = gather ? { shelf: sid, ...(onlyBook ? { book: L.books[onlyBook.book].id } : {}), books: libFound.books.filter((b) => b.shelf === sid) } : { shelves: libFound.shelves };
    }
    return {
      mode: plan.mode, description: plan.description, ...(theme ? { theme } : {}),
      total: hits.length, page, limit, hasMore: start + limit < hits.length, bySource, ...(found ? { library: found } : {}), results,
    };
  }

  /** A word's meanings from Wiktionary, for the page's Meaning button; null without the dictionary's files */
  function meaning(word) {
    const m = dict.meaning(word);
    return m && { ...m, pos: posOf(m.word) };
  }
  return { search, sources, wordList, meaning, dictionary: () => dict.info() };
}
