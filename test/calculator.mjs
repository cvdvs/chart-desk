#!/usr/bin/env node
// ============================================================
// Chart Desk test suite, the Calculator: the ciphers against values worked out
// by a second program (scripts/cipher-fixture.py), the dictionary's builder,
// the readers for books and notes on files made here, the index and its search,
// the phrase card with its video and GIF, Draw, and the HTTP API.
//
//   node test/calculator.mjs
//
// Everything it saves goes to a throwaway folder. Exit 0 = everything green.
// ============================================================
import { readFileSync, writeFileSync, existsSync, readdirSync, rmSync, mkdirSync, mkdtempSync, symlinkSync, chmodSync, utimesSync, renameSync, statSync, realpathSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir, homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { deflateRawSync, gzipSync } from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';

let pass = 0;
const failures = [];
const ok = (cond, label) => { if (cond) pass++; else failures.push(label); };
const thrown = async (run) => { try { await run(); } catch (e) { return e; } return null; };

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const QA = realpathSync(mkdtempSync(join(tmpdir(), 'chartdesk-calculator-')));
process.env.CHARTDESK_GEMATRIA_DIR = join(QA, 'gematria');   // before anything reads it; the server started below gets both too
process.env.CHARTDESK_LIBRARY_DIR = join(QA, 'library');
process.on('exit', () => rmSync(QA, { recursive: true, force: true }));
const put = (rel, data) => { const f = join(QA, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, data); return f; };

const G = await import('../ui/gematria.js');
const D = await import('../lib/gematria/dict.mjs');
const S = await import('../lib/gematria/search.mjs');

// ————— 1 · the ciphers —————
{
  const fx = JSON.parse(readFileSync(join(ROOT, 'test/fixtures/ciphers.json'), 'utf8'));
  let off = [];
  for (const { text, values } of fx.phrases) {
    const got = G.calculate(text).values;
    for (const c of G.CIPHERS) if (got[c.key] !== values[c.key]) off.push(`${c.label} “${text.slice(0, 24)}” ${got[c.key]} ≠ ${values[c.key]}`);
  }
  ok(G.CIPHERS.length === 22 && fx.phrases.length >= 40 && fx.phrases.every((p) => Object.keys(p.values).length === 22) && !off.length,
    `ciphers: ${fx.phrases.length} phrases × 22 match a second program's values${off.length ? ` (${off.length} off: ${off.slice(0, 3).join('; ')})` : ''}`);
  off = Object.entries(fx.plexenomy).filter(([n, want]) => G.plexenomy(Number(n)) !== want).map(([n]) => n);
  const run = Array.from({ length: fx.plexenomyRun.to }, (_, i) => G.plexenomy(i + 1)).join('\n');
  ok(!off.length && createHash('sha256').update(run).digest('hex') === fx.plexenomyRun.sha256, `ciphers: plexenomy matches it too, on ${Object.keys(fx.plexenomy).length} numbers and all of 1–${fx.plexenomyRun.to}${off.length ? ` (off at ${off.slice(0, 5).join(', ')})` : ''}`);

  const PLAIN = { 'Ștefan și Țara': 'Stefan si Tara', 'S\u0326tefan': 'Stefan', 'Café crème, naïve façade.': 'Cafe creme, naive facade.', 'ÉLAN VITAL': 'elan vital',
    'Łódź': 'Lodz', 'Søren Æther': 'Soren Aether', 'Straße': 'Strasse', 'İzmir ışık': 'Izmir isik', 'Đorđe œuvre þing': 'Dorde oeuvre thing' };
  off = Object.entries(PLAIN).flatMap(([a, b]) => G.CIPHERS.filter((c) => G.valueOf(a, c.key) !== G.valueOf(b, c.key)).map((c) => `${a} in ${c.label}`));
  ok(!off.length && G.wordValues('Ștefan și', 'aq').map((w) => w.word).join() === 'Ștefan,și' && G.calculate('Ștefan').letters === 6,
    `ciphers: an accented letter counts as its plain one in all 22, and the phrase stays as it was typed${off.length ? ` (off: ${off.slice(0, 4).join('; ')})` : ''}`);
  ok(['ψῆφος', 'мир', '✦ 🜁'].every((t) => G.valueOf(t, 'aq') === 0), 'ciphers: other alphabets and signs count nothing');
  ok(G.CIPHERS.every((c) => G.valueOf('\ufb01nal o\ufb03ce', c.key) === G.valueOf('final office', c.key) && G.valueOf('\uff21\uff31 \uff11\uff12', c.key) === G.valueOf('AQ 12', c.key)), 'ciphers: ﬁ printed as one sign counts as f and i, and wide letters as plain ones');
  let seed = 7;
  const roll = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; }, signs = [...'abcdefghijklmnopqrstuvwxyz0123456789  -é'], text = (n) => Array.from({ length: n }, () => signs[roll(signs.length)]).join('');
  off = ['xc', 'xca'].flatMap((key) => [0, 1, 2, 3, 7, 12, 40].flatMap((m) => { const start = text(m), after = G.xenoWith(start, key); return Array.from({ length: 300 }, () => text(roll(14))).filter((e) => after(e) !== G.valueOf(`${start} ${e}`, key)); }));
  ok(!off.length, `ciphers: XC and XCA counted from the ending alone give what the whole phrase gives${off.length ? ` (${off.length} off, first after “${off[0]}”)` : ''}`);
  const one = G.calculate('something is ot wh');
  ok(one.values.aq === 339 && one.letters === 15 && one.words === 4 && G.wordValues('something is ot wh', 'aq').map((w) => w.value).join('·') === '191·46·53·49', 'ciphers: letters, words, and each word’s share');
  ok(G.CIPHERS.every((c) => [c.key, c.label, c.name].every((n) => G.cipherOf(n) === c)) && G.cipherOf('numeric qwerty')?.key === 'nq' && G.cipherOf('nope') === null, 'ciphers: each one answers to its key, its label and its full name');
  ok(G.isRepdigit(111) && G.isRepdigit(9999) && !G.isRepdigit(11) && !G.isRepdigit(1110), 'ciphers: repdigits from three digits up');
  let odd = 0;
  for (let n = 0; n <= 5000; n++) { const c = G.digitChain(n); if (c[0] !== n || c.at(-1) > 9 || c.some((x, i) => i && x !== [...String(c[i - 1])].reduce((s, d) => s + Number(d), 0))) odd++; }
  ok(!odd && G.ZONES.length === 10 && Object.values(G.ZONES[6]).join() === '6,Warp,6::3,Djynxx,Warp,Gt-21', 'ciphers: digits summed down to one, and the zone it lands in');

  // the search box
  const rs = (q, targets) => G.readSearch(q, targets ? { targets } : {}), pairs = (p) => p.conditions?.map((c) => `${c.key} ${c.value}`).join();
  ok(rs('harbor').mode === 'text' && rs('harbor').query === 'harbor', 'search box: a phrase alone searches by its start');
  ok(pairs(rs('73, 108')) === 'aq 73,ordinal 108' && pairs(rs('*, 108')) === 'ordinal 108' && pairs(rs('AQ=73, NQ=108')) === 'aq 73,nq 108', 'search box: values in the order of the tiles, * skips one, or each with its cipher');
  ok(pairs(rs('5,637')) === 'aq 5637' && pairs(rs('93,57')) === 'aq 93,ordinal 57' && pairs(rs('456,123')) === 'aq 456,ordinal 123' && pairs(rs('AQ=5,637, NQ=108')) === 'aq 5637,nq 108' && rs('AQ=93,57').error
    && rs('people', [{ key: 'aq', value: '5,555' }]).goals[0].target === 5555 && G.whole('1,234,567') === 1234567 && G.whole('12,34') === null && G.whole('') === null, 'search box: a comma inside a number, as the tiles write it, is not a list');
  ok(/^AQ is at 123 already/.test(rs('people', [{ key: 'aq', value: '50' }]).description) && rs('people', [{ key: 'aq', value: '50' }]).error && !rs('people', [{ key: 'based-atlanteanism', value: '-900' }]).error && !rs('people', [{ key: 'xca', value: '3' }]).error,
    'search box: a target the phrase has already passed is said, in the ciphers that only add');
  const plan = rs('people seek to seek', [{ key: 'aq', value: '555' }, { key: 'standard', value: '1000' }]);
  ok(plan.mode === 'complete' && plan.goals.map((g) => `${g.key} ${g.needed}`).join() === 'aq 227,standard 240', 'search box: with targets it plans completions, and says what is still needed');
  ok(/^AQ is at 123 already, and an ending can only add/.test(rs('people', [{ key: 'aq', value: '123' }]).description) && /^To reach AQ 5,637, add 5,514$/.test(rs('people', [{ key: 'aq', value: '5637' }]).description), 'search box: a target the phrase is at already is said too, and long numbers have their comma');
  ok(rs('Ștefan', [{ key: 'aq', value: '333' }]).goals[0].needed === 333 - G.valueOf('Stefan', 'aq'), 'search box: a target counts the accented letters already typed');
  ok(rs('zz=5').error && rs('AQ=x').error && rs('people', [{ key: 'nope', value: '5' }]).error && rs('').mode === null, 'search box: what it can’t read is said');

  // the letter chart and the number facts
  const flat = (k) => G.letterChart(k).flat(), sample = 'something is ot wh 2026 harbor light';
  const charted = G.CIPHERS.filter((c) => G.letterChart(c.key)), unfair = charted.filter((c) => {
    const m = new Map(flat(c.key).map((x) => [x.ch, x.value]));
    return Array.from(sample).reduce((s, ch) => s + (m.get(ch) ?? 0), 0) !== G.valueOf(sample, c.key);
  });
  ok(!unfair.length && charted.length === 20 && G.letterChart('xc') === null && G.letterChart('xca') === null, `letter values: every chart adds up to the phrase’s value, in all but the two ciphers that read pairs${unfair.length ? ` (off: ${unfair.map((c) => c.key).join(', ')})` : ''}`);
  ok(flat('qwerty').map((x) => x.value).join() === Array.from({ length: 26 }, (_, i) => i + 1).join() && flat('aq').map((x) => x.value).join() === Array.from({ length: 36 }, (_, i) => i).join(), 'letter values: in the order that shows the pattern (the keyboard for QWERTY, 0 to z for AQ)');
  const nf = G.numberFacts;
  ok(JSON.stringify(nf(219).factors) === '[[3,1],[73,1]]' && !nf(219).prime && nf(73).prime && nf(73).nthPrime === 21 && nf(666).triangular === 36 && nf(36).square === 6 && nf(-81).square === 9 && nf(0).factors.length === 0 && !nf(1).prime, 'number facts: factors, primes, squares and triangles');
  let count = 0;
  for (let n = 2; n <= 4523; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (prime) count++; }
  ok(nf(4523).prime && nf(4523).nthPrime === count, `number facts: which prime it is, counted (4523 is the ${count}th)`);
}

