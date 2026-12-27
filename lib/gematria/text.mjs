// ============================================================
// From a book's or a note's text to the short phrases the search can find.
//
// Each reader (epub.mjs, pdf.mjs, folder.mjs) brings its text here as plain
// lines; phrasesOf() cuts them. A phrase is a run of 1 to 8 words between
// punctuation marks, with letters in it, at most 90 characters long, and
// without a number in front (a footnote, line or page number).
// ============================================================

/** A file's bytes as text: UTF-8, UTF-16 when it says so, else the old Windows encoding for Western languages */
export function decodeText(buf) {
  const wide = buf[0] === 0xff && buf[1] === 0xfe ? 'utf-16le' : buf[0] === 0xfe && buf[1] === 0xff ? 'utf-16be' : null;
  if (wide) return new TextDecoder(wide).decode(buf);
  if (buf.subarray(0, 4096).includes(0)) throw new Error('This isn’t a text file.');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

// the names HTML has for characters: these are U+00A0 to U+00FF in order, then a few on their own
const NAMED = new Map(`nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil
sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH
Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave
eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml`
  .split(/\s+/).map((name, i) => [name, String.fromCharCode(160 + i)]));
for (const [name, ch] of Object.entries({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š', Yuml: 'Ÿ',
  ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', lsaquo: '‹', rsaquo: '›', hellip: '…', bull: '•' })) NAMED.set(name, ch);
export const decodeEntities = (s) => s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z][a-z0-9]{1,31}));/gi, (all, dec, hex, name) => {
  const n = name ? 0 : dec ? Number(dec) : parseInt(hex, 16);
  return name ? NAMED.get(name) ?? ' ' : n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
});

// These read a text once from front to back, however odd it is: a mark that never closes ends the search for it, where a
// pattern would try again from every mark on.
/** Everything from `open` to `close` as `put` */
function without(text, open, close, put) {
  let out = '', from = 0;
  for (;;) {
    const a = text.indexOf(open, from), b = a < 0 ? -1 : text.indexOf(close, a + open.length);
    if (b < 0) return out + text.slice(from);
    out += text.slice(from, a) + put;
    from = b + close.length;
  }
}
/** Every <tag> as put(tag). A < that starts none stays, and with oneLine so does one whose > is on a later line */
function tagsAs(text, put, { oneLine = false } = {}) {
  let out = '', from = 0, end = -1, line = -1;
  for (let a = text.indexOf('<'); a >= 0; a = text.indexOf('<', a + 1)) {
    if (a < from || !/^(?:\/?[a-z]|[!?])/i.test(text.slice(a + 1, a + 3))) continue;
    if (end < a) end = text.indexOf('>', a);
    if (end < 0) break;
    if (oneLine && line < a) { line = text.indexOf('\n', a); if (line < 0) line = Infinity; }
    if (oneLine && line < end) continue;
    out += text.slice(from, a) + put(text.slice(a, end + 1));
    from = end + 1;
  }
  return out + text.slice(from);
}
/** A page without what isn't its text: footnote marks, scripts, drawings */
function withoutHidden(html) {
  const open = /<(head|script|style|sup|svg|math|rt|rp)\b[^>]{0,2000}>/gi, never = new Set();
  let out = '', from = 0;
  for (let m; (m = open.exec(html));) {
    const name = m[1].toLowerCase();
    if (never.has(name) || m[0].endsWith('/>')) continue;
    const close = new RegExp(`</${name}\\s*>`, 'gi');
    close.lastIndex = open.lastIndex;
    if (!close.exec(html)) { never.add(name); continue; }
    out += html.slice(from, m.index);
    from = open.lastIndex = close.lastIndex;
  }
  return out + html.slice(from);
}

const BLOCK = /^<\/?(?:p|div|h[1-6]|li|[uod]l|d[td]|t[rdh]|table|caption|section|article|aside|header|footer|blockquote|pre|fig(?:ure|caption)|address|nav|body|hr|br)\b/i;
/** A web page's text, one block to a line; footnote marks, scripts and drawings left out */
export const textOfHtml = (html) => decodeEntities(tagsAs(withoutHidden(without(html, '<!--', '-->', '')).replace(/\s+/g, ' '), (tag) => (BLOCK.test(tag) ? '\n' : '')));

