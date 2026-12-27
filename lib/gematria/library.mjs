// ============================================================
// The added books and notes as a search source: the index library-build.mjs
// makes, in data/gematria/library/:
//   books.json       { built, phrases, file, shelves: [{ id, name, books }],
//                      books: [{ id, title, author, shelf, chapters, phrases, … }], problems }
//   phrases-….txt    the file books.json names: one phrase a line, sorted: text,
//                    a tab, then book:chapter pairs in base 36
// A shelf is one added folder, or the files added one by one. Read on the first
// search that asks for it, and again after a new reading (books.json changes).
// Search reads it as one list (kind 'library'); shelf= or book= narrow it, and
// each hit names its book and chapter.
// ============================================================
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { GEMATRIA_DIR } from './store.mjs';
import { plain } from '../../ui/gematria.js';

export const LIBRARY_DIR = join(GEMATRIA_DIR, 'library');

/** Calls use(text, [book, chapter, …]) for each line of a phrases file's bytes. The array is the same one every time: copy what you keep */
export function eachPhrase(buf, use) {
  const L = buf.length, pairs = [];
  let pos = 0;
  while (pos < L) {
    let nl = buf.indexOf(10, pos);
    if (nl < 0) nl = L;
    const tab = buf.indexOf(9, pos);
    if (tab < 0 || tab > nl) { pos = nl + 1; continue; }
    // decoded on its own: most phrases stay one byte a letter, and none holds on to the whole file
    const text = buf.toString('utf8', pos, tab);
    pairs.length = 0;
    let v = 0;
    for (let i = tab + 1; i <= nl; i++) {
      const c = i < nl ? buf[i] : 44;
      if (c === 58 || c === 44) { pairs.push(v); v = 0; } else v = v * 36 + (c <= 57 ? c - 48 : c - 87);   // : and , end a number (0–9 a–z)
    }
    use(text, pairs);
    pos = nl + 1;
  }
}

export function makeLibrary(dir = LIBRARY_DIR) {
  let stamp = null, lib = null, metaStamp = null, meta = null;
  const stampOf = (f) => (existsSync(f) ? statSync(f).mtimeMs : 0);
  /** books.json alone (shelves, books, counts), without reading the phrases; null before the first reading */
  function info() {
    const f = join(dir, 'books.json');
    const s = stampOf(f);
    if (s !== metaStamp) {
      metaStamp = s; meta = null;
      if (s) { try { meta = JSON.parse(readFileSync(f, 'utf8')); } catch { meta = { error: 'books.json can’t be read' }; } }
    }
    return meta;
  }
  /** The library, or null before the first reading; { error } when its files can't be read */
  function load() {
    const f = join(dir, 'books.json');
    const s = stampOf(f);
    if (s === stamp) return lib;
    lib = null;   // the old one goes first, so the two are never in memory together
    try {
      if (s) { const m = JSON.parse(readFileSync(f, 'utf8')); lib = read(m, readFileSync(join(dir, m.file))); }
      stamp = s;
    } catch { return { error: 'The index of your books and notes can’t be read. Open Books & notes and press Read again.' }; }
    return lib;
  }
  function read(m, buf) {
    const texts = [], lower = [], wc = [], off = [0], bk = [], ch = [];
    eachPhrase(buf, (t, pairs) => {
      texts.push(t);
      lower.push(plain(t));   // the same string when it has no capitals or accents
      let n = 1;
      for (let i = 0; i < t.length; i++) if (t.charCodeAt(i) === 32) n++;
      wc.push(Math.min(255, n));
      for (let i = 0; i < pairs.length; i += 2) { bk.push(pairs[i]); ch.push(pairs[i + 1]); }
      off.push(bk.length);
    });
    const { books, shelves } = m;
    const shelfOfBook = Uint16Array.from(books, (b) => shelves.findIndex((x) => x.id === b.shelf));
    const list = { kind: 'library', name: 'Books & notes', texts, refs: [], lower, wc: Uint8Array.from(wc), cache: new Map() };
    return { books, shelves, shelfOfBook, list, off: Uint32Array.from(off), bk: Uint32Array.from(bk), ch: Uint32Array.from(ch) };
  }

  /** A filter for shelf= or book= (ids): { test(i), book | shelf (its index) }, or null for the whole library; throws on an unknown id */
  function scope(L, { shelf = null, book = null } = {}) {
    if (book) {
      const b = L.books.findIndex((x) => x.id === book);
      if (b < 0) throw new Error(`bad book= : no book '${book}' in the library`);
      return { book: b, test: (i) => { for (let j = L.off[i]; j < L.off[i + 1]; j++) if (L.bk[j] === b) return true; return false; } };
    }
    if (shelf) {
      const s = L.shelves.findIndex((x) => x.id === shelf);
      if (s < 0) throw new Error(`bad shelf= : no shelf '${shelf}' in the library`);
      return { shelf: s, test: (i) => { for (let j = L.off[i]; j < L.off[i + 1]; j++) if (L.shelfOfBook[L.bk[j]] === s) return true; return false; } };
    }
    return null;
  }
  /** How many hits each shelf and each book has (a phrase in two books counts for both) */
  function counts(L, hits) {
    const perShelf = new Uint32Array(L.shelves.length), perBook = new Uint32Array(L.books.length);
    const mark = new Int32Array(L.shelves.length).fill(-1);
    for (const i of hits) {
      for (let j = L.off[i]; j < L.off[i + 1]; j++) {
        const b = L.bk[j], s = L.shelfOfBook[b];
        perBook[b]++;
        if (mark[s] !== i) { mark[s] = i; perShelf[s]++; }
      }
    }
    return {
      shelves: L.shelves.map((s, k) => ({ id: s.id, name: s.name, found: perShelf[k] })),
      books: L.books.map((b, k) => ({ id: b.id, title: b.title, author: b.author, shelf: b.shelf, found: perBook[k] })).filter((b) => b.found),
    };
  }
  /** Where hit i comes from: its first book (in the filter, if any) and chapter, and how many books have it */
  function where(L, i, sc = null) {
    let pick = L.off[i];
    if (sc) {
      for (let j = L.off[i]; j < L.off[i + 1]; j++) {
        const b = L.bk[j];
        if (sc.book !== undefined ? b === sc.book : L.shelfOfBook[b] === sc.shelf) { pick = j; break; }
      }
    }
    const book = L.books[L.bk[pick]];
    return { book: book.id, title: book.title, author: book.author, shelf: book.shelf, kind: book.kind, chapter: book.chapters[L.ch[pick]] ?? '', books: L.off[i + 1] - L.off[i] };
  }
  return { info, load, scope, counts, where };
}