// ————— 2 · the dictionary, and its builder on a stand-in for the download —————
{
  const TH = await import('../lib/gematria/theme.mjs');
  const B = await import('../scripts/build-dictionary.mjs');
  const words = D.readWordList(), at = (w) => words.indexOf(w);
  const own = D.makeDictionary();
  ok(words.length === 310631 && words.every((w, i) => !i || words[i - 1] < w) && own.info().words === words.length && own.pos(words.length)[at('river')].includes('n') && own.theme(words.length),
    'dictionary: the word list is whole and in order, and its Wiktionary files line up with it');
  ok(own.meaning(' River ').meanings[0][0] === 'n' && own.meaning('River').url === 'https://en.wiktionary.org/wiki/river' && own.meaning('constructor').meanings?.length !== 0 && own.meaning('zzzq').meanings === null,
    'dictionary: a word’s senses, its page, and nothing for a word it doesn’t know');

  const sense = (g, tags) => ({ glosses: [g], ...(tags ? { tags } : {}) });
  const en = (word, pos, ...senses) => ({ word, pos, lang_code: 'en', senses });
  const entries = [
    en('ember', 'noun', sense('A glowing piece of coal or wood from a fire.'), sense('Smoldering ash.')), en('ember', 'adj', sense('Of the Ember days, four times a year.')), en('Ember', 'name', sense('A given name.')),
    en('flame', 'noun', sense('The visible burning part of a fire.')), en('flame', 'verb', sense('To burn with a flame.')), en('pineapple', 'noun', sense('A tropical fruit with sweet yellow flesh.')),
    en('beer', 'noun', sense('An alcoholic drink brewed from malt and hops.')), en('drink', 'noun', sense('A beverage.')), en('drink', 'verb', sense('To swallow a liquid.')),
    en('quick', 'adj', sense('Moving fast.'), sense('Alive.', ['obsolete']), sense('Clever.')), en('abranchialism', 'noun', sense('The condition of having no gills.')),
    { ...en('braise', 'noun', sense('Embers.')), lang_code: 'fr' }, en('hyperstition', 'noun', sense('A fiction that makes itself real.')),
  ];
  const DICT = join(QA, 'dict'), src = put('stand-in.jsonl.gz', gzipSync(`${entries.map((e) => JSON.stringify(e)).join('\n')}\nnot json\n`));
  put('dict/words.txt', `${words.join('\n')}\n`); put('dict/README.md', 'kept'); put('dict/defs/zz.json', '{}');
  const { files, info } = await B.build({ source: src, words, quiet: true });
  B.install(files, DICT);
  const pos = readFileSync(join(DICT, 'pos.txt'), 'utf8').split('\n'), defs = (k) => JSON.parse(readFileSync(join(DICT, 'defs', `${k}.json`), 'utf8'));
  ok(pos.length === words.length + 1 && pos[at('ember')] === 'na' && pos[at('flame')] === 'nv' && pos[at('apple')] === '', 'dictionary builder: a line of parts of speech for every word');
  ok(defs('em').ember.map((d) => d[0]).join('') === 'nna' && defs('qu').quick.map((d) => d[1]).join('|') === 'Moving fast.|Clever.' && !existsSync(join(DICT, 'defs/hy.json')) && !existsSync(join(DICT, 'defs/br.json')),
    'dictionary builder: names, other languages, unknown words and a later obsolete sense are left out');
  ok(info.tagged === 7 && info.defined === 7 && info.entriesRead === 14 && /^[0-9a-f]{64}$/.test(info.sourceSha256) && readFileSync(join(DICT, 'README.md'), 'utf8') === 'kept' && existsSync(join(DICT, 'words.txt')) && !existsSync(join(DICT, 'defs/zz.json'))
    && !readdirSync(QA).some((f) => /^dict\./.test(f)), 'dictionary builder: the new files go in whole, the word list and the README stay');
  const before = readFileSync(join(DICT, 'built.json'), 'utf8'), swap = (more) => put('dict/built.json', JSON.stringify({ ...JSON.parse(before), ...more }));
  swap({ defined: 100 });
  const few = await thrown(() => B.install(files, DICT)), cut = put('cut.jsonl.gz', gzipSync('{"word":"ember"}\n'.repeat(5000)).subarray(0, 60)), page = put('page.jsonl.gz', '<html>Not found</html>');
  ok(/only 7 words a meaning, and the dictionary here has 100/.test(few?.message) && JSON.parse(readFileSync(join(DICT, 'built.json'), 'utf8')).defined === 100 && /cut short/.test((await thrown(() => B.build({ source: cut, words, quiet: true })))?.message)
    && /isn’t the \.jsonl\.gz/.test((await thrown(() => B.build({ source: page, words, quiet: true })))?.message) && !readdirSync(QA).some((f) => /^dict\./.test(f)), 'dictionary builder: a wrong, a cut or a much smaller download changes nothing and says why');
  put('dict/built.json', before);
  ok(D.shardOf('Éclair') === 'ec' && D.shardOf('a') === 'a_' && TH.stem('burning') === 'burn' && TH.stemsOf('The tropical drinks of the islands').join() === 'trop,drink,island', 'dictionary: the file a word’s meaning is in, and its stems');

  const f = S.makeSearch({ listProfiles: () => [], dictDir: DICT }), words1 = { from: ['words'] };
  let r = f.search(G.readSearch('ember'), { ...words1, pos: 'a' });
  ok(r.total === 1 && r.results[0].pos === 'na' && f.search(G.readSearch('ember'), { ...words1, pos: 'v' }).total === 0, 'grammar: pos=a keeps what can be an adjective, pos=v leaves it out');
  r = f.search(G.readSearch('be'), { ...words1, theme: 'drink', limit: 5 });
  ok(r.results[0].text === 'beer' && r.results[0].close > r.results[1].close && r.total > 1000, 'Closest to: beer, defined as a drink, leads the be… words');
  r = f.search(G.readSearch('people seek to seek', { targets: [{ key: 'aq', value: '555' }] }), { ...words1, pos: 'n' });
  ok(r.results.some((x) => x.ending === 'abranchialism') && r.results.every((x) => x.pos.includes('n')), 'grammar: in completions it reads the ending');
  const bare = S.makeSearch({ listProfiles: () => [], dictDir: join(QA, 'no-dictionary') });
  ok((await thrown(() => bare.search(G.readSearch('ember'), { pos: 'n' })))?.status === 503 && bare.search(G.readSearch('ember')).total === 0 && bare.meaning('ember') === null, 'dictionary: without its files a search goes on, and what needs them says so (503)');
}

