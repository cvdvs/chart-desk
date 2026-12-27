// ============================================================
// What an added folder holds: books (PDF, EPUB, and folders made by
// obsidian-bookshelf) and notes (Markdown and text files, an Obsidian vault or
// any other folder of them). Nothing here writes anything: the folder stays
// exactly as it is. Hidden folders and node_modules are skipped, and links are
// not followed, so reading never leaves the folder or goes round in circles.
// ============================================================
import { readFileSync, readdirSync, realpathSync, statSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeEntities, decodeText, textOfMarkdown, unwrap } from './text.mjs';
import { SKIP_SECTION } from './epub.mjs';

const APP = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
export const NOTE = /\.(md|markdown|txt)$/i;
export const BOOK = /\.(pdf|epub)$/i;

/** What went wrong with a file or folder, in a sentence */
export function why(e) {
  if (e.code === 'ENOENT') return 'It isn’t there any more.';
  // the Mac's privacy guard answers EPERM, a file's own permissions EACCES
  if (e.code === 'EPERM' && process.platform === 'darwin') return 'macOS didn’t let Chart Desk read it. Allow it in System Settings, under Privacy & Security, Files & Folders, then press Read again.';
  if (e.code === 'EACCES' || e.code === 'EPERM') return 'Chart Desk isn’t allowed to read it. Change its permissions, then press Read again.';
  return e.constructor === Error && !e.code ? e.message : 'It couldn’t be read.';
}
/** An error for the person who asked: the routes send its sentence as it is */
export const refuse = (message, status = 400) => Object.assign(new Error(message), { status });

