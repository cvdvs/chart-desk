// ============================================================
// Reads the added books and notes into the index the search uses (library.mjs).
//
// books.mjs starts it as a process of its own, so the server keeps answering
// while it works, and a file that brings the reader down takes nothing else
// with it. Only what is new or changed is read: books.json keeps a mark for
// each book, made of its files' sizes and times. What couldn't be read is tried
// again when it changes, or with Read again. What was read so far is saved every
// minute, so a long reading that is stopped goes on from there.
// ============================================================
import { readFileSync, writeFileSync, renameSync, readdirSync, rmSync, mkdirSync, statSync, existsSync, openSync, closeSync, realpathSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { setImmediate } from 'node:timers/promises';
import { getHeapStatistics } from 'node:v8';
import { Worker } from 'node:worker_threads';
import { LIBRARY_DIR, eachPhrase } from './library.mjs';
import { addedShelves } from './books.mjs';
import { NOTE, scan, why, pretty, noteText, chaptersOf, readShelfBook } from './folder.mjs';
import { phrasesOf, unwrap } from './text.mjs';
import { readEpub } from './epub.mjs';
import { readPdf } from './pdf.mjs';

const READER = 1;                // raise it when a reader changes: everything is read again
const MAX_PHRASES = 5e6;         // about what a computer with 8 GB can hold and search. One with less memory stops earlier:
// while the index is made, a phrase takes its letters twice (a byte each, or two outside the Latin alphabet) and about 200 bytes
// around them. A fifth of the memory and a bit are left for the book being read (books.mjs says why 5e7)
const ROOM = (getHeapStatistics().heap_size_limit - 5e7) * 0.8 - 5e7;
const weigh = (text) => 200 + 2 * text.length * (/[^\0-\xff]/.test(text) ? 2 : 1), PLACE = 100;
const MAX_TEXT_FILE = 25e6;
const PDFS_AT_ONCE = 4;          // another program reads them
const SAVE_EVERY_MS = 60e3;

const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'book';
// a string cut from a chapter keeps the whole chapter in memory; written out and read back it is its own
const own = (s) => Buffer.from(s).toString();
const stamp = (path) => { const s = statSync(path); return `${s.size}\t${s.mtimeMs}`; };

/** The books on a shelf, none of them read yet. The notes of an added folder are one book, each note a chapter */
function booksOn({ id, path, name, single }) {
  const { found, problems } = scan(path, { deep: !single }), books = [];
  const add = (kind, rel, rels, title) => {
    const b = { shelf: id, key: `${id}/${rel}`, kind, rel, title, author: '', chapters: [], phrases: 0, files: rels.length, mark: null, root: path, rels };
    try {   // the mark changes when any of its files does
      b.fresh = createHash('sha1').update([READER, ...rels.map((r) => `${r}\t${stamp(join(path, r))}`)].join('\n')).digest('hex');
    } catch (e) { b.why = why(e); }
    books.push(b);
  };
  const notes = found.filter((f) => f.kind === 'note').map((f) => f.rel);
  if (single) for (const rel of notes) add('text', rel, [rel], pretty(basename(rel)));
  else if (notes.length) add('notes', '', notes, name);
  for (const { kind, rel } of found) {
    if (kind === 'file') add(/\.pdf$/i.test(rel) ? 'pdf' : 'epub', rel, [rel], pretty(basename(rel)));
    if (kind === 'shelf') {
      const files = ['', 'chapters', 'supporting_sections'].map((sub) => [rel, sub].filter(Boolean).join('/')).filter((dir) => existsSync(join(path, dir)))
        .flatMap((dir) => readdirSync(join(path, dir)).filter((f) => /\.md$/i.test(f)).sort().map((f) => (dir ? `${dir}/${f}` : f)));
      add('shelf', rel, files, pretty(basename(rel || path)));
    }
  }
  return { books, problems };
}

const textOf = (path) => {
  if (statSync(path).size > MAX_TEXT_FILE) throw new Error('This text file is over 25 MB, so it was left out.');
  return noteText(path);
};
/** A book's title and author when it names them, and its parts: [{ name, text }]. A note has a rel too, and is read when its text is asked for */
function contentsOf(b, pages) {
  const path = join(b.root, b.rel);
  if (b.kind === 'pdf') return { parts: pages.map((t, i) => ({ name: `p. ${i + 1}`, text: unwrap(t, { paged: true }) })) };
  if (b.kind === 'epub') return readEpub(readFileSync(path));
  if (b.kind === 'shelf') return readShelfBook(path, basename(path));
  if (b.kind === 'text') { const text = textOf(path); return { parts: /\.txt$/i.test(path) ? [{ name: '', text }] : chaptersOf(text) }; }
  return { parts: b.rels.map((rel) => ({ rel, name: rel.replace(NOTE, ''), get text() { return textOf(join(b.root, rel)); } })) };
}
const passing = (e) => !!(e.code || e.passing);   // a closed folder, a full search: it can be over the next time
const full = (phrases) => `The search is full: on this computer it holds ${phrases.toLocaleString('en-US')} phrases. Take something out to make room for this, then press Read again.`;
const partly = (phrases) => `Only part of it fits. ${full(phrases)}`;
const HELD = 'The reading stopped at this one, so it was left out.';

/**
 * Bring the index in `dir` up to date with the shelves: [{ id, name, path, single }] (single: each text file is a book of
 * its own). tell({ at, of, title, book, here }) hears of each book as it is read, and `here` of each note in a folder's:
 * [key, stamp], the stamp changing with the file. `skip` holds those that brought an earlier reading down. With `retry`, what
 * couldn't be read the last time is tried again.
 * Returns what books.json then holds.
 */
export async function buildLibrary({ shelves, dir = LIBRARY_DIR, skip = [], retry = false, tell = () => {}, saveEvery = SAVE_EVERY_MS, most = MAX_PHRASES, room = ROOM }) {
  let old = { books: [] }, oldPhrases = Buffer.alloc(0);
  try { const m = JSON.parse(readFileSync(join(dir, 'books.json'), 'utf8')); oldPhrases = readFileSync(join(dir, m.file)); old = m; } catch { /* the first reading, or a damaged index: everything is read */ }

  const books = [], problems = [];
  for (const shelf of shelves) {
    try {
      const got = booksOn(shelf);
      books.push(...got.books);
      problems.push(...got.problems.map((p) => ({ shelf: shelf.id, ...p })));
    } catch (e) {   // the folder is gone, or closed to us: what was read before stays
      problems.push({ shelf: shelf.id, file: '', why: why(e) });
      books.push(...old.books.filter((b) => b.shelf === shelf.id && b.mark).map((b) => ({ ...b, fresh: b.mark })));
    }
  }

  const skipped = new Map(skip), held = (key, now) => skipped.has(key) && (skipped.get(key) ?? now) === now;   // mended since, it is read

  // the index in memory: a phrase in lower case → its line, which is the phrase, a tab, and its places
  const all = new Map(), ids = new Set();
  let used = 0;
  const isFull = () => all.size >= most || used >= room;
  const place = (book, chapter) => `${book.toString(36)}:${chapter.toString(36)}`;
  // what hasn't changed since the last reading is taken over from it
  const oldAt = new Map(old.books.map((b, i) => [b.key, i])), newAt = new Int32Array(old.books.length).fill(-1);
  for (const [i, b] of books.entries()) {
    const was = old.books[oldAt.get(b.key)];
    if (!retry) b.held = new Map((was?.wrong ?? []).map((w) => [w.file, w.held]));   // notes that brought a reading down, as they were then
    if (!was || (was.mark ?? was.failed) !== b.fresh || (retry && b.root && (was.failed || was.wrong || was.why))) continue;   // no root: its folder is gone, so what was read stays
    books[i] = was;
    if (!was.mark) continue;   // it couldn't be read, and it hasn't changed
    newAt[oldAt.get(b.key)] = i;
    ids.add(was.id);
  }
  eachPhrase(oldPhrases, (text, pairs) => {
    let places = '';
    for (let j = 0; j < pairs.length; j += 2) if (newAt[pairs[j]] >= 0) places += `${places && ','}${place(newAt[pairs[j]], pairs[j + 1])}`;
    if (places) { all.set(text.toLowerCase(), own(`${text}\t${places}`)); used += weigh(text) + places.length; }
  });
  oldPhrases = null;

  function save() {
    mkdirSync(dir, { recursive: true });
    const file = `phrases-${Date.now().toString(36)}.txt`, fd = openSync(join(dir, file), 'w');
    let block = '';
    for (const k of [...all.keys()].sort()) {
      let line = all.get(k);
      if (line.includes(',', line.indexOf('\t'))) {   // its places in the books' order, whichever was read first
        const [text, places] = line.split('\t');
        line = `${text}\t${places.split(',').sort((x, y) => parseInt(x, 36) - parseInt(y, 36)).join(',')}`;
      }
      block += `${line}\n`;
      if (block.length > 1e6) { writeFileSync(fd, block); block = ''; }
    }
    writeFileSync(fd, block);
    closeSync(fd);
    const info = {
      version: 1, built: new Date().toISOString(), phrases: all.size, file,
      shelves: shelves.map(({ id, name }) => ({ id, name, books: books.filter((b) => b.shelf === id && b.mark).length })),
      books: books.map(({ root, rels, fresh, held, ...b }) => b), problems: [...problems, ...books.flatMap((b) => (b.wrong ?? []).map((w) => ({ shelf: b.shelf, ...w })))],
    };
    // books.json names its phrases file, so the two change together, when it is renamed into place
    writeFileSync(join(dir, 'books.json.tmp'), `${JSON.stringify(info)}\n`);
    renameSync(join(dir, 'books.json.tmp'), join(dir, 'books.json'));
    for (const f of readdirSync(dir)) if (/^phrases-.*\.txt$/.test(f) && f !== file) try { rmSync(join(dir, f)); } catch { /* still being read: the next save takes it away */ }
    return info;
  }

  const wanted = [...books.entries()].filter(([, b]) => !b.mark && !b.why);
  let at = 0, saved = Date.now();
  async function take(i, b, reading) {
    const book = [b.key, b.fresh], said = { at: ++at, of: wanted.length, title: b.title, book, here: book };
    const say = (more) => { tell({ ...said, ...more }); return setImmediate(); };   // and a moment to hear that the server is gone
    await say();
    const wrong = [];
    let again = false, cut = false;
    try {
      if (held(...book)) throw new Error(HELD);
      if (isFull()) throw Object.assign(new Error(full(all.size)), { passing: true });
      const { pages, error } = (await reading) ?? {};
      if (error) throw error;
      const { title, author = '', parts } = contentsOf(b, pages), seen = new Set(), chapters = [];
      for (const part of parts) {
        const { rel, name } = part, here = place(i, chapters.push(name) - 1);
        let text = '';
        if (!rel) text = part.text;
        else {   // each note is told before it is read: one that hangs or can't be read is left out, and the others go on
          try {
            const note = [`${b.shelf}/${rel}`, stamp(join(b.root, rel))];
            await say({ here: note, note: chapters.length, notes: b.files });
            if (held(...note) || b.held?.get(rel) === note[1]) throw Object.assign(new Error(HELD), { held: note[1] });
            if (isFull()) throw new Error(full(all.size));
            text = part.text;
          } catch (e) { wrong.push({ file: rel, why: why(e), held: e.held }); if (passing(e)) again = true; }
          text = `${name.split('/').at(-1)}\n${text}`;
        }
        for (const t of phrasesOf(text)) {
          const k = t.toLowerCase();
          if (seen.has(k)) continue;   // once a book: where it first comes
          if (isFull()) { cut = true; break; }   // what was read of it stays
          const line = all.get(k), mine = own(k);
          seen.add(mine);
          all.set(mine, line ? `${line},${here}` : own(`${t}\t${here}`));
          used += line ? PLACE : weigh(t);
        }
        if (cut && !rel) break;
        if (cut && wrong.at(-1)?.file !== rel) wrong.push({ file: rel, why: partly(all.size) });
        cut = false;
      }
      if (title) b.title = title.slice(0, 200);
      const name = slug(b.title);
      let id = name;
      for (let n = 2; ids.has(id); n++) id = `${name}-${n}`;
      ids.add(id);
      Object.assign(b, { id, author: author.slice(0, 200), chapters, phrases: seen.size, mark: again ? 'read again' : b.fresh, ...(wrong.length ? { wrong } : {}), ...(cut ? { why: partly(all.size) } : {}) });
    } catch (e) { b.why = why(e); if (!passing(e)) b.failed = b.fresh; }
    if (Date.now() - saved > saveEvery) { save(); saved = Date.now(); }
  }
  const ahead = [];
  for (const [i, b] of wanted) {
    ahead.push([i, b, b.kind === 'pdf' && !held(b.key, b.fresh) && !isFull() ? readPdf(join(b.root, b.rel)).then((pages) => ({ pages }), (error) => ({ error })) : null]);
    if (ahead.length === PDFS_AT_ONCE) await take(...ahead.shift());
  }
  while (ahead.length) await take(...ahead.shift());
  return save();
}

if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  // when the server is gone, this ends, with the programs it reads PDFs with: they are in its group (books.mjs)
  const quit = (...ids) => { for (const id of ids) try { process.kill(id, 'SIGKILL'); } catch { /* not a group */ } }, ids = [-process.pid, process.pid];
  process.on('disconnect', () => quit(...ids));
  // while a note holds this thread up, it can't hear that: another thread looks
  new Worker(`const quit = ${quit}; setInterval(() => { try { process.kill(${process.ppid}, 0); } catch { quit(${ids}); } }, 3000)`, { eval: true }).unref();
  await buildLibrary({ shelves: addedShelves(), ...JSON.parse(process.argv[2] ?? '{}'), tell: (at) => process.send?.(at) });
  process.exit();
}
