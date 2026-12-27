// ============================================================
// /api/gematria — the Calculator's routes.
//
//   GET  /api/gematria?text=…            every cipher's value, per word, plexenomy, numogram zone
//   GET  /api/gematria.md?text=…         the same as Markdown
//   GET  /api/gematria/ciphers           the 22 ciphers in grid order
//   GET  /api/gematria/zones             the ten numogram zones, briefly (the page's zone line)
//   GET  /api/gematria/search?q=…        Search phrases / Find completions (targets=aq:555,…);
//                                        pos=nv keeps nouns or verbs (Wiktionary), theme=… sorts
//                                        Closest to; shelf=<id> or book=<id> read the added
//                                        books and notes alone, narrowed
//   GET  /api/gematria/meaning?word=…    a word's first Wiktionary senses (CC BY-SA, credited)
//   GET  /api/gematria/dictionary        when the Wiktionary files were built, and counts
//   GET  /api/gematria/sources           what the search reads, with sizes
//   GET|POST /api/gematria/phrases       saved phrases (with values) / save one
//   GET|PATCH|DELETE /api/gematria/phrases/<id>
//   GET|POST /api/gematria/phrases.md|.csv|.json   exports: ?folder= ?tag=, or { ids } for these, in this order
//   GET  /api/gematria/trash · POST /api/gematria/trash/<id>/restore
//   GET|PATCH /api/gematria/highlights    values of one's own to light up ({ add, remove })
//   POST /api/gematria/import            phrases from this app's .json export (dryRun)
//   …    /api/gematria/library…          the added books and notes (books.mjs)
// ============================================================
import { CIPHERS, ZONES, calculate, wordValues, plexenomy, digitChain, readSearch, isRepdigit, plain } from '../../ui/gematria.js';
import {
  readPhrases, getPhrase, createPhrase, updatePhrase, deletePhrase, readTrash, restorePhrase,
  changeHighlights, importPhrases, isPhraseId, DuplicateError, SOURCE_KINDS,
} from './store.mjs';
import { makeSearch, KINDS } from './search.mjs';
import { makeLibrary } from './library.mjs';
import { makeBooks } from './books.mjs';
import { POS_ORDER } from './dict.mjs';

const MAX_TEXT = 2000, MAX_IMPORT = 20e6;

export function readingOf(text) {
  const r = calculate(text);
  const chain = digitChain(r.values.aq);
  return {
    text: r.text, letters: r.letters, words: r.words,
    ciphers: CIPHERS.map((c) => ({
      key: c.key, label: c.label, value: r.values[c.key],
      perWord: wordValues(text, c.key).map((w) => w.value),
      plexenomy: Number.isInteger(r.values[c.key]) ? plexenomy(r.values[c.key]) : null,
      repdigit: isRepdigit(r.values[c.key]),
    })),
    numogram: { aq: r.values.aq, chain, ...ZONES[chain.at(-1)] },   // the zone its AQ comes down to
  };
}

function readingMd(text) {
  const r = readingOf(text);
  const n = r.numogram;
  const lines = [
    `# Gematria — “${mdText(text.replace(/\s+/g, ' ').trim())}”`,
    '',
    `${r.letters} letter${r.letters === 1 ? '' : 's'}, ${r.words} word${r.words === 1 ? '' : 's'}. Computed by Chart Desk with ${CIPHERS.length} ciphers.`,
    '',
    '| Cipher | Value | Per word | Plexenomy |',
    '|---|---:|---|---|',
    ...r.ciphers.map((c) => `| ${c.label} | ${c.value} | ${c.perWord.join(' · ')} | ${c.plexenomy ?? ''} |`),
    '',
    `**Numogram (AQ):** ${n.chain.join(' → ')} · Zone ${n.zone} · ${n.region} · syzygy ${n.syzygy}${n.demon ? ` (${n.demon})` : ''}${n.current ? ` · ${n.current} current` : ''}${n.gate ? ` · ${n.gate}` : ''}`,
    ...(plain(text) === text.toLowerCase() ? [] : ['', '_Accented letters count as their plain ones (é as e)._']),
  ];
  return lines.join('\n') + '\n';
}