/** The real folder a typed or pasted path means ; throws a sentence when it can't be added */
export function folderAt(typed) {
  let p = String(typed ?? '').trim().replace(/^(['"])(.*)\1$/, '$2');
  if (/^file:\/\//i.test(p)) { try { p = fileURLToPath(p); } catch { /* said below: not a whole path */ } }
  if (/^~(?=$|[/\\])/.test(p)) p = homedir() + p.slice(1);
  if (process.platform !== 'win32' && !existsSync(p)) p = p.replace(/\\(.)/g, '$1');   // dragged into a terminal, spaces come as "\ "
  if (!isAbsolute(p)) throw refuse('Give the folder’s whole path, like ~/Documents/My Vault.');
  let real, stat;
  try { real = realpathSync(resolve(p)); stat = statSync(real); } catch (e) { throw refuse(e.code === 'ENOENT' ? `There is no folder at ${p}` : why(e)); }
  if (!stat.isDirectory()) throw refuse('That’s a file, not a folder. Use Add files for it.');
  if (isIn(homedir(), real)) throw refuse('That folder holds everything you have. Choose one inside it.');
  if (isIn(real, APP)) throw refuse('That’s Chart Desk’s own folder. Choose one of yours.');
  try { readdirSync(real); } catch (e) { throw refuse(why(e)); }
  return real;
}
// a folder's number on its disk: a Mac has more than one spelling for the same folder, in other capitals or by another way in
const numberOf = (dir) => { try { const s = statSync(dir, { bigint: true }); return `${s.dev}:${s.ino}`; } catch { return null; } };
/** Whether a folder is this one, or inside it */
export function isIn(path, folder) {
  const it = numberOf(folder);
  for (let at = path; it; at = dirname(at)) {
    if (numberOf(at) === it) return true;
    if (at === dirname(at)) break;
  }
  return false;
}

// a folder obsidian-bookshelf made is called <book>_md, and its README's title ends in "Markdown export" or "OCR export"
const isShelfBook = (dir, names) => names.has('README.md') && (names.has('chapters') || names.has('supporting_sections'))
  && (/_md(_\d+)?$/.test(dir) || /^# .* — (Markdown|OCR) export\s*$/m.test(readFileSync(join(dir, 'README.md'), 'utf8').slice(0, 1000)));

/** Everything readable under a folder (deep: false = in it, not in the folders inside it): { found: [{ kind: 'note' | 'file' | 'shelf', rel }], problems: [{ file, why }] } */
export function scan(root, { deep = true } = {}) {
  const found = [], problems = [], todo = [''], own = deep && numberOf(APP);
  while (todo.length) {
    const rel = todo.pop();
    let entries, oneBook;
    if (numberOf(join(root, rel)) === own) continue;   // Chart Desk's own word list isn't one of your notes
    try {
      entries = readdirSync(join(root, rel), { withFileTypes: true });
      oneBook = isShelfBook(join(root, rel), new Set(entries.map((e) => e.name)));
    } catch (e) {
      if (!rel) throw e;
      problems.push({ file: rel, why: why(e) });
      continue;
    }
    if (oneBook) { found.push({ kind: 'shelf', rel }); continue; }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const at = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (deep) todo.push(at); }
      else if (e.isFile() && NOTE.test(e.name)) found.push({ kind: 'note', rel: at });
      else if (e.isFile() && BOOK.test(e.name)) found.push({ kind: 'file', rel: at });
    }
  }
  return { found: found.sort((a, b) => (a.rel < b.rel ? -1 : 1)), problems };
}

/** A name for a file or folder as a title: without its ending, words apart */
export function pretty(name) {
  let t = name.replace(/\.(pdf|epub|md|markdown|txt)$/i, '').replace(/_md(_\d+)?$/, '').replace(/_/g, ' ');
  if (!t.trim().includes(' ')) t = t.replace(/-/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Markdown or plain text as lines for phrasesOf() */
export const noteText = (path) => {
  const raw = decodeText(readFileSync(path));
  return unwrap(/\.txt$/i.test(path) ? raw : textOfMarkdown(raw));
};

/** One Markdown file as a book: a chapter for each of its big headings */
export const chaptersOf = (text) => text.split(/^(?=#{1,2} )/m)
  .map((part) => ({ name: /^#{1,2} +(.+)/.exec(part)?.[1].replace(/[#*_`]+/g, '').trim().slice(0, 120) ?? '', text: part }))
  .filter((p) => /\p{L}/u.test(p.text) && !SKIP_SECTION.test(p.name));

/** A folder made by obsidian-bookshelf: its README names the title, the author and the chapters in order */
export function readShelfBook(dir, folder) {
  const readme = decodeText(readFileSync(join(dir, 'README.md')));
  const head = /^#\s+(.+?)\s*$/m.exec(readme)?.[1].replace(/\s+—\s+(Markdown|OCR) export$/, '').trim() ?? '';
  const by = (/^_by (.+)_\s*$/m.exec(readme)?.[1] ?? '').replace(/\s*\[[^\]]*\]\s*$/, '').replace(/[;\s]+$/, '').replace(/;\s*/g, ', ').trim();
  const listed = [...readme.matchAll(/^- `((?:chapters|supporting_sections)\/[^`/\\]+\.md)` — (.*)$/gm)].map((m) => ({ rel: m[1], name: decodeEntities(m[2]).trim() }));
  const files = listed.length ? listed : ['chapters', 'supporting_sections'].flatMap((sub) => (existsSync(join(dir, sub))
    ? readdirSync(join(dir, sub)).filter((f) => /\.md$/i.test(f)).sort().map((f) => ({ rel: `${sub}/${f}`, name: f.replace(/\.md$/i, '').replace(/^\d+_/, '').replace(/_/g, ' ') }))
    : []));
  return {
    title: head && !/^(cover|test|untitled)$|\.(pdf|indb|djvu|epub)$/i.test(head) ? decodeEntities(head) : pretty(folder),
    author: /^unknown$/i.test(by) ? '' : decodeEntities(by),
    parts: files.filter((f) => !SKIP_SECTION.test(f.name) && existsSync(join(dir, f.rel)))
      .map((f) => ({ name: f.name.replace(/^Pages (\d+)-(\d+)$/, 'pp. $1–$2').slice(0, 120), text: noteText(join(dir, f.rel)).replace(/^#+ Page \d+$/gm, '') })),   // an OCR export heads each page with its number
  };
}
