// ============================================================
// Books & notes: what was added for the Calculator to search, and its reading.
//
//   data/library/                 a copy of each file added on the page; in “taken out”, the ones taken out again
//   data/gematria/sources.json    the added folders: { folders: [{ id, name, path }] }.
//                                 They are read where they are, never copied or written to
//   data/gematria/library/        the index made from both (library.mjs)
//
//   GET    /api/gematria/library                 what was added, what was read, and how far a reading is
//   POST   /api/gematria/library/files?name=…    add a file: its bytes, as application/octet-stream
//   POST   /api/gematria/library/folders         add a folder: { path }
//   POST   /api/gematria/library/read            read what is new or changed
//   DELETE /api/gematria/library/files/<name>    take a file out: it moves to the folder “taken out”, nothing is deleted
//   DELETE /api/gematria/library/folders/<id>    take a folder out; nothing in it is touched
//
// CHARTDESK_LIBRARY_DIR moves the copies (the tests use a throwaway folder).
// ============================================================
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { fork } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { GEMATRIA_DIR, readJson, writeJson } from './store.mjs';
import { NOTE, BOOK, folderAt, isIn, pretty, refuse } from './folder.mjs';

const FILES = process.env.CHARTDESK_LIBRARY_DIR || join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), 'data/library');
const SOURCES = join(GEMATRIA_DIR, 'sources.json');
const BUILD = fileURLToPath(new URL('./library-build.mjs', import.meta.url));
const MB = 1e6, LIMITS = { book: 200, text: 25 };   // megabytes a file
const WAIT_MS = 600;            // files come one after the other: read them together
const STUCK_MS = 5 * 60e3, NOTE_MS = 60e3;   // no word from the reader for this long: it hangs on a book, or on a note
const SPARE = '--max-semi-space-size=16';     // the part of its memory kept for what comes and goes, in MB: newer versions of Node take four times that

const folders = () => readJson(SOURCES, {}).folders ?? [];
const files = () => (existsSync(FILES) ? readdirSync(FILES, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('.') && (NOTE.test(e.name) || BOOK.test(e.name))).map((e) => e.name).sort() : []);
/** The shelves to read: the added files, then each added folder */
export const addedShelves = () => [
  ...(files().length ? [{ id: 'files', name: 'Your files', path: FILES, single: true }] : []),
  ...folders(),
];

/** A safe name for the copy: the last part of what was sent, without marks a disk can't take ; null when it isn't a kind we read */
export function cleanName(sent) {
  const last = String(sent).normalize('NFC').split(/[/\\]/).at(-1).replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu, '').replace(/\s+/g, ' ').trim();
  const end = (NOTE.exec(last) ?? BOOK.exec(last))?.[0];
  if (!end) return null;
  let stem = last.slice(0, -end.length).replace(/^[. ]+|[. ]+$/g, '') || 'Book';
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem)) stem += ' file';   // Windows keeps these names for itself
  while (Buffer.byteLength(stem) > 180) stem = [...stem].slice(0, -1).join('');
  return stem + end.toLowerCase();
}
/** A name nothing in the folder has yet: book.pdf, book (2).pdf … */
const freeIn = (dir, name) => {
  const dot = name.lastIndexOf('.');
  let free = name;
  for (let n = 2; existsSync(join(dir, free)); n++) free = `${name.slice(0, dot)} (${n})${name.slice(dot)}`;
  return free;
};
/** Moved, never deleted: a file put in this folder by hand can be someone's only copy */
function moveOut(name) {
  const out = join(FILES, 'taken out');
  mkdirSync(out, { recursive: true });
  const to = freeIn(out, name);
  renameSync(join(FILES, name), join(out, to));
  return `taken out/${to}`;
}
const hashOf = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