const withValues = (p) => ({ ...p, values: calculate(p.text).values });

/** What an export holds: { rows, scope }. With ids, those phrases in that order; else ?folder= (empty = in no collection) and ?tag=, pinned first, then the newest */
function exportOf(q, ids) {
  const { phrases } = readPhrases(), folder = q.get('folder'), tag = q.get('tag');
  if (ids) {
    if (!Array.isArray(ids)) throw new Error('bad ids: want a list of phrase ids');
    const byId = new Map(phrases.map((p) => [p.id, p])), rows = ids.map((id) => byId.get(id)).filter(Boolean).map(withValues);
    return { rows, scope: rows.length < phrases.length ? `${rows.length} of ${phrases.length}` : '' };
  }
  const rows = phrases.filter((p) => (folder === null || (p.folder || '') === folder) && (!tag || p.tags.includes(tag.toLowerCase())))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || String(b.found).localeCompare(String(a.found))).map(withValues);
  return { rows, scope: [folder === null ? null : folder ? `collection ${folder}` : 'not in a collection', tag ? `tag ${tag}` : null].filter(Boolean).join(' · ') };
}
const csvCell = (v) => {
  if (typeof v === 'number') return String(v);
  let s = String(v ?? '');
  if (/^[=+\-@＝＋－＠\t\r]/.test(s)) s = `'${s}`;   // a spreadsheet must never run a cell as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function phrasesCsv(rows) {
  const head = ['text', 'note', 'tags', 'collection', 'pinned', 'source_kind', 'source_title', 'source_where', 'source_sentence', 'found', 'edited', ...CIPHERS.map((c) => c.label)];
  const body = rows.map((p) => [p.text, p.note, p.tags.join(', '), p.folder, p.pinned ? 'yes' : '', p.source.kind, p.source.title, p.source.where, p.source.sentence, p.found, p.edited, ...CIPHERS.map((c) => p.values[c.key])]);
  return [head, ...body].map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}
const mdText = (s) => s.replace(/</g, '\\<');   // a < someone typed is a <, not the start of a tag
function phrasesMd(rows, scope) {
  const out = [`# Saved phrases${scope ? ` — ${mdText(scope)}` : ''}`, '', `${rows.length} phrase${rows.length === 1 ? '' : 's'}, exported ${new Date().toISOString().slice(0, 10)} from Chart Desk. Values computed fresh with the ${CIPHERS.length} ciphers in grid order.`, ''];
  for (const p of rows) {
    out.push(`## ${mdText(p.text)}${p.pinned ? ' (pinned)' : ''}`, '');
    if (p.note) out.push(mdText(p.note), '');
    const meta = [
      p.folder ? `collection ${p.folder}` : null,
      p.tags.length ? `tags ${p.tags.join(', ')}` : null,
      `source ${[p.source.kind, p.source.title, p.source.where].filter(Boolean).join(' · ')}`,
      `found ${String(p.found).slice(0, 10)}`,
    ].filter(Boolean);
    out.push(`_${mdText(meta.join(' · '))}_`, '');
    if (p.source.sentence) out.push(`> ${mdText(p.source.sentence).replace(/\n/g, '\n> ')}`, '');
    out.push(CIPHERS.map((c) => `${c.label} ${p.values[c.key]}`).join(' · '), '');
  }
  return out.join('\n');
}

