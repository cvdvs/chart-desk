// ============================================================
// An EPUB's title, author and chapters: the text in reading order (the spine),
// named from its table of contents. A file with several chapters in it is cut
// where the contents point; one the contents don't name goes on with the
// chapter before it.
// ============================================================
import { posix } from 'node:path';
import { openZip } from './zip.mjs';
import { decodeText, decodeEntities, textOfHtml } from './text.mjs';

// parts of a book with nothing of its text in them
export const SKIP_SECTION = /^(cover( page)?|(table of )?contents|title( page)?|half[- ]title( page)?|copyright( page)?|index|dedication|about the (authors?|publisher)|also by\b.*|(select(ed)? )?bibliography|references|bibliographical and historical notes|acknowledge?ments?|praise\b.*|imprint|colophon|(a )?catalog(ue)? of\b.*|(the )?(full )?project gutenberg\b.*)$/i;

const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag); return m ? decodeEntities(m[1] ?? m[2]) : ''; };
const tags = (xml, name) => xml.match(new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*>`, 'gi')) ?? [];
const words = (html) => textOfHtml(html).replace(/\s+/g, ' ').trim();

/** { title, author, parts: [{ name, text }] } ; throws a sentence when it can't be read */
export function readEpub(buf) {
  const zip = openZip(buf);
  const text = (name) => { const b = zip.read(name); return b && decodeText(b); };
  const opfName = attr(tags(text('META-INF/container.xml') ?? '', 'rootfile')[0] ?? '', 'full-path') || zip.names.find((n) => /\.opf$/i.test(n));
  const opf = opfName && text(opfName);
  if (!opf) throw new Error('This isn’t an EPUB book, or a part of it is missing.');
  // an address in one file, as the name of the file it points at
  const from = (base, href) => { let p = href.split('#')[0]; try { p = decodeURIComponent(p); } catch { /* left as written */ } return posix.normalize(posix.join(posix.dirname(base), p)); };

  const items = new Map(tags(opf, 'item').map((t) => [attr(t, 'id'), { file: from(opfName, attr(t, 'href')), type: attr(t, 'media-type'), nav: /\bnav\b/.test(attr(t, 'properties')) }]));
  const locked = new Set(tags(text('META-INF/encryption.xml') ?? '', 'CipherReference').map((t) => from('/', attr(t, 'URI')).slice(1)));   // fonts are often in there, and that's fine
  const spine = tags(opf, 'itemref').map((t) => items.get(attr(t, 'idref'))).filter((x) => x && !x.nav);
  if (spine.some((x) => locked.has(x.file))) throw new Error('This book is locked by its shop (DRM), so its text can’t be read.');

  // the table of contents: file → [{ at: the id it points to, name }], from the EPUB 3 page or the older NCX file
  const toc = new Map();
  const point = (base, href, name) => {
    const file = from(base, href), at = href.split('#')[1] ?? '';
    if (!name) return;
    if (!toc.has(file)) toc.set(file, []);
    toc.get(file).push({ at, name });
  };
  const nav = [...items.values()].find((x) => x.nav), ncx = [...items.values()].find((x) => x.type === 'application/x-dtbncx+xml');
  const navText = nav && text(nav.file), list = navText && (/<nav\b[^>]*\btype\s*=\s*["'][^"']*\btoc\b[\s\S]*?<\/nav>/i.exec(navText)?.[0] ?? navText);
  if (list) for (const m of list.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) point(nav.file, attr(m[0], 'href'), words(m[1]));
  if (!toc.size && ncx) {
    for (const m of (text(ncx.file) ?? '').matchAll(/<(?:\w+:)?navLabel\b[\s\S]*?<(?:\w+:)?text\b[^>]*>([\s\S]*?)<\/(?:\w+:)?text>[\s\S]*?(<(?:\w+:)?content\b[^>]*>)/gi)) point(ncx.file, attr(m[2], 'src'), words(m[1]));
  }

  const parts = [];
  let name = '';
  const add = (html) => { const t = textOfHtml(html); if (/\p{L}/u.test(t) && !SKIP_SECTION.test(name)) { if (parts.at(-1)?.name === name) parts.at(-1).text += `\n${t}`; else parts.push({ name, text: t }); } };
  for (const { file } of spine) {
    const html = text(file);
    if (!html) continue;
    const here = toc.get(file) ?? [];
    // where each entry of the contents points to in this file: the start of the tag with that id
    const cuts = here.map((x) => ({ name: x.name, at: x.at ? html.lastIndexOf('<', html.search(new RegExp(`\\s(?:id|name)\\s*=\\s*["']${x.at.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`))) : 0 }))
      .filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
    if (!cuts.length) {
      if (!name || SKIP_SECTION.test(name)) name = words(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(html)?.[1] ?? '').slice(0, 120);
      add(html);
      continue;
    }
    if (cuts[0].at > 0) add(html.slice(0, cuts[0].at));   // what comes before the first one belongs to the chapter before
    for (const [i, c] of cuts.entries()) { name = c.name.slice(0, 120); add(html.slice(c.at, cuts[i + 1]?.at)); }
  }
  if (!parts.length) throw new Error('There is no text in this book: its pages may be pictures.');
  const meta = (tag) => [...opf.matchAll(new RegExp(`<dc:${tag}\\b[^>]*>([\\s\\S]*?)</dc:${tag}>`, 'gi'))].map((m) => words(m[1])).filter(Boolean);
  return { title: meta('title')[0] ?? '', author: meta('creator').slice(0, 3).join(', '), parts };
}