/** Markdown's text: front matter, code, comments, pictures and embeds left out, links as the words they show */
export function textOfMarkdown(md) {
  let t = md
    .replace(/\r\n?/g, '\n')
    .replace(/^\uFEFF?---[ \t]*\n(?:[\s\S]*?\n)?(?:---|\.\.\.)[ \t]*(?:\n|$)/, '')
    .replace(/^[ \t]*(```+|~~~+)[\s\S]*?(?:^[ \t]*\1[`~]*[ \t]*$|$(?![\s\S]))/gm, '');
  t = without(without(t, '<!--', '-->', ' '), '%%', '%%', ' ')
    .replace(/^[ \t]*(?:>[ \t]*)+\[![^\]\n]{0,200}\][+-]?/gm, '')   // > [!note]
    .replace(/!\[\[[^\]\n]{0,1000}\]\]|!\[[^\]\n]{0,1000}\]\((?:data:[^()\n]*|[^)\n]{0,2000})\)/g, ' ')   // a picture can be all in its address
    .replace(/\[\[([^\]|\n]{0,1000})(?:\|([^\]\n]{0,1000}))?\]\]/g, (_, to, shown) => shown ?? to.split(/[#^]/).filter(Boolean).slice(0, 1).join('').split('/').at(-1))
    .replace(/\[\^[^\]\n]{0,1000}\]:?/g, ' ')
    .replace(/\[([^\]\n]{0,1000})\]\([^)\n]{0,2000}\)/g, '$1')
    .replace(/[ \t]\^[\w-]+[ \t]*$/gm, '');   // a block's own address, ^like-this
  return decodeEntities(tagsAs(without(t, '<sup>', '</sup>', ' '), () => ' ', { oneLine: true }));
}

/**
 * Lines that were broken to fit a page, put back together, so a phrase can run over the end of a line. A short line (a
 * heading, the end of a paragraph) keeps its break, and so does one before a list. Text with a paragraph to a line comes
 * back as it was; paged = every line is a printed one.
 */
export function unwrap(text, { paged = false } = {}) {
  const lines = text.split(/\r\n?|\n/).map((l) => l.trim());
  const lengths = lines.map((l) => l.length).filter(Boolean).sort((a, b) => a - b);
  const full = lengths[Math.floor(lengths.length * 0.8)] ?? 0;   // how long a full line is here
  if (!paged && (full < 40 || full > 120 || lengths.at(-1) > full * 1.5)) return text;
  let out = '';
  for (const [i, line] of lines.entries()) {
    const next = lines[i + 1];
    if (next && /\p{L}[-\u2010\u00ad]$/u.test(line) && /^\p{Ll}/u.test(next)) out += line.slice(0, -1);   // light-/house
    else out += !next || line.length < full * 0.6 || line[0] === '#' || /^(?:[-*+•>#|]|\d+[.)])/.test(next) ? `${line}\n` : `${line} `;
  }
  return out;
}

const MAX_WORDS = 8, MAX_CHARS = 90;
const clean = (text) => text.normalize('NFKC')
  .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, '')   // soft hyphens and other marks nobody sees
  .replace(/https?:\/\/\S+|www\.\S+/gi, '\n')
  .replace(/[*_`#>~=]+/g, ' ');
const SPLIT = /[.!?;:,()[\]{}"“”«»„—–…/\\|\t\n]|\s-+\s|(?:^|\s)['‘’]|['‘’](?=\s|$)/;
const EDGE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const LEAD_NUMBER = /^(?:\d[\d,.]*\s+)+/;   // 130 bridges over the abyss
/** The phrases in a text, in order (repeats included) */
export function phrasesOf(text) {
  const out = [];
  for (const raw of clean(text).split(SPLIT)) {
    if (!raw) continue;
    const one = raw.replace(/\s+/g, ' ').trim();
    if (one.length > 1000) continue;   // no phrase in there, and long rows of signs would keep EDGE busy
    const t = one.replace(EDGE, '').replace(LEAD_NUMBER, '').replace(EDGE, '');
    if (t.length < 2 || t.length > MAX_CHARS || !/\p{L}/u.test(t) || /\d{5}/.test(t)) continue;
    let n = 1;
    for (let i = 0; i < t.length; i++) if (t.charCodeAt(i) === 32) n++;
    if (n <= MAX_WORDS) out.push(t);
  }
  return out;
}