export function makeGematria({ listProfiles }) {
  const library = makeLibrary();
  const finder = makeSearch({ listProfiles, library });
  const books = makeBooks({ library });

  /** Answers a request and returns true, or false when the address isn't one of these */
  async function handle(req, res, path, q, server) {
    const { send, sendMd, readBody, notFound } = server;
    const textParam = () => {
      const t = q.get('text') ?? q.get('q');
      if (t === null || !t.trim()) throw new Error('text= is required: the phrase to count');
      if (t.length > MAX_TEXT) throw new Error(`bad text: too long, ${MAX_TEXT} characters at most`);
      return t;
    };

    if (path === '/api/gematria') { send(res, 200, readingOf(textParam())); return true; }
    if (path === '/api/gematria.md') { sendMd(res, readingMd(textParam())); return true; }
    if (path === '/api/gematria/ciphers') { send(res, 200, CIPHERS); return true; }
    if (path === '/api/gematria/zones') { send(res, 200, ZONES); return true; }
    if (path === '/api/gematria/sources') { send(res, 200, finder.sources()); return true; }
    if (path === '/api/gematria/library' || path.startsWith('/api/gematria/library/')) return books.handle(req, res, path, q, server);

    if (path === '/api/gematria/search') {
      const text = q.get('q') ?? '';
      if (text.length > MAX_TEXT) throw new Error(`bad q: too long, ${MAX_TEXT} characters at most`);
      const targets = (q.get('targets') ?? '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
        const m = /^(.+?)[:=](-?\d+)$/.exec(s);
        if (!m) throw new Error(`bad targets= term '${s}': want cipher:value, e.g. aq:555`);
        return { key: m[1], value: m[2] };
      });
      const plan = readSearch(text, { targets });
      if (!plan.mode) throw new Error(`bad search: ${plan.description}`);
      const letter = (q.get('letter') ?? '').toLowerCase() || null;
      if (letter && !/^[a-z#]$/.test(letter)) throw new Error('bad letter= : want a–z or #');
      const words = q.get('words') ? Number(q.get('words')) : null;
      if (words !== null && !(Number.isInteger(words) && words >= 1 && words <= 10)) throw new Error('bad words= : want 1–10 (10 = ten or more)');
      const from = q.get('from')?.split(',').map((s) => s.trim()).filter(Boolean) ?? null;
      if (from?.some((k) => !KINDS.includes(k))) throw new Error(`bad from= : want any of ${KINDS.join(', ')}`);
      // the added books and notes: one shelf, or one book (ids from /api/gematria/sources and the answer's library)
      const shelf = q.get('shelf') || null, book = q.get('book') || null;
      for (const [k, v] of [['shelf', shelf], ['book', book]]) if (v && !/^[a-z0-9-]{1,80}$/.test(v)) throw new Error(`bad ${k}= : want an id like files or the-time-machine`);
      // grammar: part-of-speech letters (n noun, v verb, a adjective, r adverb, …; dict.mjs), any of them
      const posQ = (q.get('pos') ?? '').toLowerCase();
      if (posQ && !/^[nvarpodciuftk]{1,13}$/.test(posQ)) throw new Error('bad pos= : want part-of-speech letters, e.g. n (noun), v (verb), a (adjective), r (adverb), or nv for either');
      const pos = posQ ? [...POS_ORDER].filter((x) => posQ.includes(x)).join('') : null;
      // Closest to: a theme sorts the results nearest first
      const theme = (q.get('theme') ?? '').trim().replace(/\s+/g, ' ');
      if (theme.length > 80) throw new Error('bad theme= : 80 characters at most');
      const page = Math.max(0, Number(q.get('page') ?? 0) | 0);
      const limit = Math.min(200, Math.max(1, Number(q.get('limit') ?? 50) | 0));
      try { send(res, 200, finder.search(plan, { letter, words, pos, theme: theme || null, from, shelf, book, page, limit })); }
      catch (e) { if (e.status) send(res, e.status, { error: e.message }); else throw e; }
      return true;
    }

    if (path === '/api/gematria/meaning') {
      const word = (q.get('word') ?? '').trim();
      if (!word) throw new Error('word= is required: the word to look up');
      if (word.length > 100) throw new Error('bad word= : 100 characters at most');
      const m = finder.meaning(word);
      if (!m) send(res, 503, { error: 'The dictionary’s files aren’t in data/dictionary: get them again with a fresh copy of Chart Desk.' });
      else send(res, 200, m);
      return true;
    }
    if (path === '/api/gematria/dictionary') { send(res, 200, finder.dictionary() ?? { built: null }); return true; }

    if (path === '/api/gematria/phrases.md' || path === '/api/gematria/phrases.csv' || path === '/api/gematria/phrases.json') {
      const { rows, scope } = exportOf(q, req.method === 'POST' ? (await readBody(req)).ids : null);
      if (path.endsWith('.csv')) { send(res, 200, phrasesCsv(rows), 'text/csv; charset=utf-8'); return true; }
      if (path.endsWith('.md')) { sendMd(res, phrasesMd(rows, scope)); return true; }
      send(res, 200, {
        exported: new Date().toISOString(), from: 'Chart Desk', scope: scope || 'all',
        ciphers: CIPHERS.map(({ key, name, label }) => ({ key, name, label })),
        phrases: rows.map(({ id, values, ...p }) => ({ ...p, values: Object.fromEntries(CIPHERS.map((c) => [c.label, values[c.key]])) })),
      });
      return true;
    }

    if (path === '/api/gematria/phrases') {
      if (req.method === 'POST') {
        const body = await readBody(req);
        try { send(res, 201, withValues(createPhrase(body))); }
        catch (e) { if (e instanceof DuplicateError) send(res, 409, { error: e.message, existing: withValues(e.existing) }); else throw e; }
        return true;
      }
      const { phrases, highlights } = readPhrases();
      send(res, 200, { phrases: phrases.map(withValues), highlights, sourceKinds: SOURCE_KINDS });
      return true;
    }

    const pm = path.match(/^\/api\/gematria\/phrases\/([^/]+)$/);
    if (pm) {
      const id = pm[1], gone = `That phrase isn’t saved any more (${id}).`;
      if (!isPhraseId(id)) { notFound(res, gone); return true; }
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        try {
          const p = updatePhrase(id, body, { base: body.base });
          if (!p) notFound(res, gone); else send(res, 200, withValues(p));
        } catch (e) {
          if (e instanceof DuplicateError) send(res, 409, { error: e.message, existing: withValues(e.existing) });
          else if (e.current) send(res, 409, { error: e.message, current: withValues(e.current) });
          else throw e;
        }
        return true;
      }
      if (req.method === 'DELETE') {
        try {
          const p = deletePhrase(id, { base: q.get('base') });
          if (!p) notFound(res, gone); else send(res, 200, { deleted: id, text: p.text, restore: `/api/gematria/trash/${id}/restore` });
        } catch (e) { if (e.current) send(res, 409, { error: e.message, current: withValues(e.current) }); else throw e; }
        return true;
      }
      const p = getPhrase(id);
      if (!p) notFound(res, gone); else send(res, 200, withValues(p));
      return true;
    }

    if (path === '/api/gematria/trash') { send(res, 200, readTrash()); return true; }
    const rm = path.match(/^\/api\/gematria\/trash\/([^/]+)\/restore$/);
    if (rm && req.method === 'POST') {
      if (!isPhraseId(rm[1])) { notFound(res, `no phrase '${rm[1]}' in the trash`); return true; }
      try {
        const p = restorePhrase(rm[1]);
        if (!p) notFound(res, `no phrase '${rm[1]}' in the trash`); else send(res, 200, withValues(p));
      } catch (e) { if (e instanceof DuplicateError) send(res, 409, { error: `${e.message} (saved again since): nothing restored`, existing: withValues(e.existing) }); else throw e; }
      return true;
    }

    if (path === '/api/gematria/highlights') {
      if (req.method === 'PATCH') { send(res, 200, changeHighlights(await readBody(req))); return true; }
      send(res, 200, readPhrases().highlights);
      return true;
    }

    if (path === '/api/gematria/import' && req.method === 'POST') {
      const body = await readBody(req, MAX_IMPORT);   // an export of a few thousand phrases, with their values, is a few megabytes
      if (!Array.isArray(body?.data?.phrases)) { send(res, 400, { error: 'That isn’t a file of saved phrases. Import reads the .json that Export makes.' }); return true; }
      send(res, 200, importPhrases(body?.data, { dryRun: !!body?.dryRun }));
      return true;
    }
    return false;
  }

  return { handle };
}