export function makeBooks({ library }) {
  let child = null, reading = null, stopped = null, again = false, soon = null;
  // until the next Read again: what brought the reader down, as it was then (null: however it changes) and how often, and the books it died in
  const skip = new Map(), times = new Map(), died = new Set();
  // the reader and the programs it reads PDFs with are a group, so that none of them outlives it (Windows has no such groups)
  const end = (p) => { try { if (process.platform === 'win32') p.kill('SIGKILL'); else process.kill(-p.pid, 'SIGKILL'); } catch { /* it has ended */ } };
  let retry = false, retrying = false;   // Read again: also what couldn't be read the last time

  function start() {
    clearTimeout(soon); soon = null;
    if (child) { again = true; return; }
    again = false; stopped = null; reading = { at: 0, of: 0 };
    retrying = retry; retry = false;
    const p = child = fork(BUILD, [JSON.stringify({ skip: [...skip], retry: retrying })], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'], detached: process.platform !== 'win32', execArgv: [...process.execArgv, SPARE] });
    let watch = null, hung = false;
    const alive = (ms) => { clearTimeout(watch); watch = setTimeout(() => { hung = true; end(p); }, ms); };
    alive(STUCK_MS);
    p.on('message', (m) => { alive(m.note ? NOTE_MS : STUCK_MS); if (p === child) reading = m; });
    p.on('error', () => {});   // the exit below says it
    p.on('exit', (code) => {
      clearTimeout(watch);
      if (code !== 0) end(p);    // what it left running
      if (p !== child) return;   // stopped on purpose
      // go on without the file it stopped at. When it dies a second time in the same folder of notes (out of memory, say),
      // no single note is to blame: the whole folder is left out
      const { here = [], book = [] } = reading, [key, stamp] = !hung && died.has(book[0]) ? book : here;
      if (code !== 0 && !hung) died.add(book[0]);
      child = null; reading = null;
      if (code !== 0) retry ||= retrying;
      if (code !== 0 && key && skip.get(key) !== stamp && skip.get(key) !== null) {
        times.set(key, (times.get(key) ?? 0) + 1);
        skip.set(key, times.get(key) < 3 ? stamp : null);   // one that is saved again and again would bring it down for ever
        start();
        return;
      }
      if (code !== 0) stopped = 'The reading stopped before its end. Press Read again to go on.';
      if (again) start();
    });
  }
  function stop() {
    clearTimeout(soon); soon = null;
    const p = child;
    if (p) retry ||= retrying;
    child = null; reading = null;
    if (p) end(p);
  }
  /** Read what was added, once no more comes for a moment */
  function readSoon() { clearTimeout(soon); soon = setTimeout(start, WAIT_MS); }
  /** Something was taken out: the search must not find it any more, so a running reading starts over (it keeps what it has read) */
  function readNow() { stop(); start(); }

  function state() {
    const index = library.info(), books = index?.books ?? [], problems = index?.problems ?? [];
    const shown = ({ key, rel, kind, id, title, author, phrases, chapters, files: n, why: w }) => ({ key, file: rel, kind, id, title, author, phrases, chapters: chapters.length, files: n, ...(w ? { why: w } : {}) });
    const byKey = new Map(books.map((b) => [b.key, b]));
    return {
      reading: reading && { ...reading, here: undefined, book: undefined }, waiting: !!soon, stopped,
      built: index?.built ?? null, phrases: index?.phrases ?? 0, limits: LIMITS,
      files: files().map((name) => { const b = byKey.get(`files/${name}`); return b ? shown(b) : { file: name, title: pretty(name), unread: true }; }),
      folders: folders().map(({ id, name, path }) => {
        const wrong = problems.filter((x) => x.shelf === id);
        const home = homedir();
        return {
          id, name, path: `${path}${sep}`.startsWith(home + sep) ? `~${path.slice(home.length)}` : path,
          books: books.filter((b) => b.shelf === id).map(shown),
          problems: wrong.filter((x) => x.file).map(({ file, why: w }) => ({ file, why: w })),
          gone: wrong.find((x) => !x.file)?.why ?? null,
          ...(index?.shelves?.some((x) => x.id === id) ? {} : { unread: true }),
        };
      }),
    };
  }

  /** Keep a copy of a file sent as the body of a request ; answers its name */
  async function addFile(req, sent) {
    const name = cleanName(sent);
    if (!name) throw refuse('Only PDF, EPUB, Markdown and plain text files can be read.', 415);
    if (String(req.headers['content-type']).split(';')[0] !== 'application/octet-stream') throw refuse('Send the file’s bytes as application/octet-stream.', 415);
    const most = NOTE.test(name) ? LIMITS.text : LIMITS.book;
    const tooBig = () => refuse(`It’s over ${most} MB, the most a ${NOTE.test(name) ? 'text file' : 'book'} can be.`, 413);
    if (Number(req.headers['content-length']) > most * MB) throw tooBig();
    mkdirSync(FILES, { recursive: true });
    for (const f of readdirSync(FILES)) if (/^\.adding-/.test(f) && Date.now() - statSync(join(FILES, f)).mtimeMs > 3600e3) rmSync(join(FILES, f), { force: true });   // left by a crash
    const tmp = join(FILES, `.adding-${randomBytes(6).toString('hex')}`), hash = createHash('sha256');
    let size = 0;
    try {
      await pipeline(req, async function* (parts) {
        for await (const part of parts) {
          size += part.length;
          if (size > most * MB) continue;   // heard to its end, so the answer below gets through
          hash.update(part);
          yield part;
        }
      }, createWriteStream(tmp, { flags: 'wx' }));
      if (size > most * MB) throw tooBig();
      if (!size) throw refuse('It’s empty.');
      const same = hash.digest('hex'), had = files().find((f) => statSync(join(FILES, f)).size === size && hashOf(join(FILES, f)) === same);
      if (had) throw refuse(`It’s already here${had === name ? '' : `, as ${had}`}.`, 409);
      const free = freeIn(FILES, name);
      renameSync(tmp, join(FILES, free));
      return free;
    } catch (e) { rmSync(tmp, { force: true }); throw e; }
  }

  function addFolder(typed) {
    const path = folderAt(typed), had = folders();
    const over = had.find((f) => isIn(path, f.path)), under = had.find((f) => isIn(f.path, path));
    if (over) throw refuse(isIn(over.path, path) ? `${over.name} is already here.` : `That folder is inside ${over.name}, which is already here.`, 409);
    if (under) throw refuse(`${under.name}, which is already here, is inside that folder. Take it out first.`, 409);
    let name = basename(path);
    if (had.some((f) => f.name === name)) name = `${name} (${basename(dirname(path))})`;
    const slug = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'folder';
    let id = slug;
    for (let n = 2; id === 'files' || had.some((f) => f.id === id); n++) id = `${slug}-${n}`;
    writeJson(SOURCES, { folders: [...had, { id, name, path }] });
    return { id, name };
  }

  async function handle(req, res, path, q, { send, readBody, notFound }) {
    const rest = path.slice('/api/gematria/library'.length), m = req.method;
    const wants = (method, route) => m === method && rest === route;
    if (wants('GET', '')) { send(res, 200, state()); return true; }
    try {
      if (wants('POST', '/files')) { const file = await addFile(req, q.get('name') ?? ''); readSoon(); send(res, 201, { file }); return true; }
      if (wants('POST', '/folders')) { const folder = addFolder((await readBody(req)).path); readSoon(); send(res, 201, folder); return true; }
      if (wants('POST', '/read')) { skip.clear(); times.clear(); died.clear(); retry = true; start(); send(res, 202, state()); return true; }
      const out = m === 'DELETE' && /^\/(files|folders)\/([^/]+)$/.exec(rest);
      if (out) {
        let what = out[2];
        try { what = decodeURIComponent(what); } catch { /* left as sent */ }
        // matched against what is there, so a made-up name never becomes a path
        const file = out[1] === 'files' && files().find((f) => f === what), folder = out[1] === 'folders' && folders().find((f) => f.id === what);
        let kept = null;
        if (file) kept = moveOut(file);
        else if (folder) writeJson(SOURCES, { folders: folders().filter((f) => f.id !== what) });
        else { notFound(res, `nothing called '${what}' was added`); return true; }
        readNow();
        send(res, 200, { out: what, ...(kept ? { kept } : {}) });
        return true;
      }
    } catch (e) {
      if (!e.status) throw e;
      send(res, e.status, { error: e.message });
      return true;
    }
    return false;
  }
  return { state, handle, stop };
}