// ————— 3 · from a file to its phrases —————
// a zip as any program writes one, enough of an EPUB around it, and a PDF by hand
const zip = (files) => {
  const parts = [], list = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), raw = Buffer.from(text), data = raw.length > 200 ? deflateRawSync(raw) : raw, head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); entry.writeUInt32LE(0x02014b50, 0);
    for (const [b, o] of [[head, 8], [entry, 10]]) { b.writeUInt16LE(data === raw ? 0 : 8, o); b.writeUInt32LE(data.length, o + 10); b.writeUInt32LE(raw.length, o + 14); b.writeUInt16LE(n.length, o + 18); }
    entry.writeUInt32LE(at, 42);
    parts.push(head, n, data); list.push(entry, n);
    at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(list.length / 2, 8); end.writeUInt16LE(list.length / 2, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
};
const page = (body) => `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>not this</title><style>p{color:red}</style></head><body>${body}</body></html>`;
const epub = ({ title, author, files, spine, extra = '', more = {} }) => zip({
  mimetype: 'application/epub+zip', 'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
  'OEBPS/book.opf': `<package><metadata><dc:title>${title}</dc:title><dc:creator>${author}</dc:creator></metadata><manifest>${extra}${spine.map((f, i) => `<item id="i${i}" href="${encodeURI(f)}" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${spine.map((f, i) => `<itemref idref="i${i}"/>`).join('')}</spine></package>`,
  ...Object.fromEntries(Object.entries(files).map(([n, t]) => [`OEBPS/${n}`, t])), ...more,
});
const SALT = epub({
  title: 'The Salt Garden &amp; Other Tides', author: 'Nadia Fournier', spine: ['cover.xhtml', 'text/one.xhtml', 'text/chapter two.xhtml', 'rights.xhtml'], extra: '<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>',
  files: {
    'nav.xhtml': page('<nav epub:type="toc"><ol><li><a href="cover.xhtml">Cover</a></li><li><a href="text/one.xhtml">1. The Tide Table</a></li><li><a href="text/chapter%20two.xhtml">2. Grădina de sare</a></li><li><a href="rights.xhtml">Copyright</a></li></ol></nav><nav epub:type="landmarks"><ol><li><a href="text/one.xhtml">Start here</a></li></ol></nav>'),
    'cover.xhtml': page('<p>Cover words</p>'), 'rights.xhtml': page('<p>All rights to nobody</p>'),
    'text/one.xhtml': page(`<h1>The Tide Table</h1><p>A <i>phosphor</i>escent mor&#8203;ning<sup>12</sup> &mdash; caf&eacute; lights</p><p>${'The tide keeps its own calendar. '.repeat(20)}</p>`),
    'text/chapter two.xhtml': page('<h2>Grădina de sare</h2><p>Țărmul își păstrează lumina; „marea știe numele tău”.</p>'),
  },
});
const LANTERNS = epub({
  title: 'Two Lanterns', author: 'River Okafor', spine: ['a.html', 'b.html', 'license.html'], extra: '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
  files: {
    'toc.ncx': `<ncx><navMap>${[['I. West', 'a.html#one'], ['II. East', 'a.html#two'], ['THE FULL PROJECT GUTENBERG LICENSE', 'license.html']].map(([t, src]) => `<navPoint><navLabel><text>${t}</text></navLabel><content src="${src}"/></navPoint>`).join('')}</navMap></ncx>`,
    'a.html': page('<h1>Two Lanterns</h1><p>A preface before anything</p><h2 id="one">I</h2><p>The first flame leaned west</p><h2 id="two">II</h2><p>The second flame leaned east</p>'),
    'b.html': page('<p>A page the contents never mention</p>'), 'license.html': page('<p>License words nobody looks for</p>'),
  },
});
const pdf = (pages) => {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (const [i, lines] of pages.entries()) {
    const draw = `10 10 100 100 re f\nBT /F1 12 Tf 72 700 Td 16 TL ${lines.map((l) => `(${l.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  }
  let out = '%PDF-1.4\n';
  const at = objects.map((o, i) => { const here = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return here; });
  return Buffer.from(`${out}xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${at.length + 1} /Root 1 0 R >>\nstartxref\n${out.length}\n%%EOF\n`, 'latin1');
};
const has = (cmd) => !spawnSync(cmd, ['-v'], { stdio: 'ignore' }).error;
const PDF_READERS = [...(process.platform === 'darwin' ? [true] : []), ...(has('pdftotext') ? [false] : [])];   // the Mac's own, and pdftotext
{
  const T = await import('../lib/gematria/text.mjs');
  const { openZip } = await import('../lib/gematria/zip.mjs');
  const { readEpub } = await import('../lib/gematria/epub.mjs');
  const { readPdf } = await import('../lib/gematria/pdf.mjs');
  const md = (t) => T.phrasesOf(T.textOfMarkdown(t)).join('|');
  ok(md('The night market opens. 130 bridges over the canal; a <sup>12</sup> footnote.') === 'The night market opens|bridges over the canal|a footnote' && T.phrasesOf('one two three four five six seven eight nine').length === 0
    && T.phrasesOf('one two three four five six seven eight').length === 1 && md('ISBN 9781578634804, x, [a link](https://example.com/a), ![pic](i.png) “quoted words”') === 'a link|quoted words',
    'phrases: 1 to 8 words between punctuation, without footnotes, numbers in front, links or pictures');
  ok(md('---\ntags: [a]\n---\n# The tower\nSome [[Black Sun|dark sun]] and [[Folder/Page Name#Part]].\n![[picture.png]]\n> [!note] A callout\n> with a line\n\n- [ ] a task\n```js\nconst x = 1;\n```\nafter it %% hidden %% goes on ^abc-1\nA note[^1] here\n| Cell one | Cell two |\n|---|---|')
    === 'The tower|Some dark sun and Page Name|A callout|with a line|a task|after it goes on|A note here|Cell one|Cell two', 'phrases: a note without its front matter, code, comments, embeds and link marks');
  const odd = ['[[a ', '![[a ', '[a ', 'a <b ', '<!-- a ', '%% a ', '<sup> a ', '- ', '🌙'], t0 = Date.now();
  for (const x of odd) md(`a${x.repeat(240e3 / x.length)}b`);
  for (const x of ['<a ', '<p ', '<sup>', '<style ', '<!-- ']) T.phrasesOf(T.textOfHtml(x.repeat(240e3 / x.length)));
  ok(Date.now() - t0 < 6000 && md('a < b and <b>bold</b>, 3 <4') === 'a < b and bold' && md(`![](data:image/png;base64,${'A'.repeat(5000)}) after the picture`) === 'after the picture', `phrases: marks that never close don’t hold up the reading (${Date.now() - t0} ms)`);
  ok(T.phrasesOf(T.textOfHtml(page('<h1>One</h1><p>It <i>was</i> un<b>real</b>,\nsaid&nbsp;River&mdash;caf&eacute;<sup>3</sup> &#537;i hyper&shy;stition</p><script>no()</script>'))).join('|') === 'One|It was unreal|said River|café și hyperstition', 'phrases: a web page’s text, a block to a line');
  const wrapped = 'THE TOWER\n\nThe old tower stood at the end of the road, and nobody who lived in the\nvillage could say who had built it or why its only window looked toward the\nsea. In winter the light inside it burned all night long like a light-\nhouse for the lost.\nShort line\n', list = 'Buy milk\nCall River\nThe sea at night';
  ok(/looked toward the sea\. .*like a lighthouse for the lost\.\nShort line/.test(T.unwrap(wrapped)) && T.unwrap(wrapped).startsWith('THE TOWER\n') && T.unwrap(list) === list && T.unwrap(`${'word '.repeat(80)}\nShort`) === `${'word '.repeat(80)}\nShort`,
    'phrases: lines broken to fit a page are put back together, a list and long paragraphs stay as they are');
  ok(T.decodeText(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Țară', 'utf16le')])) === 'Țară' && T.decodeText(Buffer.from([0x63, 0x61, 0x66, 0xe9])) === 'café' && (await thrown(() => T.decodeText(Buffer.from([1, 0, 2]))))?.message === 'This isn’t a text file.', 'phrases: UTF-16 and old Windows text read right, and a file that isn’t text says so');

  const salt = readEpub(SALT), two = readEpub(LANTERNS);
  ok(salt.title === 'The Salt Garden & Other Tides' && salt.author === 'Nadia Fournier' && salt.parts.map((p) => p.name).join('|') === '1. The Tide Table|2. Grădina de sare'
    && T.phrasesOf(salt.parts[0].text).slice(0, 3).join('|') === 'The Tide Table|A phosphorescent morning|café lights' && T.phrasesOf(salt.parts[1].text).at(-1) === 'marea știe numele tău', 'EPUB: title, author and chapters in reading order, without the cover and the copyright page');
  ok(two.parts.map((p) => `${p.name}: ${T.phrasesOf(p.text).at(-1)}`).join('|') === ': A preface before anything|I. West: The first flame leaned west|II. East: A page the contents never mention', 'EPUB: an older book, two chapters in one file, a page its contents don’t name');
  const said = async (buf) => (await thrown(() => readEpub(buf)))?.message ?? '';
  const scratched = Buffer.from(SALT); scratched.fill(0xff, SALT.indexOf('text/one.xhtml') + 14, SALT.indexOf('text/one.xhtml') + 40);
  ok(/damaged/.test(await said(SALT.subarray(0, SALT.length >> 1))) && /damaged/.test(await said(scratched)) && /damaged/.test(await said(Buffer.from('hello'))) && /isn’t an EPUB/.test(await said(zip({ 'a.txt': 'x' }))), 'EPUB: a cut, a scratched, a made-up file and any other zip are refused in words');
  const locked = epub({ title: 'x', author: 'y', spine: ['a.html'], files: { 'a.html': 'zzz' }, more: { 'META-INF/encryption.xml': '<encryption><CipherReference URI="OEBPS/a.html"/></encryption>' } });
  ok(/DRM/.test(await said(locked)) && /may be pictures/.test(await said(epub({ title: 'x', author: 'y', spine: ['a.html'], files: { 'a.html': page('<img src="1.jpg"/>') } }))), 'EPUB: a book locked by its shop, or made of pictures, says so');
  const bomb = zip({ 'big.html': ' '.repeat(70e6) }), far = zip({ '../../out.html': 'x'.repeat(300) });
  ok(bomb.length < 1e6 && /more than a book should hold/.test((await thrown(() => openZip(bomb).read('big.html')))?.message) && openZip(far).names[0] === '../../out.html' && openZip(far).read('/etc/hosts') === null, 'EPUB: unpacking stops at a limit, and a name in the archive never leaves it');

  const two1 = pdf([['The Counting House', 'The lighthouse keeper counted every ship.'], ['Nobody asked him why.']]);
  for (const mac of PDF_READERS) {
    const by = mac ? 'PDFKit' : 'pdftotext', read = (name, data) => readPdf(put(`pdf/${name}.pdf`, data), { mac });
    const pages = await read('two', two1);
    ok(pages.length === 2 && T.phrasesOf(T.unwrap(pages[0], { paged: true })).join('|') === 'The Counting House|The lighthouse keeper counted every ship' && T.phrasesOf(pages[1]).join() === 'Nobody asked him why', `PDF: its text page by page (${by})`);
    const [, ro] = await readPdf(join(ROOT, 'test/fixtures/two-pages.pdf'), { mac });
    ok(['Șapte frați și o înțelepciune veche', 'vântul știe drumul', 'Pădurea adâncă ascunde un râu'].every((p) => T.phrasesOf(T.unwrap(ro, { paged: true })).includes(p)), `PDF: accents, and words broken at the end of a line (${by})`);
    ok(/is a scan.*OCR/.test((await thrown(() => read('scan', pdf([[], []]))))?.message) && /damaged/.test((await thrown(() => read('bad', two1.subarray(0, 300))))?.message) && (await thrown(() => readPdf(join(QA, 'gone.pdf'), { mac })))?.code === 'ENOENT', `PDF: a scan, a damaged file and a missing one are told apart (${by})`);
  }
  const { PATH } = process.env;
  process.env.PATH = join(QA, 'nothing-here');
  ok(/needs pdftotext.*poppler/i.test((await thrown(() => readPdf(join(QA, 'pdf/two.pdf'), { mac: false })))?.message ?? (PDF_READERS.length ? '' : 'needs pdftotext poppler')), 'PDF: without a program to read them, it says what to install');
  process.env.PATH = PATH;
}

// ————— 4 · added folders, and the index —————
const VAULT = join(QA, 'My Vault');
{
  const F = await import('../lib/gematria/folder.mjs');
  const L = await import('../lib/gematria/library.mjs');
  const { buildLibrary } = await import('../lib/gematria/library-build.mjs');
  put('My Vault/.obsidian/hidden.md', 'hidden words'); put('My Vault/.trash/old.md', 'thrown words'); put('My Vault/node_modules/x/README.md', 'module words');
  put('My Vault/Dreams/The Tower at Noon.md', '---\ntags: [dream]\n---\nA tower made of [[Salt Garden|salt]].\nThe bell under the lake.\n');
  put('My Vault/Dreams/Șarpele și luna.md', 'Șarpele doarme sub lună; o față necunoscută îmi vorbește.');
  put('My Vault/list.txt', 'buy candles\ncall the harbor\n');
  put('My Vault/picture.png', 'x');
  put('My Vault/Books/salt.epub', SALT);
  put('My Vault/Books/the_time_table_md/README.md', '# The Time Table — Markdown export\n\n_by Okafor, River [okafor]_\n\n- `supporting_sections/01_Contents.md` — Contents\n- `chapters/01_Clock.md` — The Clock &amp; the Key\n- `chapters/02_Door.md` — The Door\n');
  put('My Vault/Books/the_time_table_md/supporting_sections/01_Contents.md', 'words of the contents'); put('My Vault/Books/the_time_table_md/chapters/01_Clock.md', '## Page 12\n\nThe clock had opinions. The bell under the lake!'); put('My Vault/Books/the_time_table_md/chapters/02_Door.md', 'Every door is a slow clock.');
  put('outside/secret.md', 'secret words outside');
  let links = true;
  try { symlinkSync('..', join(VAULT, 'loop')); symlinkSync(join(QA, 'outside/secret.md'), join(VAULT, 'link.md')); } catch { links = false; }   // Windows wants a permission for it

  const got = F.scan(VAULT);
  ok(got.found.map((f) => `${f.kind} ${f.rel}`).join('|') === 'file Books/salt.epub|shelf Books/the_time_table_md|note Dreams/The Tower at Noon.md|note Dreams/Șarpele și luna.md|note list.txt' && !got.problems.length,
    `folders: notes and books are found, hidden folders, node_modules${links ? ' and links' : ''} are not followed`);
  const refused = async (p) => { const e = await thrown(() => F.folderAt(p)); return e?.status === 400 ? e.message : ''; };
  const slashed = VAULT.replace(/ /g, '\\ ');
  ok(F.folderAt(` ${VAULT}/ `) === VAULT && F.folderAt(`"${VAULT}"`) === VAULT && (process.platform === 'win32' || (F.folderAt(slashed) === VAULT && F.folderAt(`file://${encodeURI(VAULT)}`) === VAULT)), 'folders: a path as people paste one (quotes, a slash at its end, escaped spaces, file://)');
  ok(/whole path/.test(await refused('notes')) && /whole path/.test(await refused('')) && /no folder at/.test(await refused(join(QA, 'nope'))) && /a file, not a folder/.test(await refused(join(VAULT, 'list.txt')))
    && /everything/.test(await refused('~')) && /everything/.test(await refused(homedir())) && /everything/.test(await refused(dirname(homedir()))) && /everything/.test(await refused('/'))
    && /own folder/.test(await refused(ROOT)) && /own folder/.test(await refused(join(ROOT, 'data'))) && (!existsSync(`/System/Volumes/Data${homedir()}`) || /everything/.test(await refused(`/System/Volumes/Data${homedir()}`))), 'folders: half a path, a missing one, a file, the home folder, what holds it and Chart Desk’s own are refused in words');
  ok(F.pretty('the_salt-garden.epub') === 'The salt-garden' && F.pretty('țara-de-sus.md') === 'Țara de sus' && F.chaptersOf('intro\n# One\na\n## Two\nb\n### not this\n# Index\nc').map((c) => c.name).join('|') === '|One|Two', 'folders: a file name as a title, a Markdown file’s headings as chapters');

  const INDEX = join(QA, 'index'), FILES = join(QA, 'files');
  put('files/plain.md', '# First part\nAlpha words here.\n# Second part\nThe bell under the lake.'); put('files/two lanterns.epub', LANTERNS); put('files/broken.epub', 'hello');
  const shelves = [{ id: 'files', name: 'Your files', path: FILES, single: true }, { id: 'my-vault', name: 'My Vault', path: VAULT }];
  const told = [], notes = [], build = (more = {}) => { told.length = notes.length = 0; return buildLibrary({ shelves, dir: INDEX, tell: (t) => { if (t.note) notes.push(t.here[0]); else told.push(t.title); }, ...more }); };
  const info = await build(), line = (i, text) => readFileSync(join(INDEX, i.file), 'utf8').split('\n').find((l) => l.startsWith(`${text}\t`));
  const book = (i, id) => i.books.find((b) => b.id === id), place = (i, id, ch) => `${i.books.findIndex((b) => b.id === id).toString(36)}:${ch}`;
  ok(info.books.length === 6 && info.shelves.map((s) => `${s.name} ${s.books}`).join() === 'Your files 2,My Vault 3' && info.books.find((b) => b.key === 'files/broken.epub').why.includes('damaged') && !book(info, 'broken'), 'index: a book for each file, one for all the notes of a folder; a broken file is named and stops nothing');
  ok(book(info, 'my-vault').chapters.join('|') === 'Dreams/The Tower at Noon|Dreams/Șarpele și luna|list' && book(info, 'plain').chapters.join('|') === 'First part|Second part' && book(info, 'the-time-table').author === 'Okafor, River' && book(info, 'the-time-table').chapters.join('|') === 'The Clock & the Key|The Door',
    'index: each note is a chapter, and a book from obsidian-bookshelf keeps its title, author and chapters');
  ok(line(info, 'The bell under the lake') === `The bell under the lake\t${[place(info, 'plain', 1), place(info, 'my-vault', 0), place(info, 'the-time-table', 0)].join()}` && line(info, 'The Tower at Noon') && !/hidden|thrown|module|secret|words of the contents|Page 12/.test(readFileSync(join(INDEX, info.file), 'utf8')),
    'index: a phrase once, with every book and chapter it is in, a note’s name among them');
  const keys = readFileSync(join(INDEX, info.file), 'utf8').trimEnd().split('\n').map((l) => l.split('\t')[0].toLowerCase());
  ok(keys.length === info.phrases && keys.every((k, i) => !i || keys[i - 1] < k) && readdirSync(INDEX).length === 2 && !JSON.stringify(info).includes(QA), 'index: sorted, two files, and no path of yours in it');

  // read again: only what changed
  const same = (a, b) => readFileSync(join(INDEX, a.file), 'utf8') === b, before = readFileSync(join(INDEX, info.file), 'utf8');
  ok(notes.join('|') === 'my-vault/Dreams/The Tower at Noon.md|my-vault/Dreams/Șarpele și luna.md|my-vault/list.txt', 'index: each note is told before it is read, so one that hangs is known by name');
  const second = await build();
  ok(!told.length && same(second, before) && JSON.stringify(second.books) === JSON.stringify(info.books), 'read again: nothing changed, so nothing is read, the broken file neither');
  await build({ retry: true });
  ok(told.join() === 'Broken', 'read again: asked for with the button, the broken file is tried once more');
  const hung = await build({ skip: [['my-vault/list.txt']], dir: join(QA, 'index3') }), after = await build({ dir: join(QA, 'index3') });
  ok(hung.problems.length === 1 && hung.problems[0].shelf === 'my-vault' && hung.problems[0].file === 'list.txt' && /stopped at this one/.test(hung.problems[0].why) && book(hung, 'my-vault').chapters.length === 3 && !told.length && after.problems.length === 1
    && !readFileSync(join(QA, 'index3', after.file), 'utf8').includes('call the harbor') && !(await build({ dir: join(QA, 'index3'), retry: true })).problems.length && told.join() === 'Broken,My Vault', 'read again: a note that hung is left out by name, the others are found, and the button tries it again');
  // the same note again after a restart, when only another one changed; and a folder with more in it than the search holds
  {
    const dir = join(QA, 'index4'), one = (more) => buildLibrary({ shelves: [{ id: 'held', name: 'Held', path: join(QA, 'Held') }], dir, ...more });
    put('Held/a.md', 'first words of a'); put('Held/b.md', 'the note that hangs'); put('Held/c.md', 'last words of c');
    const early = await one({ skip: [['held/b.md', 'as it was when it hung']] });
    rmSync(dir, { recursive: true });
    await one({ skip: [['held/b.md']] });
    put('Held/a.md', 'first words of a, changed since');
    const later = await one(), text = readFileSync(join(dir, later.file), 'utf8');
    put('Held/b.md', 'the note that hung, mended');
    const mended = await one();
    ok(!early.problems.length, 'index: a note mended before the reading starts over is read');
    ok(later.problems.map((p) => p.file).join() === 'b.md' && text.includes('changed since') && !text.includes('hangs') && !mended.problems.length && readFileSync(join(dir, mended.file), 'utf8').includes('mended'), 'read again: a note that hung isn’t tried again until it changes, also after a restart');
    const full = await buildLibrary({ shelves: [{ id: 'held', name: 'Held', path: join(QA, 'Held') }], dir: join(QA, 'index5'), most: 3 });
    ok(full.books[0].mark && full.books[0].chapters.length === 3 && full.problems.length === new Set(full.problems.map((p) => p.file)).size && full.problems.every((p) => /search is full: on this computer it holds 3 phrases/.test(p.why)) && full.problems.at(-1).file === 'c.md' && readFileSync(join(QA, 'index5', full.file), 'utf8').includes('first words of a'), 'index: when the search gets full inside a folder, the notes that fitted are found and the others are named');
  }
  // the search gets full in the middle of a book: what was read of it is found, and with more room the button reads the rest
  {
    put('Long/a.txt', 'One lamp. Two lamps. Three lamps. Four lamps.'); put('Long/b.txt', 'Another book.'); put('Greek/a.txt', 'Ένα φως. Δύο φως. Τρία φως. Επτά φως.'); put('Latin/a.txt', 'One lamp. Two lamp. Six lamps. Ten lamp.');
    const dir = join(QA, 'index6'), long = (more) => buildLibrary({ shelves: [{ id: 'files', name: 'Your files', path: join(QA, 'Long'), single: true }], dir, ...more });
    const cut = await long({ most: 2 }), text = readFileSync(join(dir, cut.file), 'utf8'), [a, b] = cut.books, still = await long({ most: 2 }), whole = await long({ retry: true });
    ok(a.mark && a.phrases === 2 && /^Only part of it fits\. .* holds 2 phrases/.test(a.why) && !b.mark && /holds 2 phrases/.test(b.why) && /one lamp\t/i.test(text) && !/three lamps/i.test(text) && still.books[0].why === a.why
      && whole.phrases === 5 && !whole.books.some((x) => x.why), 'index: when the search gets full inside a book, the part that fitted is found, and the button reads the rest once there is room');
    const fits = async (name) => (await buildLibrary({ shelves: [{ id: 'x', name, path: join(QA, name), single: true }], dir: join(QA, `index ${name}`), room: 660 })).phrases;
    ok(await fits('Latin') === 4 && await fits('Greek') === 3, 'index: letters outside the Latin alphabet count for the two bytes they take');
  }
  put('files/plain.md', '# First part\nGamma words now.'); put('files/a new one.txt', 'A newcomer sits first.'); rmSync(join(FILES, 'broken.epub'));
  const third = await build(), kept = readFileSync(join(INDEX, third.file), 'utf8');
  rmSync(INDEX, { recursive: true });
  const fresh = await build();
  ok(told.length === 6 && same(fresh, kept) && !kept.includes('Alpha') && kept.includes('Gamma') && JSON.stringify(fresh.books) === JSON.stringify(third.books), 'read again: a changed, a new and a removed file; the result is the one a first reading gives');
  renameSync(VAULT, `${VAULT} away`);
  const gone = await build();
  ok(!told.length && same(gone, kept) && gone.problems.some((p) => p.shelf === 'my-vault' && p.file === '' && /isn’t there any more/.test(p.why)), 'read again: a folder that vanished says so, and what was read before stays');
  renameSync(`${VAULT} away`, VAULT);
  const shut = join(VAULT, 'list.txt');
  chmodSync(shut, 0);
  if (await thrown(() => readFileSync(shut))) {   // not on Windows, and not for an administrator
    rmSync(INDEX, { recursive: true });
    const without = await build();
    chmodSync(shut, 0o644);
    const [wrong] = without.problems, withIt = await build();
    ok(without.problems.length === 1 && wrong.file === 'list.txt' && /Change its permissions/.test(wrong.why) && book(without, 'my-vault').chapters.length === 3 && !line(withIt, 'nothing') && line(withIt, 'call the harbor') && !withIt.problems.length, 'read again: a note it wasn’t allowed to read is named, the others go on, and it is tried again');
  }
  chmodSync(shut, 0o644);
  const skipped = await buildLibrary({ shelves: [shelves[0]], dir: join(QA, 'index2'), skip: [['files/plain.md']], saveEvery: -1 });
  ok(skipped.books.map((b) => (b.why ? 'left out' : 'read')).join() === 'read,left out,read' && readdirSync(join(QA, 'index2')).length === 2, 'index: a file that brought the reader down is left out the next time, and what was read is saved on the way');

  // the search over it
  const lib = L.makeLibrary(INDEX), f = S.makeSearch({ listProfiles: () => [{ name: 'River Okafor', slug: 'river-okafor' }], library: lib });
  let r = f.search(G.readSearch('bell under'));
  const bell = r.results.find((x) => x.text === 'The bell under the lake');
  ok(bell?.kind === 'library' && bell.ref === 'My Vault · Dreams/The Tower at Noon' && bell.book.kind === 'notes' && bell.books === 2 && r.library.shelves.map((s) => `${s.id} ${s.found}`).join() === 'files 0,my-vault 1', 'search: a hit names its first book and chapter and counts the others, with a count for each shelf');
  r = f.search(G.readSearch('bell under'), { book: 'the-time-table' });
  ok(r.total === 1 && r.results[0].ref === 'The Time Table · The Clock & the Key' && r.library.shelf === 'my-vault' && r.library.books.length === 2 && f.search(G.readSearch('flame'), { shelf: 'files' }).total === 2 && f.search(G.readSearch('flame'), { shelf: 'my-vault' }).total === 0, 'search: shelf= and book= narrow it, and the other books of the shelf keep their counts');
  ok(f.search(G.readSearch('sarpele doarme')).total === 1 && f.search(G.readSearch('ȘARPELE doarme')).total === 1 && f.search(G.readSearch('café')).results.some((x) => x.kind === 'words' && x.text.startsWith('cafe')), 'search: with or without accents');
  const v = G.valueOf('Gamma words now', 'aq');
  r = f.search(G.readSearch(`AQ=${v}`), { from: ['library'] });
  ok(r.results.some((x) => x.text === 'Gamma words now') && r.results.every((x) => G.valueOf(x.text, 'aq') === v) && f.search(G.readSearch('river')).results[0].kind === 'names' && f.search(G.readSearch('clock'), { from: ['library'], pos: 'n' }).total === 0, 'search: values and grammar read the books too, and people’s names are a source');
  const fire = f.search(G.readSearch('fire'), { from: ['words'], words: 2, letter: 'f', limit: 200 });
  ok(fire.total > 50 && fire.results.every((x) => x.text.split(' ').length === 2) && f.search(G.readSearch('fire'), { from: ['words'], letter: 'g' }).total === 0, 'search: narrowed by the number of words and the first letter');
  const xeno = G.valueOf('people seek to seek ember', 'xca'), t1 = Date.now(), whole = f.search(G.readSearch('people seek to seek', { targets: [{ key: 'xca', value: String(xeno) }] }), { limit: 200 });
  ok(whole.total > 100 && whole.results.every((x) => G.valueOf(x.text, 'xca') === xeno) && Date.now() - t1 < 4000, `search: completions for XCA alone, through every word (${Date.now() - t1} ms)`);
  const bad = async (o) => (await thrown(() => f.search(G.readSearch('x'), o)))?.message ?? '';
  ok(/^bad shelf= /.test(await bad({ shelf: 'nope' })) && /^bad book= /.test(await bad({ book: 'nope' })) && /^bad from= /.test(await bad({ from: ['words'], shelf: 'files' })), 'search: an unknown shelf or book is a bad request');
  const none = S.makeSearch({ listProfiles: () => [], library: L.makeLibrary(join(QA, 'no-index')) });
  ok((await thrown(() => none.search(G.readSearch('river'), { from: ['library'] })))?.status === 503 && none.search(G.readSearch('river')).total > 1 && !none.sources().some((x) => x.kind === 'library') && f.sources().find((x) => x.kind === 'library').books === 6, 'search: with nothing added it goes on without books, and asking for them says where to add some');
  for (const p of readdirSync(INDEX)) if (p !== 'books.json') rmSync(join(INDEX, p));
  utimesSync(join(INDEX, 'books.json'), new Date(), new Date(Date.now() + 5000));
  ok(/press Read again/.test((await thrown(() => f.search(G.readSearch('river'), { from: ['library'] })))?.message) && f.search(G.readSearch('river')).total > 1, 'search: a damaged index says what to press, and the rest goes on');
}

// ————— 5 · the phrase card, still and moving, its files, and Draw —————
{
  const C = await import('../ui/calc-card.js'), M = await import('../ui/calc-motion.js'), V = await import('../ui/calc-video.js'), F = await import('../ui/calc-gif.js'), W = await import('../ui/calc-draw.js');
  const far = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
  const a = C.fieldMarks(132), b = C.fieldMarks(339);
  ok(JSON.stringify(a) === JSON.stringify(C.fieldMarks(132)) && JSON.stringify(a.marks) !== JSON.stringify(b.marks), 'card: the same AQ value draws the same field, another value another');
  ok(a.marks.length === 900 && a.blocks.length >= 1 && new Set(a.marks.filter(Boolean)).size >= 4 && ['cross', 'ring', 'square', 'sqdot', 'quad'].every((k) => [132, 339, 980, 4523].some((n) => C.fieldMarks(n).marks.includes(k))),
    'card: the field is 30 × 30 cells of marks and syzygy signs, with solid blocks');
  {
    const three = { a: 555, b: 333, c: 33, d: 123 }, gold = (v) => /^(\d)\1\1$/.test(v), lights = (picks) => picks.map((k) => Number(C.lightsOf(three, picks, gold)(three[k]))).join('');
    ok(['abc', 'cb', 'cd', 'd'].map((x) => lights([...x])).join() === '111,11,00,0', 'card: its values light up together, as soon as one of them is a gold number');
  }
  ok(Object.keys(C.DIGITS).length === 11 && Object.values(C.DIGITS).every((r) => r.length === 7 && r.every((x) => /^[01]{5}$/.test(x))), 'card: its numerals are 5 × 7, for 0–9 and the minus sign');
  const light = (hex) => { const [r, g, bl] = C.rgb(hex).map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const against = (x, y) => (Math.max(light(x), light(y)) + 0.05) / (Math.min(light(x), light(y)) + 0.05);
  const roles = ['bg', 'line', 'text', 'signal', 'fill', 'deep', 'accent', 'dark', 'mid', 'block'];
  ok(new Set(C.PALETTES.map(([k]) => k)).size === 10 && C.PALETTES.every(([, , c]) => c.slice.length === 5 && [...roles.map((r) => c[r]), ...c.slice].every((x) => /^#[0-9A-F]{6}$/i.test(x)))
    && C.PALETTES.every(([, , c]) => against(c.text, c.bg) >= 12 && against(c.value ?? c.signal, c.bg) >= 7 && against(c.signal, c.bg) >= 7), 'card: ten colorways, every role filled, the phrase and its values easy to read');
  ok(C.PALETTES.filter((x) => x[3]).map(([, name, , set]) => `${set} ${name}`).join() === 'Stones Garnet,Stones Citrine,Stones Jade,Stones Moonstone', 'card: four of the colorways are on a tab of their own');

  // moving: a loop that starts on the still card's own field and lands back on it
  const look = { octaves: 4, base: 2, persistence: 0.5 }, still = C.noise(54, 54, 132, look), loop = M.loopNoise(54, 54, 132, look);
  const [t0, mid, t1] = [0, 0.5, 1].map((t) => Float64Array.from(loop(t)));
  ok(far(still, t0) < 1e-9 && far(t0, t1) < 1e-9 && far(t0, mid) > 0.2, 'moving card: the loop starts on the still card’s field, moves, and lands back on it');
  ok(M.FRAMES === 180 && M.FPS === 30 && new Set(M.MOVES.map(([k]) => k)).size === 16 && M.MOVES.length === 16 && M.MOVES.every(([, n]) => !C.PALETTES.some(([, c]) => c === n)), 'moving card: sixteen patterns, six seconds at 30 frames a second, none named like a colorway');

  // the MP4, box by box
  const boxes = (f, from = 0, to = f.length) => { const o = {}; for (let i = from; i < to;) { const n = f.readUInt32BE(i); o[f.toString('latin1', i + 4, i + 8)] = [i, i + n]; i += n; } return o; };
  const inside = (f, ...path) => path.reduce(([i, j], k, d) => boxes(f, d ? i + 8 : 0, j)[k] ?? [0, 0], [0, f.length]);
  const film = (order) => Buffer.from(V.mp4({ size: 1080, fps: 30, description: new Uint8Array([1, 100, 0, 40]), samples: order.map((show, i) => ({ data: new Uint8Array(5 + i).fill(65 + show), key: i === 0, at: Math.round((show * 1e6) / 30) })) }));
  const plain = film([0, 1, 2, 3]), mixed = film([0, 2, 1, 3]), table = ['moov', 'trak', 'mdia', 'minf', 'stbl'];
  const first = plain.readUInt32BE(inside(plain, ...table, 'stco')[0] + 16), [mdat] = boxes(plain).mdat;
  ok(Object.keys(boxes(plain)).join() === 'ftyp,moov,mdat' && first === mdat + 8 && plain.toString('latin1', first, first + 6) === 'AAAAAB' && plain.length === first + 5 + 6 + 7 + 8, 'video: the MP4 has its index first, and it points at the frames');
  const ctts = inside(mixed, ...table, 'ctts')[0], late = [0, 1, 2, 3].map((i) => mixed.readUInt32BE(ctts + 20 + 8 * i) / 512);
  ok(inside(plain, ...table, 'ctts')[0] === 0 && late.join() === '1,2,0,1' && boxes(mixed, inside(mixed, 'moov', 'trak')[0] + 8, inside(mixed, 'moov', 'trak')[1]).edts, 'video: frames an encoder sends out of order are still shown in order');

  // the GIF, read back pixel by pixel (this reader is written from the format, apart from the writer)
  const readGif = (f) => {
    const u16 = (i) => f[i] | (f[i + 1] << 8), size = u16(6), px = new Uint8Array(size * size), frames = [];
    let i = 13 + 768, delay = 0, clear = -1, loops = false;
    while (f[i] !== 0x3b) {
      if (f[i] === 0x21) {
        if (f[i + 1] === 0xf9) { delay = u16(i + 4); clear = f[i + 3] & 1 ? f[i + 6] : -1; }
        if (f[i + 1] === 0xff) loops = u16(i + 16) === 0;
        for (i += 2; f[i]; i += f[i] + 1); i++;
        continue;
      }
      const [x0, y0, w, h] = [1, 3, 5, 7].map((k) => u16(i + k)), bits = f[i + 10], CLEAR = 1 << bits, bytes = [], out = [];
      for (i += 11; f[i]; i += f[i] + 1) bytes.push(...f.subarray(i + 1, i + 1 + f[i])); i++;
      let codes = [], width = 0, held = 0, n = 0, last = null;
      reading: for (const byte of bytes) for (held |= byte << n, n += 8; n >= (width ||= bits + 1);) {
        const code = held & ((1 << width) - 1); held >>>= width; n -= width;
        if (code === CLEAR) { codes = Array.from({ length: CLEAR + 2 }, (_, c) => [c]); width = bits + 1; last = null; continue; }
        if (code === CLEAR + 1) break reading;
        const run = codes[code] ?? [...last, last[0]];
        out.push(...run);
        if (last && codes.length < 4096) { codes.push([...last, run[0]]); if (codes.length === 1 << width && width < 12) width++; }
        last = run;
      }
      out.forEach((c, k) => { if (c !== clear) px[(y0 + Math.floor(k / w)) * size + x0 + (k % w)] = c; });
      frames.push({ delay, area: w * h, whole: out.length === w * h, px: px.slice() });
    }
    return { size, loops, frames };
  };
  const writeGif = async (size, shots) => { const g = F.gifWriter({ size, delay: 6, colors: Array.from({ length: 255 }, (_, i) => [i, 255 - i, i ^ 90]) }); for (const x of shots) g.add(x); return readGif(new Uint8Array(await g.end().arrayBuffer())); };
  const picture = (size, at) => Uint8Array.from({ length: size * size }, (_, i) => at(i % size, Math.floor(i / size))), dice = C.seeded(7);
  const noisy = [0, 1, 2].map(() => picture(130, () => Math.floor(dice() * 255))), smooth = [0, 1, 2, 3].map((f) => picture(130, (x, y) => (x + 2 * y + 5 * f) % 255));
  for (const [name, shots] of [['noise, where its list of runs fills up and starts over,', noisy], ['a moving gradient', smooth]]) {
    const g = await writeGif(130, shots);
    ok(g.size === 130 && g.loops && g.frames.length === shots.length && g.frames.every((f, i) => f.whole && far(f.px, shots[i]) === 0), `GIF: ${name} reads back pixel for pixel, and it loops`);
  }
  const spot = [10, 10, 10, 60].map((at) => picture(130, (x, y) => (x >= at && x < at + 8 && y >= 40 && y < 48 ? 200 : 3))), g4 = await writeGif(130, spot);
  ok(g4.frames.map((f) => [f.delay, f.area]).join(' ') === `18,${130 * 130} 6,${58 * 8}` && far(g4.frames[1].px, spot[3]) === 0, 'GIF: a frame stores only the part that changed, and one that didn’t change just stays longer');
  const inks = [[13, 6, 20], [226, 132, 253], [143, 120, 247], [212, 255, 92]], shade = ([r, g, bl]) => (255 << 24 | bl << 16 | g << 8 | r) >>> 0;
  const few = Uint32Array.from({ length: 400 }, (_, i) => shade(inks[i % 4])), p4 = F.palette(); p4.see(few);
  const got = p4.choose(), as = p4.number(few, new Uint8Array(400));
  ok(got.length === 4 && [...as].every((c, i) => got[c].join() === inks[i % 4].join()), 'GIF: a picture with few colors keeps them exactly');
  const many = Uint32Array.from({ length: 90000 }, (_, i) => shade([i % 300 % 256, Math.floor(i / 300) % 256, (i % 300 + Math.floor(i / 300)) >> 2])), pm = F.palette(); pm.see(many);
  const best = pm.choose(), to = pm.number(many, new Uint8Array(90000)), off = many.reduce((sum, x, i) => sum + [0, 8, 16].reduce((m, k, c) => m + Math.abs(((x >> k) & 255) - best[to[i]][c]), 0), 0) / 270000;
  ok(best.length === 255 && off < 6, `GIF: 255 colors stand for a picture with thousands (off by ${off.toFixed(1)} of 255)`);

  // Draw
  const four = ['a', 'b', 'c', 'd'].map((id) => ({ id })), rolls = Array.from({ length: 400 }, (_, i) => i / 400);
  const after = (last) => new Set(rolls.map((r) => W.pickOne(four, last, () => r).id));
  ok(four.every(({ id }) => after(id).size === 3 && !after(id).has(id)) && after('').size === 4 && after('taken out since').size === 4 && W.pickOne([four[0]], 'a').id === 'a', 'draw: any of the other phrases can come next, never the same one twice in a row unless it is the only one');
  // words typed in the save dialog and not saved yet (`drafts` in ui/app.js)
  {
    const src = readFileSync(join(ROOT, 'ui/app.js'), 'utf8').match(/^const DRAFT = [\s\S]*?(?=^\/\/ ————— JOURNAL)/m)[0];
    const day = (n) => ({ at: Date.now() - n * 864e5 }), slot = (win) => `cd-draft:phrase|${win}`, asked = [];
    const kept = { [slot('shut')]: day(2), [slot('shut later')]: day(1), [slot('open')]: day(0), [slot('long ago')]: day(31), 'cd-theme': 'dark' };
    let dialog = null;
    const drafts = new Function('localStorage', 'store', 'navigator', 'document', `const WINDOW = 'here', lockOf = (win) => win;\n${src}\nreturn drafts;`)(kept,
      { get: (k, fb) => kept[k] ?? fb, set: (k, v) => { kept[k] = v; return true; }, drop: (k) => { delete kept[k]; } },
      { locks: { request: async (win, _, use) => use(['here', 'open'].includes(win) ? null : {}) } }, { querySelector: () => dialog });
    ok(!kept[slot('long ago')] && Object.keys(kept).length === 4, 'drafts: words nobody came back for are gone after thirty days, and nothing else is');
    drafts.keep('phrase', { note: 'mine' });
    await drafts.left('phrase', (d) => asked.push(Math.round((Date.now() - d.at) / 864e5)) === 1);
    ok(asked.join() === '1,2', 'drafts: what closed windows left is offered, the latest first, and never what a window still open has');
    ok(!kept[slot('shut later')] && kept[slot('shut')] && kept[slot('open')] && kept[slot('here')].note === 'mine', 'drafts: what is taken up leaves its old place, the rest stays');
    dialog = {};
    await drafts.left('phrase', (d) => asked.push(d));
    ok(asked.length === 2 && kept[slot('shut')], 'drafts: with a dialog open, the rest is left for other windows');
    drafts.drop('phrase');
    ok(!kept[slot('here')] && Object.keys(kept).length === 3, 'drafts: saved or given up, nothing of it stays');
  }
}

// ————— 6 · the HTTP API —————
{
  const PORT = Number(process.env.CHARTDESK_TEST_PORT ?? 4799);
  const child = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, CHARTDESK_PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((go) => { child.stdout.once('data', go); child.once('exit', go); });
  const base = `http://127.0.0.1:${PORT}`, enc = encodeURIComponent;
  const j = async (path, method = 'GET', body, headers = {}) => {
    const raw = Buffer.isBuffer(body), res = await fetch(base + path, { method, headers: { ...(body === undefined ? {} : { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }), ...headers }, body: body === undefined ? undefined : raw || typeof body === 'string' ? body : JSON.stringify(body) });
    const text = await res.text();
    let out = text;
    try { out = JSON.parse(text); } catch { /* Markdown or CSV */ }
    return { status: res.status, body: out };
  };
  const A = '/api/gematria';
  try {
    let r = await j(`${A}?text=${enc('something is ot wh')}`);
    const aq = r.body.ciphers?.find((c) => c.key === 'aq');
    ok(r.status === 200 && r.body.ciphers.length === 22 && aq.value === 339 && aq.perWord.join('·') === '191·46·53·49' && r.body.numogram.zone === 6 && r.body.numogram.gate === 'Gt-21', 'api: a phrase in 22 ciphers, per word, with its zone');
    ok((await j(`${A}.md?text=${enc('something is ot wh')}`)).body.includes('| AQ | 339 | 191 · 46 · 53 · 49 |') && (await j(A)).status === 400 && (await j(`${A}/ciphers`)).body.length === 22 && (await j(`${A}/zones`)).body.length === 10 && (await j(`${A}/nope`)).status === 404, 'api: the same as Markdown; without a phrase it’s a 400, an unknown address a 404');
    r = await j(`${A}/phrases`);
    ok(r.status === 200 && r.body.phrases.length === 0 && r.body.sourceKinds.join() === 'own,book,notes,web,dream,conversation' && !existsSync(join(QA, 'gematria/phrases.json')), 'api: it starts empty, and makes nothing until something is saved');

    // saved phrases
    r = await j(`${A}/phrases`, 'POST', { text: 'Harbor Light', tags: ['Sea', '  Low   Tide '], folder: 'Coast', note: 'first', source: { kind: 'book', title: 'A book' } });
    const ph = r.body, one = `${A}/phrases/${ph.id}`;
    ok(r.status === 201 && ph.tags.join() === 'sea,low tide' && ph.folder === 'Coast' && ph.source.kind === 'book' && ph.values.aq === 217 && ph.cards.length === 0, 'api: save a phrase (tags tidied, collection, source, its values)');
    r = await j(`${A}/phrases`, 'POST', { text: '  harbor   LIGHT ' });
    ok(r.status === 409 && r.body.existing.id === ph.id, 'api: the same phrase again is a 409 that names the saved one');
    ok((await j(`${A}/phrases`, 'POST', { text: 'x', source: { kind: 'rumor' } })).status === 400 && (await j(`${A}/phrases`, 'POST', 'harbor', { 'Content-Type': 'text/plain' })).status === 400 && (await j(`${A}/phrases`, 'POST', { text: 'from elsewhere' }, { Origin: 'http://evil.example' })).status === 403, 'api: an unknown source, a body that isn’t JSON and a save from another site are refused');
    r = await j(one, 'PATCH', { note: 'edited', pinned: true, cards: ['standard', 'aq', 'nope', 'aq', 'nq', 'ordinal'], base: ph.edited });
    ok(r.status === 200 && r.body.note === 'edited' && r.body.pinned && r.body.cards.join() === 'standard,aq,nq', 'api: edit it; its card shows three ciphers at most, in the order given');
    r = await j(one, 'PATCH', { note: 'stale', base: ph.edited });
    ok(r.status === 409 && r.body.current.note === 'edited' && (await j(one, 'PATCH', { cards: 'aq' })).status === 400, 'api: an edit from a stale copy is a 409 that shows the current one');
    const long = await Promise.all([{ note: 'n'.repeat(20001) }, { source: { kind: 'web', where: `https://example.com/${'a'.repeat(2000)}` } }, { source: { kind: 'book', sentence: 's'.repeat(5001) } }, { tags: Array.from({ length: 31 }, (_, i) => `t${i}`) }, { folder: 'f'.repeat(61) }, { text: 't'.repeat(501) }].map((x) => j(one, 'PATCH', x)));
    ok(long.every((x) => x.status === 400 && /there is room for|has room for/.test(x.body.error)) && /The note has 20,001 characters, and there is room for 20,000\./.test(long[0].body.error) && (await j(one)).body.note === 'edited' && (await j(one, 'PATCH', { note: 'n'.repeat(20000) })).body.note.length === 20000, 'api: what is too long is refused with the number, never cut');
    r = await j(one, 'PATCH', { note: 'edited' });
    ok((await j(`${one}?base=${enc(ph.edited)}`, 'DELETE')).status === 409 && (await j(one)).body.edited === r.body.edited && r.body.edited > ph.edited, 'api: a delete from a stale copy is a 409 too, and the phrase stays');
    await j(`${A}/phrases`, 'POST', { text: 'people seek to seek', tags: ['seek'], note: '=1+1' });
    r = await j(`${A}/phrases.csv`);
    ok(r.body.split('\n')[0].endsWith(G.CIPHERS.at(-1).label) && r.body.includes('Harbor Light') && r.body.includes("'=1+1"), 'api: phrases.csv, where a cell never runs as a formula');
    r = await j(`${A}/phrases.md?folder=Coast`);
    const out = (await j(`${A}/phrases.json?tag=seek`)).body;
    ok(r.body.includes('Harbor Light') && !r.body.includes('people seek') && out.phrases.length === 1 && out.phrases[0].values.AQ === 328 && out.ciphers.length === 22, 'api: phrases.md for one collection, phrases.json for one tag');
    await j(`${A}/phrases`, 'POST', { text: 'a <b> in it', note: '＝2+2' });
    const list = (await j(`${A}/phrases`)).body.phrases, ids = ['people seek to seek', 'a <b> in it'].map((t) => list.find((p) => p.text === t).id), these = async (ext, how = ids) => (await j(`${A}/phrases.${ext}`, 'POST', { ids: how })).body;
    ok((await these('json')).phrases.map((p) => p.text).join('|') === 'people seek to seek|a <b> in it' && (await these('json', [...ids, 'ph-gone12345'].reverse())).phrases.map((p) => p.text).join('|') === 'a <b> in it|people seek to seek' && (await these('json')).scope === '2 of 3'
      && (await these('md')).includes('## a \\<b> in it') && (await these('csv')).includes("'＝2+2") && (await j(`${A}/phrases.md`, 'POST', { ids: 'x' })).status === 400, 'api: an export of the phrases asked for, in that order; a < stays a <, and no cell runs as a formula');
    ok((await j(`${A}/phrases.json?folder=`)).body.phrases.length === 2 && (await j(`${A}/phrases.json?folder=Inbox`)).body.phrases.length === 0, 'api: ?folder= with nothing is what’s in no collection, and Inbox is a name like any other');
    await j(`${A}/phrases/${ids[1]}`, 'DELETE');
    const light = (body) => j(`${A}/highlights`, 'PATCH', body);
    await light({ add: [339, 93, 93] });
    ok(JSON.stringify((await light({ add: [418], remove: [93] })).body) === '[339,418]' && (await light({ add: ['5'] })).status === 400 && (await light({ add: [1.5] })).status === 400 && /room for 200/.test((await light({ add: Array.from({ length: 200 }, (_, i) => i) })).body.error)
      && JSON.stringify((await j(`${A}/highlights`)).body) === '[339,418]', 'api: values to light up, added and taken off one by one, 200 at most');
    ok((await j(one, 'DELETE')).status === 200 && (await j(`${A}/trash`)).body[0].id === ph.id && (await j(`${A}/trash/${ph.id}/restore`, 'POST')).body.text === 'Harbor Light' && (await j(`${A}/trash`)).body.length === 1, 'api: a deleted phrase goes to the trash and comes back');
    const all = (await j(`${A}/phrases.json`)).body, more = { ...all, phrases: [...all.phrases, { text: 'Lantern', folder: 'Time', tags: ['weather'] }, { text: '' }, 7] };
    r = await j(`${A}/import`, 'POST', { data: more, dryRun: true });
    ok(r.body.created.length === 1 && r.body.skipped.length === 2 && r.body.errors.length === 2 && (await j(`${A}/phrases`)).body.phrases.length === 2, 'api: an import tried first counts, and saves nothing');
    r = await j(`${A}/import`, 'POST', { data: { ...more, padding: 'x'.repeat(2e6) } });
    ok(r.status === 200 && (await j(`${A}/phrases`)).body.phrases.find((p) => p.text === 'Lantern')?.folder === 'Time' && (await j(`${A}/import`, 'POST', { data: [1] })).status === 400, 'api: its own .json export comes back in, a large one too');

    // search
    r = await j(`${A}/search?limit=200&q=${enc('people seek to seek')}&targets=aq:555`);
    ok(r.body.mode === 'complete' && r.body.total > 100 && r.body.results.length === 200 && r.body.results.every((x) => x.text === `people seek to seek ${x.ending}` && G.valueOf(x.text, 'aq') === 555), 'api: Find completions: every ending brings the phrase to its target');
    const ord = G.valueOf('people seek to seek abranchialism', 'ordinal');
    r = await j(`${A}/search?limit=200&q=${enc('people seek to seek')}&targets=aq:555,ordinal:${ord}&letter=a&words=1`);
    ok(r.body.results.some((x) => x.ending === 'abranchialism') && r.body.results.every((x) => G.valueOf(x.text, 'ordinal') === ord && /^a\S*$/i.test(x.ending)), 'api: two targets at once, narrowed by the ending’s letter and words');
    r = await j(`${A}/search?limit=200&q=${enc('AQ=339')}`);
    ok(r.body.total > 0 && r.body.results.every((x) => G.valueOf(x.text, 'aq') === 339) && (await j(`${A}/search?q=harbor`)).body.results[0].kind === 'saved' && (await j(`${A}/search?q=river&from=names`)).body.results[0].ref === 'river-okafor', 'api: values, saved phrases and people');
    ok((await j(`${A}/search?q=river&pos=v&from=words`)).body.results.every((x) => x.pos.includes('v')) && (await j(`${A}/search?q=be&from=words&limit=3&theme=drink`)).body.results[0].close > 0 && (await j(`${A}/meaning?word=${enc(' River ')}`)).body.license === 'CC BY-SA' && (await j(`${A}/dictionary`)).body.words === 310631, 'api: grammar, Closest to and Meaning');
    const refused = await Promise.all(['q=', 'q=a&letter=ab', 'q=a&words=0', 'q=a&from=web', 'q=a&pos=x', 'q=a&theme=of', `q=a&theme=${'a'.repeat(81)}`, 'q=people&targets=zz:5', 'q=people&targets=5', 'q=a&book=Bad%20Id'].map((x) => j(`${A}/search?${x}`)));
    ok(refused.every((x) => x.status === 400 && x.body.error) && (await j(`${A}/meaning`)).status === 400, 'api: a search it can’t read is a 400 with a reason');

    // books & notes
    const LIB = `${A}/library`, add = (name, data, headers) => j(`${LIB}/files?name=${enc(name)}`, 'POST', data, headers), files = () => (existsSync(join(QA, 'library')) ? readdirSync(join(QA, 'library')).sort().join('|') : '');
    const read = async () => { for (let i = 0; i < 400; i++) { const s = (await j(LIB)).body; if (!s.reading && !s.waiting) return s; await new Promise((go) => setTimeout(go, 50)); } return {}; };
    r = await j(LIB);
    ok(r.status === 200 && !r.body.files.length && !r.body.folders.length && r.body.built === null && (await j(`${A}/search?q=river&from=library`)).status === 503 && !existsSync(join(QA, 'library')), 'books & notes: nothing added yet, nothing made');
    r = await add('../../Salt Garden.EPUB', SALT);
    ok(r.status === 201 && r.body.file === 'Salt Garden.epub' && files() === 'Salt Garden.epub' && !existsSync(join(QA, '../Salt Garden.epub')), 'books & notes: a file is copied under a clean name, never outside its folder');
    const again = await add('Copy.epub', SALT);
    ok(again.status === 409 && /already here, as Salt Garden\.epub/.test(again.body.error) && (await add('Salt Garden.epub', LANTERNS)).body.file === 'Salt Garden (2).epub', 'books & notes: the same file twice is refused, another one under the same name gets a number');
    ok((await add('page.html', SALT)).status === 415 && (await add('x.md', '# text', { 'Content-Type': 'text/plain' })).status === 415 && (await add('empty.md', Buffer.alloc(0))).status === 400 && (await add('x.md', Buffer.from('# hi'), { Origin: 'http://evil.example' })).status === 403
      && (await j(`${LIB}/folders`, 'POST', { path: VAULT }, { Origin: 'http://evil.example' })).status === 403, 'books & notes: another kind of file, another kind of body, an empty file and another site are refused');
    r = await add('big.md', Buffer.alloc(25e6 + 1, 97));
    ok(r.status === 413 && /over 25 MB/.test(r.body.error) && files() === 'Salt Garden (2).epub|Salt Garden.epub', 'books & notes: a file over the limit is refused with the limit, and nothing of it stays');
    await add('Țărm și lună.txt', Buffer.from('Luna plină peste țărm.')); await add('broken.pdf', Buffer.from('not a pdf'));
    r = await j(`${LIB}/folders`, 'POST', { path: `${VAULT}/` });
    ok(r.status === 201 && r.body.name === 'My Vault' && r.body.id === 'my-vault' && (await j(`${LIB}/folders`, 'POST', { path: VAULT })).status === 409 && /inside My Vault/.test((await j(`${LIB}/folders`, 'POST', { path: join(VAULT, 'Dreams') })).body.error)
      && /inside that folder/.test((await j(`${LIB}/folders`, 'POST', { path: QA })).body.error) && (await j(`${LIB}/folders`, 'POST', { path: '~' })).status === 400
      && (!existsSync(join(QA, 'MY VAULT')) || (await j(`${LIB}/folders`, 'POST', { path: join(QA, 'MY VAULT') })).status === 409), 'books & notes: a folder by its path, once, however it is spelled; one inside it or around it is refused');
    const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.isFile() ? [join(dir, e.name)] : []));
    const snapshot = () => walk(VAULT).sort().map((f) => `${f} ${statSync(f).mtimeMs} ${statSync(f).size}`).join(), untouched = snapshot();
    let s = await read();
    ok(s.files.map((x) => (x.why ? `${x.file}: ${x.why}` : `${x.title} ${x.chapters}`)).join('|').startsWith('Two Lanterns 3|The Salt Garden & Other Tides 2|broken.pdf: ') && s.files[3].title === 'Țărm și lună' && s.folders[0].books.length === 3 && s.folders[0].books[0].files === 3 && s.stopped === null, 'books & notes: everything added is read, and a broken file says why');
    r = await j(`${A}/search?q=${enc('bell under')}`);
    ok(r.body.results.some((x) => x.ref === 'My Vault · Dreams/The Tower at Noon') && (await j(`${A}/search?q=marea&shelf=files`)).body.results[0].book.chapter === '2. Grădina de sare' && (await j(`${A}/sources`)).body.find((x) => x.kind === 'library').shelves.map((x) => x.name).join() === 'Your files,My Vault', 'books & notes: and the search finds it, with its book and chapter');
    const sources = join(QA, 'gematria/sources.json'), good = readFileSync(sources);
    writeFileSync(sources, '{ oops');
    r = await j(LIB);
    writeFileSync(sources, good);
    ok(r.status === 500 && /sources\.json is damaged .*starts a new one/.test(r.body.error) && (await j(LIB)).status === 200, 'books & notes: a damaged list of folders says which file it is and what to do');
    put('My Vault/Dreams/new one.md', 'A lantern nobody lit.');
    r = await j(`${LIB}/read`, 'POST');
    s = await read();
    ok(r.status === 202 && s.folders[0].books[0].files === 4 && (await j(`${A}/search?q=${enc('nobody lit')}`)).body.total === 1, 'books & notes: Read again picks up a new note');
    ok((await j(`${LIB}/files/${enc('../gematria/phrases.json')}`, 'DELETE')).status === 404 && (await j(`${LIB}/files/${enc('../../My Vault/list.txt')}`, 'DELETE')).status === 404 && (await j(`${LIB}/folders/nope`, 'DELETE')).status === 404, 'books & notes: only what was added can be taken out');
    ok((await j(`${LIB}/files/${enc('Salt Garden.epub')}`, 'DELETE')).status === 200 && (await j(`${LIB}/folders/my-vault`, 'DELETE')).status === 200, 'books & notes: take a file and a folder out');
    rmSync(join(VAULT, 'Dreams/new one.md'));
    s = await read();
    r = await j(`${A}/search?q=${enc('bell under')}`);
    ok(!s.folders.length && s.files.length === 3 && !files().includes('Salt Garden.epub') && !r.body.results.some((x) => x.kind === 'library') && snapshot() === untouched && untouched.includes('salt.epub'), 'books & notes: they leave the search; our copy is gone, the folder is as it was');
    put('library/by hand.md', 'Words nobody else has.');
    await j(`${LIB}/read`, 'POST'); await read();
    const there = (await j(`${A}/search?q=${enc('nobody else has')}`)).body.total;
    r = await j(`${LIB}/files/${enc('by hand.md')}`, 'DELETE');
    put('library/by hand.md', 'Other words.');
    const next = await j(`${LIB}/files/${enc('by hand.md')}`, 'DELETE'), aside = (name) => readFileSync(join(QA, 'library/taken out', name));
    s = await read();
    ok(there === 1 && r.body.kept === 'taken out/by hand.md' && next.body.kept === 'taken out/by hand (2).md' && String(aside('by hand.md')) === 'Words nobody else has.' && String(aside('by hand (2).md')) === 'Other words.' && aside('Salt Garden.epub').equals(SALT)
      && s.files.length === 3 && (await j(`${A}/search?q=${enc('nobody else has')}`)).body.total === 0, 'books & notes: a file taken out is moved aside, never deleted, and the search does not read it there');
    ok(readdirSync(join(QA, 'gematria')).sort().join() === 'history,library,phrases.json,sources.json,trash.json' && !readdirSync(join(QA, 'library')).some((f) => f.startsWith('.')), 'books & notes: nothing half-written stays behind');
  } catch (e) { ok(false, `the API part stopped: ${e.stack}`); }
  child.kill();
}

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.log('failures:');
  for (const f of failures) console.log('  ✗', f);
  process.exit(1);
}
