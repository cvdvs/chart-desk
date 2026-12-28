// ============================================================
// The Calculator page (#/calc, #/calc/saved): gematria in 22 ciphers. Loaded
// on first visit, like the Sky page.
//
//   type a phrase    every cipher at once, per-word values, plexenomy,
//                    the AQ numogram zone
//   Enter            no targets: add to the Compare table
//                    targets set: Find completions
//   ⌘S / Ctrl+S      save the phrase with a note, tags and where it came from
//   Search phrases   saved phrases, the people in the app, the added books and
//                    notes, the dictionary
//
// Cipher math: ui/gematria.js (shared with the server and the tests).
// ============================================================
import { CIPHERS, ZONES, cipherOf, calculate, valueOf, wordValues, plexenomy, digitChain, isRepdigit, readSearch, letterChart, numberFacts, plain, whole } from './gematria.js';

const LABEL = Object.fromEntries(CIPHERS.map((c) => [c.key, c.label]));
// the shaped ciphers carry a mark: ● primes, ■ squares, ▲ trigonal
const MARK = { 'aq-primes': '●', 'nq-primes': '●', 'aq-squares': '■', 'nq-squares': '■', 'aq-trigonal': '▲', 'nq-trigonal': '▲' };
// how each cipher counts, in a line: the letter chart's caption and the tiles' tooltips
const ABOUT = {
  aq: 'Digits count as themselves, then a = 10 up to z = 35: the 36 places of base 36.',
  ordinal: 'The alphabet in order: a = 1 up to z = 26.',
  'aq-primes': 'The AQ places, each worth a prime: place 0 counts 1, then 2, 3, 5, 7, 11 …',
  'aq-trigonal': 'The AQ places, each worth 1 + 2 + … up to its place: 0, 1, 3, 6, 10 …',
  'aq-squares': 'The AQ places, each worth its place times itself: 0, 1, 4, 9, 16 …',
  nq: 'AQ laid on the keyboard: 1 to 0 count 0 to 9, then q = 10 along the rows to m = 35.',
  qwerty: 'Keyboard order: q = 1 along the rows to m = 26.',
  'nq-primes': 'The NQ places, each worth a prime: place 0 counts 1, then 2, 3, 5, 7, 11 …',
  'nq-squares': 'The NQ places, each worth its place times itself.',
  'nq-trigonal': 'The NQ places, each worth 1 + 2 + … up to its place.',
  synx: 'The AQ places, each worth a divisor of 1260, smallest first: 1, 2, 3, 4, 5, 6, 7, 9 …',
  unun: 'AQ plus Synx, character by character.',
  vaxen: 'Synx minus AQ, character by character.',
  'ba-denovated': 'Based Atlanteanism divided by 9.',
  satanic: 'Ordinal plus 35: a = 36 up to z = 61.',
  standard: 'Ones, then tens, then hundreds: a = 1 … i = 9, j = 10 … r = 90, s = 100 … z = 800.',
  reduction: 'Standard with the zeros dropped: 1 to 9, three times over.',
  'based-atlanteanism': 'Each letter’s Standard value, minus its Ordinal value, minus 9.',
  'div-1296': 'Digits count as themselves and a = 0; b to z take the divisors of 1296, smallest first.',
  'div-5184': '0 counts 0; 1 to z take the divisors of 5184, smallest first.',
  xc: 'XenoCurrent reads neighboring characters in pairs, as points on a ring of 54, so no character has a value of its own.',
  xca: 'XenoCurrent after folding the phrase in from both ends (first, last, second, next to last …). It reads pairs, so no character has a value of its own.',
};
const KIND_LABEL = { own: 'Own', book: 'Book', notes: 'Notes', web: 'Web', dream: 'Dream', conversation: 'Conversation' };
const SOURCE_NAME = { saved: 'Saved', names: 'People', words: 'Dictionary', library: 'Books & notes' };
// parts of speech from English Wiktionary (lib/gematria/dict.mjs letters); the Grammar row offers the first four
const POS_NAME = { n: 'noun', v: 'verb', a: 'adjective', r: 'adverb', p: 'preposition', o: 'pronoun', d: 'determiner', c: 'conjunction', i: 'interjection', u: 'number', f: 'phrase', k: 'contraction', t: 'particle' };
const POS_ORDER = 'nvarpodciuftk';
const POS_PICKS = [['n', 'Noun'], ['v', 'Verb'], ['a', 'Adjective'], ['r', 'Adverb']];
const WIKT_LICENSE = 'https://en.wiktionary.org/wiki/Wiktionary:Copyrights';
const normText = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const fmt = (n) => (Number.isFinite(n) ? n.toLocaleString('en-US') : String(n));
const sup = (n) => String(n).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);
const nth = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return fmt(n) + (s[(v - 20) % 10] || s[v] || s[0]); };
const JSON_H = { 'Content-Type': 'application/json' };
const PAGE = 60;   // cards on screen before Show more
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz', '#'];
const INBOX = ':inbox';   // the folder filter's value for phrases in no folder
const SAVE_KEY = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘S' : 'Ctrl+S';
// replaceChildren, but like h(): lists are unpacked and null or false is skipped
const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false));

// The phrases a click swapped out (Use on a result, a Compare row), each with its targets, results and place on
// the page: ← brings the last one back exactly as it was. Kept while the page is open, so Saved and back is fine.
let trail = [];
// A new phrase starts clean: AQ on screen, an automatic card, no targets. The targets it had stay one click away (↺),
// for working several phrases toward the same value.
const setTargets = (targets) => targets.filter((t) => String(t.value).trim() !== '');
function cleanStart(store) {
  const had = setTargets(store.get('cd-calc-targets', []));
  if (had.length) store.set('cd-calc-targets-last', had);
  store.set('cd-calc-targets', [{ key: 'aq', value: '' }]);
  store.set('cd-calc-focus', 'aq');
  store.set('cd-calc-card-now', null);
}

// which mount is the latest, so a page that was slow to load doesn't draw over the one opened after it
let mounts = 0;

// one keyboard listener for the page, pointed at the page currently mounted
let onKeys = null;
document.addEventListener('keydown', (e) => { if (onKeys && location.hash.startsWith('#/calc')) onKeys(e); });

function ensureCss() {
  if (document.querySelector('link[data-calc-css]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/calc.css';
  link.dataset.calcCss = '1';
  document.head.append(link);
}

export async function mountCalc(main, deps) {
  const { h, api, store, drafts, toast, downloadText } = deps;
  const mount = ++mounts;
  ensureCss();
  const view = location.hash.startsWith('#/calc/saved') ? 'saved' : 'calc';

  // a phrase handed over in the address: #/calc?p=…
  const handed = new URLSearchParams(location.hash.split('?')[1] ?? '').get('p');
  if (handed !== null) {
    if (normText(handed) !== normText(store.get('cd-calc-phrase', ''))) { cleanStart(store); trail = []; }
    store.set('cd-calc-phrase', handed);
    history.replaceState(null, '', view === 'saved' ? '#/calc/saved' : '#/calc');
  }

  let data, books;
  try {
    [data, books] = await Promise.all([api('/api/gematria/phrases'), api('/api/gematria/library').catch(() => null)]);
  } catch (e) {
    if (mount === mounts && location.hash.startsWith('#/calc')) fill(main, h('p', { class: 'warnnote', style: 'padding:20px' }, `The calculator could not load: ${e.message}`));
    return;
  }
  if (mount !== mounts || !location.hash.startsWith('#/calc')) return;   // another page was opened while it loaded

  const S = {
    saved: data.phrases, highlights: data.highlights, kinds: data.sourceKinds,
    index: new Map(),   // cipher key → value → saved phrases
    byText: new Map(),  // the phrase, lower case → the saved one
    added: (books?.files.length ?? 0) + (books?.folders.length ?? 0),   // files and folders in Books & notes
  };
  const reindex = () => {
    S.byText = new Map(S.saved.map((p) => [normText(p.text), p]));
    S.index = new Map(CIPHERS.map((c) => [c.key, new Map()]));
    for (const p of S.saved) for (const c of CIPHERS) {
      const m = S.index.get(c.key);
      const v = p.values[c.key];
      if (!m.has(v)) m.set(v, []);
      m.get(v).push(p);
    }
  };
  reindex();
  const lit = (v) => isRepdigit(v) || S.highlights.includes(v);
  // the ciphers a card shows: the phrase's own pick, or its gold values first, then the "Show on cards" picks
  const cardPicks = () => store.get('cd-calc-cards', ['aq', 'nq', 'ordinal']).filter((k) => cipherOf(k)?.key === k).slice(0, 3);
  const autoCards = (values) => [...new Set([...CIPHERS.filter((c) => lit(values[c.key])).map((c) => c.key), ...cardPicks()])].slice(0, 3);
  const cardsOf = (p) => { const own = (p.cards ?? []).filter((k) => cipherOf(k)?.key === k); return own.length ? own : autoCards(p.values); };
  // the phrase card (ui/calc-card.js, loaded the first time): the same three values its saved card shows
  async function phraseCard(text, { p = savedOf(text), keys = null, note = '' } = {}) {
    const values = calculate(text).values;
    const from = p?.source?.kind === 'notes' ? ['your notes', p.source.title].filter(Boolean).join(' in ') : '';   // the card says so, before something private is posted
    try {
      const { openPhraseCard } = await import('./calc-card.js');
      openPhraseCard({ h, toast, store, text, values, keys: keys ?? (p ? cardsOf({ ...p, values }) : autoCards(values)), lit, label: LABEL, fmt, from, note });
    } catch (e) { toast(`The phrase card could not open: ${e.message}`); }
  }
  // copy and export one phrase, as the chart pages do: the card's line as text, or the reading as Markdown with
  // what was saved about it (note, tags, collection, source)
  const lineOf = (text, values, keys) => `“${text}” = ${keys.map((k) => `${LABEL[k]} ${fmt(values[k])}`).join(' · ')}`;
  async function phraseMd(text, p) {
    const r = await fetch(`/api/gematria.md?text=${encodeURIComponent(text)}`);
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `HTTP ${r.status}`);
    const md = await r.text(), add = [];
    if (p) {
      if (p.note) add.push(p.note, '');
      const src = [p.source.kind, p.source.title, p.source.where].filter(Boolean).join(' · ');
      add.push(`_${[p.folder ? `collection ${p.folder}` : null, p.tags.length ? `tags ${p.tags.join(', ')}` : null, src ? `source ${src}` : null, `found ${String(p.found).slice(0, 10)}`].filter(Boolean).join(' · ')}_`, '');
      if (p.source.sentence) add.push(`> ${p.source.sentence.replace(/\n/g, '\n> ')}`, '');
    }
    const at = md.indexOf('| Cipher |'), more = add.map((line) => `${line.replace(/</g, '\\<')}\n`).join('');   // a < typed in a note is a <, not the start of a tag
    return at < 0 ? `${md}\n${more}` : md.slice(0, at) + more + md.slice(at);
  }
  const copyNow = (text) => (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard')))
    .then(() => { toast('Copied'); return true; }, () => { toast('Couldn’t copy here'); return false; });
  // the Markdown arrives after a fetch, and Safari only lets a copy through if it starts inside the click
  const copyLater = (later) => {
    const asText = () => later.then((t) => navigator.clipboard.writeText(t));
    let job;
    try {
      job = typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write
        ? navigator.clipboard.write([new ClipboardItem({ 'text/plain': later.then((t) => new Blob([t], { type: 'text/plain' })) })]).catch(asText)
        : asText();
    } catch { job = asText(); }
    job.then(() => toast('Copied'), (e) => toast(`Couldn’t copy: ${e?.message ?? e}`));
  };
  const mdName = (t) => `gematria-${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'phrase'}.md`;
  const saveMd = async (text, p) => {
    try { downloadText(await phraseMd(text, p), mdName(text), 'text/markdown'); toast('Saved'); }
    catch (e) { toast(`Couldn’t save: ${e.message}`); }
  };
  const copyRow = (text, values, keys, p) => h('div', { class: 'calc-card-links calc-card-copy' },
    h('button', { class: 'calc-card-link', title: 'The phrase and the values on this card', onclick: () => copyNow(lineOf(text, values, keys)) }, 'Copy text'),
    h('button', { class: 'calc-card-link', title: 'The whole reading as Markdown', onclick: () => copyLater(phraseMd(text, p)) }, 'Copy .md'),
    h('button', { class: 'calc-card-link', title: 'The whole reading as a Markdown file', onclick: () => saveMd(text, p) }, 'Save .md'));
  const reload = async () => {
    const d = await api('/api/gematria/phrases');
    S.saved = d.phrases; S.highlights = d.highlights;
    reindex();
  };
  const savedOf = (text) => S.byText.get(normText(text));

  // ☆ on a result keeps it in one click, with where it came from, in the Starred collection, to sort later. ★ again
  // takes it out (to the trash). Once anything was added to it (a note, a tag, another collection …) the star opens
  // it instead, so nothing sorted goes by accident.
  const STARRED = 'Starred';
  const onlyStarred = (p) => p.folder === STARRED && !p.note && !p.tags.length && !p.source.sentence && !p.pinned && !p.cards?.length;
  function starBtn(text, source) {
    const b = h('button', { type: 'button', class: 'calc-hit-star' });
    const show = (on) => { b.textContent = on ? '★' : '☆'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };
    b.sync = () => {
      const p = savedOf(text);
      show(!!p);
      b.title = !p ? `Keep it in ${STARRED}` : onlyStarred(p) ? `In ${STARRED}: click to take it out` : `Saved${p.folder ? ` in ${p.folder}` : ''}: click to open it`;
      b.setAttribute('aria-label', b.title);
    };
    let busy = false;
    b.addEventListener('click', async () => {
      const p = savedOf(text);
      if (busy) return;
      if (p && !onlyStarred(p)) { phraseModal({ existing: p }); return; }
      busy = true; show(!p);
      try {
        if (p) await api(`/api/gematria/phrases/${p.id}?base=${encodeURIComponent(p.edited ?? '')}`, { method: 'DELETE' });
        const kept = p ? null : await api('/api/gematria/phrases', { method: 'POST', headers: JSON_H, body: JSON.stringify({ text, source, folder: STARRED }) });
        S.saved = p ? S.saved.filter((x) => x.id !== p.id) : [kept, ...S.saved];
        reindex();
        toast(p ? `Out of ${STARRED}` : `In ${STARRED}`);
      } catch (e) { toast(p ? `${e.message} It stays saved.` : e.message, 4000); await reload().catch(() => {}); }   // a note added in another window meanwhile, say
      busy = false;
      refresh();
    });
    return b;
  }

  // ————— shared: the save / edit dialog —————
  // A phrase's fields, side by side with another version of it: a field changed on one side only is taken from that
  // side, tags and long texts changed on both are kept from both, and of a short one the typed value stays. `beside`
  // says what doesn't show in the fields.
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const FIELD_NAME = { text: 'phrase', folder: 'collection', kind: 'source', title: 'title', where: 'page or link', note: 'note', sentence: 'sentence' };
  const inWords = (k, v) => (k === 'cards' ? `the card was ${v.map((c) => LABEL[c]).join(', ') || 'automatic'} there` : v ? `the ${FIELD_NAME[k]} was “${KIND_LABEL[v] ?? v}” there` : `it had no ${FIELD_NAME[k]} there`);
  const goesOn = (long, short) => !short || (long.startsWith(short) && !/^\p{M}|^\S?[\p{L}\d]/u.test(long.slice(short.length)));   // the same words, then more (“can’t” isn’t “can” and more)
  function bothTexts(was, mine, theirs) {
    if (!goesOn(mine, was) || !goesOn(theirs, was)) return `${theirs}\n\n${mine}`;
    return goesOn(theirs, mine) ? theirs : goesOn(mine, theirs) ? mine : `${theirs}\n\n${mine.slice(was.length).trim()}`;   // what both began with, once
  }
  function mergeFields(was, mine, theirs) {
    const both = { ...theirs }, beside = [];
    for (const k of Object.keys(mine)) {
      if (same(mine[k], was[k]) || same(mine[k], theirs[k])) continue;
      if (k === 'tags') both.tags = [...theirs.tags.filter((t) => mine.tags.includes(t) || !was.tags.includes(t)), ...mine.tags.filter((t) => !was.tags.includes(t) && !theirs.tags.includes(t))];
      else if (same(theirs[k], was[k])) both[k] = mine[k];
      else if ((k === 'note' || k === 'sentence') && !mine[k].trim()) beside.push(`you had emptied the ${k} here`);
      else if ((k === 'note' || k === 'sentence') && theirs[k]) both[k] = bothTexts(was[k], mine[k], theirs[k]);
      else { both[k] = mine[k]; beside.push(inWords(k, theirs[k])); }
    }
    return { both, beside };
  }
  const asFields = (x) => ({ text: x.text, note: x.note, tags: x.tags, folder: x.folder, pinned: x.pinned, cards: x.cards ?? [], ...x.source });
  const tidy = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : JSON.stringify(v));
  const holds = (p, f) => Object.keys(f).every((k) => tidy(f[k]) === tidy(asFields(p)[k]));   // these fields are what is saved
  /** typed: { was, now } = the fields of the dialog this one follows (the phrase turned out to be saved already), as it opened and as they were left
   *  draft: what a window that closed had in this dialog (keepDraft). It goes on from there */
  function phraseModal({ text = '', existing = null, preset = {}, typed = null, draft = null } = {}) {
    if (document.querySelector('#modal-root .calc-modal')) return;
    if (draft) existing = draft.existing;
    const p = existing ?? {};
    let base = p.edited;   // the version on screen: the server refuses to write over a newer one
    const sticky = store.get('cd-calc-source', { kind: 'own', title: '', where: '' });
    const src = existing ? p.source : { ...sticky, sentence: '', ...preset.source };
    const textIn = h('input', { type: 'text', value: existing ? p.text : text, spellcheck: 'false' });
    const noteIn = h('textarea', { rows: '3', placeholder: 'What it means to you, what it connects to' });
    noteIn.value = p.note ?? '';
    const known = [...new Set(S.saved.flatMap((x) => x.tags))].sort();
    let tags = [...(p.tags ?? preset.tags ?? [])];
    const newTag = h('input', { type: 'text', placeholder: 'new tag', autocomplete: 'off' });
    const tagBox = h('div', { class: 'tag-pick' }, newTag);
    const drawTags = () => {   // around the field, which keeps the focus and what is being typed in it
      for (const b of tagBox.querySelectorAll('button')) b.remove();
      newTag.before(...[...new Set([...known, ...tags])].sort().map((t) => h('button', {
        type: 'button', class: 'pill' + (tags.includes(t) ? ' on' : ''),
        onclick: () => { tags = tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]; drawTags(); keepFocus(); },
      }, t)));
    };
    const allTags = () => [...new Set([...tags, ...newTag.value.split(',').map((x) => x.trim().replace(/\s+/g, ' ').toLowerCase()).filter(Boolean)])];   // one that was typed and not entered counts too
    newTag.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ',') return;
      e.preventDefault(); e.stopPropagation();
      tags = allTags(); newTag.value = '';
      drawTags();
    });
    drawTags();
    const folders = [...new Set(S.saved.map((x) => x.folder).filter(Boolean))].sort();
    const folderIn = h('input', { type: 'text', value: p.folder ?? preset.folder ?? '', placeholder: 'None', list: 'calc-folders' });
    const kindSel = h('select', {}, S.kinds.map((k) => h('option', { value: k }, KIND_LABEL[k] ?? k)));
    kindSel.value = src.kind ?? 'own';
    const titleIn = h('input', { type: 'text', value: src.title ?? '', placeholder: 'Book, article, note title' });
    const whereIn = h('input', { type: 'text', value: src.where ?? '', placeholder: 'Page, link or date' });
    const sentIn = h('textarea', { rows: '2', placeholder: 'The sentence it came from' });
    sentIn.value = src.sentence ?? '';
    const pinIn = h('input', { type: 'checkbox' });
    pinIn.checked = !!p.pinned;
    const live = h('p', { class: 'calc-modal-live' });
    const drawLive = () => {
      const t = textIn.value.trim();
      live.textContent = t ? `AQ ${valueOf(t, 'aq')} · Ordinal ${valueOf(t, 'ordinal')} · Standard ${valueOf(t, 'standard')}` : '';
    };
    textIn.addEventListener('input', drawLive);
    drawLive();
    // the card's values, as bubbles: gold ones on their own, others from the list, three at most
    let cards = (p.cards ?? preset.cards ?? []).filter((k) => cipherOf(k)?.key === k);   // [] = automatic
    const cardsBox = h('div', { class: 'calc-cardchips' });
    const cardsNote = h('p', { class: 'calc-cardchips-note' });
    const drawCards = () => {
      const t = textIn.value.trim();
      const values = calculate(t).values;
      const keys = cards.length ? cards : autoCards(values);
      const set = (next) => { cards = next; drawCards(); keepFocus(); };
      const full = keys.length >= 3;
      const add = h('select', { class: 'calc-coll calc-cardchip-add', 'aria-label': 'Add a cipher to the card', title: full ? 'Take one off to swap it' : 'Add a cipher to the card', disabled: full ? '' : null },
        h('option', { value: '' }, full ? 'Three at most' : '+ Add a cipher'),
        CIPHERS.filter((c) => !keys.includes(c.key)).map((c) => h('option', { value: c.key }, `${c.label}${t ? ` ${fmt(values[c.key])}` : ''}${t && lit(values[c.key]) ? ' · gold' : ''}`)));
      add.addEventListener('change', () => { if (add.value) set([...keys, add.value]); });
      fill(cardsBox, keys.map((k) => h('span', { class: 'calc-cardchip' + (t && lit(values[k]) ? ' lit' : ''), 'data-c': k },
        h('span', { class: 'k' }, LABEL[k]), t ? h('b', {}, fmt(values[k])) : null,
        h('button', { type: 'button', class: 'calc-cardchip-x', title: `Take ${LABEL[k]} off the card`, 'aria-label': `Take ${LABEL[k]} off the card`, onclick: () => set(keys.filter((x) => x !== k)) }, '×'))), add);
      fill(cardsNote, cards.length ? ['Your pick for this phrase. ', h('button', { type: 'button', class: 'calc-card-link', onclick: () => set([]) }, 'Back to automatic')]
        : 'Automatic: gold values first, then your card picks.');
    };
    textIn.addEventListener('input', drawCards);
    drawCards();
    const err = h('p', { class: 'warnnote', role: 'status', hidden: '' });
    const say = (...what) => { err.hidden = false; fill(err, ...what); err.scrollIntoView({ block: 'nearest' }); };
    // a question waits to be read: the second half of a double press comes too soon to be its answer
    let askedAt = -Infinity, leaveAt = -Infinity, question = '';
    const ask = (what) => { askedAt = performance.now(); question = what; say(what); };
    const justNow = (t) => performance.now() - t < 1000;

    const read = () => ({
      text: textIn.value, note: noteIn.value, tags: allTags(), folder: folderIn.value.trim(), pinned: pinIn.checked, cards: [...cards],
      kind: kindSel.value, title: titleIn.value, where: whereIn.value, sentence: sentIn.value,
    });
    const write = (f) => {
      textIn.value = f.text; noteIn.value = f.note; folderIn.value = f.folder; pinIn.checked = f.pinned;
      kindSel.value = f.kind; titleIn.value = f.title; whereIn.value = f.where; sentIn.value = f.sentence;
      tags = [...f.tags]; newTag.value = ''; cards = [...f.cards];
      drawTags(); drawLive(); drawCards();
    };
    let was = read();
    const lay = (from, now, over) => {   // what was typed, over the version there is now
      write(over);
      const { both, beside } = mergeFields(from, now, (was = read()));
      write(both);
      return beside.length ? `, except that ${beside.join(', and ')}` : '';
    };
    let busy = false, sent = null;   // busy: what the save under way holds · sent: what one held whose answer never came
    // What is typed is kept in this browser at every change, with the version it started from and the question it was
    // asked, until it is saved or given up: after a reload or a crash the dialog opens again and goes on from there
    const keepDraft = (at) => {
      if (!modal.isConnected) return;   // the press that closed it gets here too
      const now = read();
      if (!busy && !sent && same(now, was)) drafts.drop('phrase');
      else drafts.keep('phrase', { existing, base, was, now, tags, newTag: newTag.value, sent: busy || sent, question }, at);
    };
    const submit = async () => {
      if (busy || justNow(askedAt)) return;
      const f = read(), { kind, title, where, sentence, ...rest } = f, body = { ...rest, source: { kind, title, where, sentence } };
      busy = f;
      keepDraft();
      try {
        const r = await fetch(`/api/gematria/phrases${existing ? `/${existing.id}` : ''}`, { method: existing ? 'PATCH' : 'POST', headers: JSON_H, body: JSON.stringify(existing ? { ...body, base } : body) });
        const out = await r.json().catch(() => ({})), there = out.current ?? out.existing;
        if (r.status === 409 && sent && there && holds(there, sent)) {   // that save had arrived: this one goes on from it
          existing = there; base = there.edited; was = sent; sent = null; busy = false;
          return submit();
        }
        if (r.status === 409 && out.existing) {
          say(`Already saved as “${out.existing.text}”. `, h('button', { class: 'btn sm', onclick: () => {
            close();
            phraseModal({ existing: out.existing, typed: { was, now: { ...read(), text: was.text } } });
          } }, 'Open it'));
        } else if (r.status === 409 && out.current) {
          base = out.current.edited;
          ask(`This phrase was changed in another window too. The fields now hold both versions${lay(was, read(), asFields(out.current))}. Look them over and press Save again.`);
        } else if (r.status === 404 && existing) {
          existing = null;
          ask('This phrase was deleted in another window. Press Save again to save it as a new one.');
        } else if (!r.ok) throw new Error(out.error ?? `Chart Desk answered with an error (${r.status}).`);
        else {
          sent = null;
          if (!existing) store.set('cd-calc-source', { kind, title, where });
          if (modal.isConnected && !same(read(), f)) {   // still typing: the dialog stays
            existing = out; base = out.edited; was = f; question = '';
            say('Saved, without what you changed just now. Press Save again to keep that too.');
          } else {
            close();
            toast(!existing && f.folder ? `Saved to ${f.folder}` : 'Saved');
          }
          await reload().catch(() => {});
          refresh();
        }
      } catch (e) {
        if (e instanceof TypeError) sent = f;
        say(e instanceof TypeError ? 'Chart Desk isn’t answering, so this may not be saved yet. Press Save again in a moment.' : e.message);
      }
      busy = false;
      keepDraft();
    };
    // Escape or a press outside is easy to do by accident: with something typed, the first one only says so
    let asked = null;
    const leave = () => {
      if (justNow(askedAt)) return;
      const now = JSON.stringify(read());
      if (now === asked && justNow(leaveAt)) return;
      if (now === JSON.stringify(was) || now === asked) { close(); return; }
      asked = now; leaveAt = performance.now();
      say('Not saved yet. ', h('button', { class: 'btn sm', onclick: () => close() }, 'Close without saving'));
    };
    const field = (label, ...kids) => h('div', { class: 'field' }, h('label', {}, label), ...kids);
    // a redrawn bubble takes the focus with it: hand it back to the dialog, so Escape and ⌘S stay the dialog's
    const keepFocus = () => { const d = modal.firstElementChild; if (!d.contains(document.activeElement)) d.focus({ preventScroll: true }); };
    const modal = h('div', { class: 'overlay', onclick: (e) => { if (e.target === modal) leave(); } },
      h('div', { class: 'modal calc-modal', role: 'dialog', 'aria-label': existing ? 'Edit phrase' : 'Save phrase', tabindex: '-1' },
        h('h3', {}, existing ? 'Edit phrase' : 'Save phrase'),
        draft ? h('p', { class: 'calc-modal-back' }, `Not saved yet. The page closed while you were typing, ${when(draft.at)}.`) : null,
        field('Phrase', textIn, live),
        field('Note', noteIn),
        field('Tags', tagBox),
        field('On the card', cardsBox, cardsNote),
        h('div', { class: 'calc-modal-row' },
          field('Collection', folderIn, h('datalist', { id: 'calc-folders' }, folders.map((f) => h('option', { value: f })))),
          h('label', { class: 'calc-pin' }, pinIn, 'Pin')),
        h('div', { class: 'calc-modal-src' },
          field('Source', kindSel), field('Title', titleIn), field('Where', whereIn)),
        field('Sentence', sentIn),
        err,
        h('div', { class: 'modal-foot' },
          existing ? h('span', { class: 'calc-modal-dates' }, `found ${String(p.found).slice(0, 10)} · edited ${String(p.edited).slice(0, 10)}`) : h('span', { class: 'calc-modal-dates' }, h('span', { class: 'calc-key' }, `${SAVE_KEY} or Enter saves`)),
          h('div', { class: 'right' },
            h('button', { class: 'btn', onclick: () => { if (!justNow(askedAt)) close(); } }, 'Cancel'),
            h('button', { class: 'btn primary', onclick: submit }, 'Save')))));
    modal.addEventListener('keydown', (e) => {
      // a key held down would answer the question it has just raised: only the first press counts
      const once = (act) => { e.preventDefault(); e.stopPropagation(); if (!e.repeat) act(); };
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') once(submit);
      else if (e.key === 'Escape' && !e.isComposing) once(leave);
      else if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target !== newTag && !e.isComposing) once(submit);
      else if (e.key === 'Enter' && e.target.tagName === 'BUTTON' && e.repeat) e.preventDefault();
    });
    for (const on of ['input', 'change', 'click', 'keyup']) modal.addEventListener(on, () => keepDraft());
    const close = () => {
      if (!modal.isConnected) return;   // given up while it was being saved: another one may be open by now
      modal.remove();
      drafts.drop('phrase');
      if (sent) reload().then(() => refresh()).catch(() => {});   // it may be saved after all: the page shows what is
      if (draft) takeUp();   // two windows may have closed: the other one's words come next
    };
    document.querySelector('#modal-root').append(modal);
    (draft ? modal.firstElementChild : noteIn).focus();   // one that comes up by itself takes no keys: they were meant for the page
    if (typed) {
      const beside = lay(typed.was, typed.now, read());
      if (!same(read(), was)) ask(`It was saved already, and what you typed is laid over it${beside}. Press Save to keep it.`);
    }
    if (draft) {
      ({ base, was, sent } = draft);
      write({ ...draft.now, tags: draft.tags });
      newTag.value = draft.newTag;
      askedAt = performance.now();   // it came up by itself: a press meant for the page doesn't answer it
      if (draft.question) ask(draft.question);
    }
    keepDraft(draft?.at);
  }
  const when = (at) => {
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5), as = (format) => new Intl.DateTimeFormat('en-GB', format).format(at);
    return `${['today', 'yesterday'][days] ?? `on ${as({ day: 'numeric', month: 'long' })}`} at ${as({ hour: '2-digit', minute: '2-digit' })}`;
  };
  /** The save dialog opens again by itself with what a closed window left in it (unless that had just been saved) */
  const takeUp = () => drafts.left('phrase', (draft) => {
    const { existing, now, sent } = draft, there = existing ? S.saved.find((p) => p.id === existing.id) : savedOf(now.text);
    if (sent && there && same(now, sent) && holds(there, sent)) return true;
    if (mount !== mounts || !location.hash.startsWith('#/calc') || document.querySelector('#modal-root .overlay')) return false;
    phraseModal({ draft });
    return true;
  });

  const savedLabel = () => `Saved${S.saved.length ? ` · ${fmt(S.saved.length)}` : ''}`;
  const seg = h('div', { class: 'seg' },
    h('button', { class: view === 'calc' ? 'on' : '', onclick: () => { location.hash = '#/calc'; } }, 'Calculator'),
    h('button', { class: view === 'saved' ? 'on' : '', onclick: () => { location.hash = '#/calc/saved'; } }, savedLabel()));
  const head = h('div', { class: 'calc-head' }, h('h2', {}, 'Calculator'), seg);

  let refresh = () => {};
  takeUp();
  if (view === 'saved') { mountSaved(); return; }
  mountCalculator();

  // ══════════════════════ the calculator ══════════════════════
  function mountCalculator() {
    const st = {
      targets: store.get('cd-calc-targets', [{ key: 'aq', value: '' }]),
      keepOpen: store.get('cd-calc-targets-keep', false),
      focus: cipherOf(store.get('cd-calc-focus', 'aq'))?.key ?? 'aq',
      compare: store.get('cd-calc-compare', []),
      chart: store.get('cd-calc-chart', false),
      litValue: null,
      cards: store.get('cd-calc-card-now', null),   // the card order for a phrase that isn't saved; null = automatic
      lastTargets: store.get('cd-calc-targets-last', null),
      search: null,   // the search on screen: { q, targets, letter, words, pos, theme, from, shelf, book, page, title, counts, shelves, books }
      theme: '',      // Closest to: the theme, kept from one search to the next
    };
    let targetsOpen = st.keepOpen || st.targets.some((t) => String(t.value).trim() !== '');
    const saveTargets = () => store.set('cd-calc-targets', st.targets);
    const activeTargets = () => setTargets(st.targets);
    const targetSum = (list) => list.map((t) => `${LABEL[t.key] ?? t.key} ${t.value}`).join(' · ');
    const scroller = main.closest('.main') ?? document.scrollingElement;
    const booksLink = (label) => h('button', { type: 'button', class: 'calc-card-link', onclick: () => {
      store.set('cd-calc-saved', { ...store.get('cd-calc-saved', {}), tab: 'library' });
      location.hash = '#/calc/saved';
    } }, label);

    const input = h('input', { type: 'text', class: 'calc-input', value: store.get('cd-calc-phrase', ''), spellcheck: 'false', autocomplete: 'off', placeholder: 'A phrase, values in grid order (93, 57), or AQ=93', 'aria-label': 'Phrase or cipher values' });
    const goBtn = h('button', { class: 'btn primary calc-go', onclick: () => runSearch() });
    const tgtToggle = h('button', { class: 'calc-tool', onclick: () => { targetsOpen = !targetsOpen; drawTargets(); } });
    const reuseBtn = h('button', { class: 'calc-tool calc-reuse', hidden: '', title: 'Aim at your last targets again', onclick: () => {
      st.targets = st.lastTargets.map((t) => ({ ...t })); saveTargets(); targetsOpen = true; changed();
    } });
    const backBox = h('div', { class: 'calc-back' });
    const key = (k) => h('span', { class: 'calc-key' }, ` ${k}`);
    const tools = h('div', { class: 'calc-tools' },
      tgtToggle, reuseBtn,
      h('span', { class: 'calc-tools-gap' }),
      h('button', { class: 'calc-tool', title: 'Add to the Compare table (Enter)', onclick: () => addCompare() }, 'Compare', key('↵')),
      h('button', { class: 'calc-tool', title: `Save with a note, tags and source (${SAVE_KEY})`, onclick: () => saveCurrent() }, 'Save', key(SAVE_KEY)),
      h('button', { class: 'calc-tool', title: 'A square picture of this reading, to keep or share', onclick: () => openCard() }, 'Phrase card'));
    const targetsBox = h('div', { class: 'calc-targets' });
    const planLine = h('p', { class: 'calc-plan' });
    const reading = h('div', { class: 'calc-reading' });
    const results = h('div', { class: 'card calc-results', hidden: '' });
    const grid = h('div', { class: 'calc-grid' });
    const cardRow = h('div', { class: 'calc-cardrow', hidden: '' });
    const hlBox = h('div', { class: 'calc-hl', hidden: '' });
    const compareBox = h('div');

    fill(main, h('div', { class: 'calc' },
      head,
      h('div', { class: 'card calc-entry' },
        backBox,
        h('div', { class: 'calc-entry-row' }, input, goBtn),
        tools, targetsBox, planLine),
      reading,
      results,
      h('div', { class: 'card', onpointerdown: startDrag },
        h('div', { class: 'card-toolbar' }, h('h3', { style: 'margin:0' }, 'Ciphers'),
          h('button', { class: 'btn sm', onclick: () => { hlBox.hidden = !hlBox.hidden; drawHighlights(); } }, 'Highlight values')),
        hlBox, cardRow, grid,
        h('p', { class: 'legend' }, 'Click a cipher to break the phrase down in it', matchMedia('(pointer: coarse)').matches ? ', or hold it and drag it up to put it on the phrase card' : ', or drag it up to put it on the phrase card',
          '. ×N: saved phrases with the same value. Gold: 111 … 9999, and your own highlight values.')),
      compareBox));

    // ————— reading the phrase —————
    const phrase = () => input.value;
    function drawPlan() {
      const plan = readSearch(phrase(), { targets: activeTargets() });
      goBtn.textContent = activeTargets().length ? 'Find completions' : 'Search phrases';
      goBtn.disabled = !plan.mode;
      planLine.textContent = phrase().trim() ? plan.description : '';
      planLine.classList.toggle('bad', !!plan.error);
      return plan;
    }
    function drawReading() {
      const text = phrase();
      const r = calculate(text);
      const c = cipherOf(st.focus);
      const v = r.values[c.key];
      if (!text.trim()) {
        fill(reading, h('p', { class: 'md-note calc-empty' }, 'Type a phrase to count it in all 22 ciphers.'),
          S.added ? null : h('p', { class: 'md-note calc-empty' }, 'Search phrases looks through a free dictionary, your saved phrases and the people in Chart Desk. ', booksLink('Add your own books and notes'), ' and it looks through those too.'));
        return r;
      }
      const words = wordValues(text, c.key);
      const chain = digitChain(r.values.aq);
      const zone = ZONES[chain[chain.length - 1]];
      // centered: counts, the sum, the cipher, the words, then the number's facts
      fill(reading, h('div', { class: 'calc-read', 'data-c': c.key },
        h('div', { class: 'calc-counts' }, `${r.letters} letter${r.letters === 1 ? '' : 's'} · ${r.words} word${r.words === 1 ? '' : 's'}`),
        h('div', { class: 'calc-sum' },
          h('span', { class: 'calc-sum-text' }, text.trim()),
          h('span', { class: 'calc-sum-eq' }, '='),
          h('span', { class: 'calc-sum-val' + (lit(v) ? ' lit' : '') }, fmt(v))),
        h('div', { class: 'calc-sum-cipher' }, c.label),
        h('div', { class: 'calc-words' },
          words.map((w) => h('div', { class: 'calc-word' }, h('span', { class: 'w' }, w.word), h('span', { class: 'v' + (lit(w.value) ? ' lit' : '') }, fmt(w.value)))),
          words.length > 1 ? h('div', { class: 'calc-word total' }, h('span', { class: 'w' }, c.additive ? 'sum' : 'whole'), h('span', { class: 'v' + (lit(v) ? ' lit' : '') }, fmt(v))) : null),
        h('div', { class: 'calc-facts' },
          h('p', {}, h('span', { class: 'k' }, 'Plexenomy'), h('span', { class: 'mono' }, `${fmt(v)} = ${plexenomy(v)}`)),
          h('p', {}, h('span', { class: 'k' }, 'Numogram'),
            `AQ ${chain.join(' → ')} · Zone ${zone.zone} · ${zone.region} · syzygy ${zone.syzygy}${zone.demon ? ` (${zone.demon})` : ''}${zone.gate ? ` · ${zone.gate}` : ''}`),
          numberLine(v, c),
          !c.additive ? h('p', { class: 'calc-aside' }, `${c.label} reads letter pairs across the phrase, so word values don’t add up to the whole.`) : null),
        h('div', { class: 'calc-reading-acts' },
          h('button', { class: 'btn sm', onclick: () => runSearch({ q: `${c.key}=${v}`, targets: [], title: `Phrases with ${c.label} ${fmt(v)}` }) }, `Find phrases with ${c.label} ${fmt(v)}`),
          h('button', { class: 'btn sm calc-chart-btn' + (st.chart ? ' on' : ''), 'aria-pressed': String(st.chart), title: 'What each letter is worth in this cipher', onclick: () => { st.chart = !st.chart; store.set('cd-calc-chart', st.chart); refresh(); } }, 'Letter values')),
        st.chart ? chartOf(c, text) : null));
      return r;
    }
    // the number itself: its factors, and whether it is prime, square or triangular
    function numberLine(v, c) {
      const f = numberFacts(v);
      if (f.size < 2) return null;
      const term = (word, title) => h('span', { class: 'calc-term', title }, word);
      const lead = v < 0 ? `${fmt(v)}, read by its size: ${fmt(f.size)}` : fmt(v);
      const k = f.triangular;
      return h('p', {}, h('span', { class: 'k' }, 'Number'),
        f.prime ? [`${lead} is `, term('prime', 'Only 1 and itself divide it'), f.nthPrime ? `, the ${nth(f.nthPrime)}` : '']
          : `${lead} = ${f.factors.map(([n, e]) => fmt(n) + (e > 1 ? sup(e) : '')).join(' × ')}`,
        f.square ? [' · a ', term('square', 'A number times itself'), `: ${fmt(f.square)} × ${fmt(f.square)}`] : null,
        k ? [' · ', term('triangular', 'The sum 1 + 2 + 3 … up to some number'), `: ${k < 4 ? Array.from({ length: k }, (_, i) => i + 1).join(' + ') : `1 + 2 + … + ${fmt(k)}`}`] : null,
        c.key !== 'aq' && f.digits.length > 1 ? [' · ', term('digits', 'Add the digits, then again, down to one digit'), ` ${f.digits.slice(1).join(' → ')}`] : null);
    }
    // what each letter is worth in the cipher on screen; the phrase's own letters are marked
    function chartOf(c, text) {
      const rows = letterChart(c.key);
      const about = h('p', { class: 'calc-chart-about' }, h('b', {}, c.label), ` · ${ABOUT[c.key]}`);
      if (!rows) return h('div', { class: 'calc-chart' }, about);
      const used = new Set(plain(text));
      return h('div', { class: 'calc-chart' }, about,
        rows.map((row) => h('div', { class: 'calc-chart-row' }, row.map(({ ch, value }) =>
          h('span', { class: 'calc-chart-cell' + (used.has(ch) ? ' in' : ''), title: `${ch} = ${value}` }, h('span', { class: 'l' }, ch), h('span', { class: 'n' }, fmt(value)))))),
        h('p', { class: 'calc-chart-foot' }, 'Marked: the characters in your phrase. Accented letters count as plain ones, like ș as s. Spaces and anything else not shown count 0.'));
    }

    // ————— the 22 tiles —————
    function drawGrid(r) {
      const text = normText(phrase());
      const onCard = text ? cardNow(r.values).keys : [];
      fill(grid, ...CIPHERS.map((c) => {
        const v = r.values[c.key];
        const place = onCard.indexOf(c.key) + 1;
        const same = text ? (S.index.get(c.key).get(v) ?? []).filter((p) => normText(p.text) !== text) : [];
        return h('div', { class: 'calc-tile' + (st.focus === c.key ? ' on' : '') + (text && lit(v) ? ' lit' : ''), 'data-c': c.key },
          h('button', { class: 'calc-tile-main', title: `${c.label}: ${ABOUT[c.key]}`, onclick: () => { st.focus = c.key; store.set('cd-calc-focus', c.key); refresh(); } },
            h('span', { class: 'calc-tile-name' }, c.label, MARK[c.key] ? h('span', { class: 'calc-tile-mark', 'aria-hidden': 'true' }, MARK[c.key]) : null),
            h('span', { class: 'calc-tile-val' }, text ? fmt(v) : '·')),
          same.length ? h('button', {
            class: 'calc-tile-same', title: `${same.length} saved phrase${same.length === 1 ? '' : 's'} with ${c.label} ${fmt(v)}`,
            onclick: () => showSavedSame(c.key, v),
          }, `×${same.length}`) : null,
          place ? h('span', { class: 'calc-tile-place', title: place === 1 ? 'The big number on the card' : `Number ${place} on the card` }, String(place)) : null);
      }));
    }

    // ————— the phrase card's values, above the tiles: three at most, the first drawn big —————
    // A saved phrase keeps its own order (its `cards`); any other keeps it until the next phrase.
    const cardNow = (values = calculate(phrase()).values) => {
      const p = savedOf(phrase());
      const own = ((p ? p.cards : st.cards) ?? []).filter((k) => cipherOf(k)?.key === k);
      return { p, own: own.length > 0, keys: own.length ? own : autoCards(values) };
    };
    function openCard() {
      const t = phrase().trim();
      if (t) phraseCard(t, { keys: cardNow().keys }); else input.focus();
    }
    let saving = Promise.resolve();   // a saved phrase's changes go out one after another, so the last one always wins
    function setCards(keys) {   // [] = automatic
      const { p } = cardNow();
      if (p) {
        p.cards = keys;   // counts at once: the next drag starts from it, however slow the connection
        saving = saving.then(() => api(`/api/gematria/phrases/${p.id}`, { method: 'PATCH', headers: JSON_H, body: JSON.stringify({ cards: keys }) }))
          .then((r) => {   // all of it, so the next Save starts from what is there now; the order stays the one on screen, which may be newer
            Object.assign(p, r, { cards: p.cards }); reindex();
            toast(keys.length ? 'Card order saved with this phrase' : 'Card back to automatic');
          },
            async (e) => { toast(e.message); await reload().catch(() => {}); refresh(); });
      } else {
        st.cards = keys.length ? keys : null;
        store.set('cd-calc-card-now', st.cards);
      }
      refresh();
    }
    // keys and lifted: how the row would look if the tile were let go now
    function drawCardRow(values = calculate(phrase()).values, keys = null, lifted = null) {
      cardRow.hidden = !phrase().trim();
      if (cardRow.hidden) return;
      const now = cardNow(values), show = keys ?? now.keys;
      const add = show.length < 3 && !keys ? h('select', { class: 'calc-coll calc-cardchip-add', 'aria-label': 'Add a cipher to the card' },
        h('option', { value: '' }, '+ Add a cipher'),
        CIPHERS.filter((c) => !show.includes(c.key)).map((c) => h('option', { value: c.key }, `${c.label} ${fmt(values[c.key])}${lit(values[c.key]) ? ' · gold' : ''}`))) : null;
      add?.addEventListener('change', () => { if (add.value) setCards([...show, add.value]); });
      [...cardRow.children].forEach((el) => { if (!el.classList.contains('calc-held')) el.remove(); });
      cardRow.append(h('span', { class: 'calc-filter-k' }, 'On the card'),
        h('div', { class: 'calc-cardchips' }, show.map((k, i) => h('span', { class: 'calc-cardchip' + (lit(values[k]) ? ' lit' : '') + (i ? '' : ' big') + (k === lifted ? ' lifted' : ''), 'data-c': k },
          i ? h('button', { type: 'button', class: 'calc-cardchip-up', title: `Draw ${LABEL[k]} big`, onclick: () => setCards([k, ...show.filter((x) => x !== k)]) }, LABEL[k])
            : h('span', { class: 'k', title: 'The big number' }, LABEL[k]),
          h('b', {}, fmt(values[k])),
          h('button', { type: 'button', class: 'calc-cardchip-x', title: `Take ${LABEL[k]} off the card`, 'aria-label': `Take ${LABEL[k]} off the card`, onclick: () => setCards(show.filter((x) => x !== k)) }, '×'))), add),
        h('span', { class: 'calc-cardrow-end' },
          now.own && !keys ? h('button', { type: 'button', class: 'calc-card-link', title: 'Gold values first, then your card picks', onclick: () => setCards([]) }, 'Back to automatic') : null,
          h('button', { type: 'button', class: 'btn sm', title: 'See it as a picture, with these values', onclick: () => openCard() }, 'Phrase card')));
    }
    // Drag a tile up into the row, or a bubble along it. The row shows the result before it is let go; let go anywhere
    // else, or press Escape, and nothing changes. By touch a tile is held a moment first, so a swipe still scrolls.
    const HOLD_MS = 320, ABOVE = 52;   // on touch the bubble rides above the finger, and lands where the bubble is
    let dragging = false, late = false;   // late: something finished saving mid-drag, so redraw once the bubble is down
    function startDrag(e) {
      const from = e.target.closest('.calc-tile, .calc-cardrow .calc-cardchip');
      if (!from || dragging || e.button || !e.isPrimary || !phrase().trim() || e.target.closest('.calc-tile-same, .calc-cardchip-x')) return;
      const touch = e.pointerType !== 'mouse';   // a pen too
      const key = from.dataset.c, values = calculate(phrase()).values, now = cardNow(values).keys;
      const rest = now.filter((k) => k !== key);
      let ghost = null, box = null, mids = [], next = null;
      const lift = () => {
        dragging = true;
        ghost = h('span', { class: 'calc-cardchip calc-ghost' + (touch ? ' touch' : '') + (lit(values[key]) ? ' lit' : ''), 'data-c': key }, h('span', { class: 'k' }, LABEL[key]), h('b', {}, fmt(values[key])));
        document.body.append(ghost);
        document.body.classList.add('calc-dragging');
        from.classList.add('dragging');
        if (touch && cardRow.contains(from)) {   // redrawing the bubble under a finger would end the touch: it stays, unseen, and a copy shows
          from.parentElement.classList.add('calc-held');
          drawCardRow(values, now, key);
        }
        const top = cardRow.getBoundingClientRect().top;
        cardRow.classList.add('dropping');   // sticks to the top of the window if the row is scrolled away
        box = cardRow.getBoundingClientRect();
        cardRow.classList.toggle('stuck', box.top > top + 1);   // then it needs a backing, over the tiles
        cardRow.style.minHeight = `${box.height}px`;   // the tiles below stay put while the row redraws
        mids = rest.map((k) => { const r = cardRow.querySelector(`:not(.calc-held) > .calc-cardchip[data-c="${k}"]`).getBoundingClientRect(); return { x: (r.left + r.right) / 2, top: r.top, bottom: r.bottom }; });
      };
      const carry = (ev, moved) => {
        const x = ev.clientX, y = ev.clientY - (touch ? ABOVE : 0);
        ghost.style.left = `${x}px`;
        ghost.style.top = `${y}px`;
        const over = moved && y > box.top - 26 && y < box.bottom + 26;   // any distance to the side: a phone's edge is the row's end
        let at = mids.filter((m) => y > m.bottom || (y >= m.top && x > m.x)).length;
        at = Math.min(at, 2);   // past a full row: it takes the third place
        const to = over ? [...rest.slice(0, at), key, ...rest.slice(at)].slice(0, 3) : null;
        if (String(to) === String(next)) return;
        next = to;
        cardRow.classList.toggle('over', over);
        ghost.style.opacity = over ? 0 : 1;   // over the row, the row itself shows where it lands
        drawCardRow(values, next ?? now, next ? key : null);
      };
      const move = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        const far = Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY);
        if (!ghost) {
          if (touch) { if (far > 10) end(ev); return; }   // off before the hold is up: a swipe
          if (far < 6) return;
          lift();
        }
        ev.preventDefault();
        carry(ev, !touch || far > 10);
      };
      const end = (ev) => {
        clearTimeout(hold);
        for (const [type, fn] of [['pointermove', move], ['pointerup', end], ['pointercancel', end], ['keydown', esc]]) window.removeEventListener(type, fn, true);
        if (!ghost) return;   // it was a click, or a swipe
        dragging = false;
        ghost.remove();
        document.body.classList.remove('calc-dragging');
        from.classList.remove('dragging');
        cardRow.querySelector('.calc-held')?.remove();
        cardRow.classList.remove('dropping', 'stuck', 'over');
        cardRow.style.minHeight = '';
        const swallow = (c) => { c.stopPropagation(); c.preventDefault(); };   // the click a drag ends with isn't a pick
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, true), touch ? 350 : 0);
        const redraw = late;
        late = false;
        if (ev.type === 'pointerup' && next && String(next) !== String(now)) setCards(next); else if (redraw) refresh(); else drawCardRow();
      };
      const esc = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); end(ev); } };
      const hold = touch ? setTimeout(() => { if (from.isConnected) { lift(); carry(e, false); } else end(e); }, HOLD_MS) : null;
      for (const [type, fn] of [['pointermove', move], ['pointerup', end], ['pointercancel', end], ['keydown', esc]]) window.addEventListener(type, fn, true);
    }
    // while a finger carries a bubble the page holds still, and a long press opens no menu
    cardRow.parentElement.addEventListener('touchmove', (e) => { if (dragging && e.cancelable) e.preventDefault(); }, { passive: false });
    cardRow.parentElement.addEventListener('contextmenu', (e) => { if (dragging) e.preventDefault(); });

    // ————— cipher targets —————
    function drawTargets() {
      const act = activeTargets();
      fill(tgtToggle, 'Cipher targets ', h('span', { class: 'calc-caret' }, targetsOpen ? '▴' : '▾'),
        act.length ? h('span', { class: 'calc-tool-sum' }, targetSum(act)) : null);
      targetsBox.hidden = !targetsOpen;
      if (!targetsOpen) return;
      const rows = st.targets.map((t, i) => {
        const sel = h('select', { 'aria-label': 'Cipher' }, CIPHERS.map((c) => h('option', { value: c.key }, c.label)));
        sel.value = t.key;
        sel.addEventListener('change', () => { t.key = sel.value; saveTargets(); changed(); targetsBox.querySelectorAll('select')[i]?.focus(); });   // the rows are new ones
        const val = h('input', { type: 'text', inputmode: 'numeric', value: t.value, placeholder: 'Value', 'aria-label': 'Target', class: 'calc-tgt-in' });
        const need = h('span', { class: 'calc-need' });
        const drawNeed = () => {
          const target = whole(t.value);
          need.textContent = target === null || !phrase().trim() ? '—' : fmt(target - valueOf(phrase(), t.key));
        };
        drawNeed();
        val.addEventListener('input', () => { t.value = val.value; saveTargets(); drawNeed(); changed({ keepTargets: true }); });
        val.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); runSearch(); } });
        return h('div', { class: 'calc-tgt-row' }, sel, val, need,
          h('button', { class: 'calc-x', title: 'Remove', 'aria-label': 'Remove target', onclick: () => {
            st.targets.splice(i, 1);
            if (!st.targets.length) st.targets.push({ key: 'aq', value: '' });
            saveTargets(); changed();
          } }, '×'));
      });
      const keep = h('input', { type: 'checkbox' });
      keep.checked = st.keepOpen;
      keep.addEventListener('change', () => { st.keepOpen = keep.checked; store.set('cd-calc-targets-keep', st.keepOpen); });
      fill(targetsBox,
        h('div', { class: 'calc-tgt-head' }, h('span', {}, 'Cipher'), h('span', {}, 'Target'), h('span', {}, 'Needed'), h('span')),
        ...rows,
        h('div', { class: 'calc-tgt-foot' },
          h('button', { class: 'calc-tool', onclick: () => { st.targets.push({ key: 'ordinal', value: '' }); saveTargets(); drawTargets(); } }, '+ Add cipher'),
          h('label', { class: 'calc-keep' }, keep, 'Keep open'),
          h('button', { class: 'calc-tool', onclick: () => {
            if (activeTargets().length) { st.lastTargets = activeTargets(); store.set('cd-calc-targets-last', st.lastTargets); }
            st.targets = [{ key: 'aq', value: '' }]; saveTargets(); changed();
          } }, 'Clear targets')));
    }

    // ————— search results: Search phrases, Find completions, a value —————
    async function runSearch(over = null) {
      const plan = drawPlan();
      if (!over && !plan.mode) return;
      const s = over ? { letter: null, words: null, pos: '', theme: st.theme ?? '', from: null, ...over, page: 0 }
        : { q: phrase().trim(), targets: activeTargets(), letter: null, words: null, pos: '', theme: st.theme ?? '', from: null, page: 0,
          title: plan.mode === 'complete' ? 'Completions' : plan.mode === 'values' ? 'Phrases with these values' : 'Search results' };
      st.search = s;
      await fetchResults();
    }
    async function fetchResults({ append = false } = {}) {
      const s = st.search;
      const qs = new URLSearchParams({ q: s.q, page: String(s.page), limit: '50' });
      if (s.targets.length) qs.set('targets', s.targets.map((t) => `${t.key}:${whole(t.value)}`).join(','));
      if (s.letter) qs.set('letter', s.letter);
      if (s.words) qs.set('words', String(s.words));
      if (s.pos) qs.set('pos', s.pos);
      if (s.theme) qs.set('theme', s.theme);
      if (s.from) qs.set('from', s.from);
      if (s.shelf) qs.set('shelf', s.shelf);
      if (s.book) qs.set('book', s.book);
      const ask = s.asks = (s.asks ?? 0) + 1, late = () => st.search !== s || s.asks !== ask;   // another search, or another filter, since
      const top = hitsTop(), atTheme = document.activeElement?.classList.contains('calc-theme-in');
      const drawn = (at) => { drawResults(at); if (atTheme) results.querySelector('.calc-theme-in').focus(); };
      results.hidden = false;
      if (!append) fill(results, h('p', { class: 'md-note' }, 'Searching…'));
      let r;
      try { r = await api(`/api/gematria/search?${qs}`); }
      catch (e) {
        if (late()) return;
        const said = e instanceof TypeError ? 'Chart Desk isn’t answering. Try again in a moment.' : e.message;
        if (!s.hits) { st.theme = ''; fill(results, h('p', { class: 'warnnote' }, said)); return; }
        s.wrong = { said, theme: s.theme };
        Object.assign(s, s.shown);   // the results on screen stay, with the filters they were found with
        drawn(top);
        return;
      }
      if (late()) return;
      s.wrong = null; st.theme = s.theme ?? '';
      s.shown = Object.fromEntries(['letter', 'words', 'pos', 'theme', 'from', 'shelf', 'book', 'page'].map((k) => [k, s[k]]));
      if (!s.counts || (!s.from && !s.letter && !s.words && !s.pos)) { s.counts = r.bySource; s.shelves = r.library?.shelves ?? null; }
      if (s.shelf) s.books = r.library?.books ?? [];   // the shelf's books, with what each has
      s.hits = append ? [...(s.hits ?? []), ...r.results] : r.results;
      s.total = r.total; s.hasMore = r.hasMore; s.description = r.description;
      drawn(append ? hitsTop() : 0);
    }
    const hitsTop = () => results.querySelector('.calc-hits')?.scrollTop ?? 0;   // the list scrolls on its own
    function drawResults(top = 0) {
      const s = st.search;
      planLine.hidden = false;
      if (!s) { results.hidden = true; return; }
      const pill = (on, label, fn, title) => h('button', { class: 'pill' + (on ? ' on' : ''), onclick: fn, ...(title ? { title } : {}) }, label);
      const refetch = () => { s.page = 0; fetchResults(); };
      const pickKind = (kind) => { s.from = s.from === kind ? null : kind; s.shelf = s.book = null; refetch(); };
      // the added books and notes: a pill for each folder, and one for the files added one by one
      const shelfPills = (k) => (s.shelves?.length
        ? s.shelves.filter((x) => x.found > 0).map((x) => pill(s.shelf === x.id, `${x.name} ${fmt(x.found)}`, () => {
          if (s.shelf === x.id && !s.book) { s.from = s.shelf = null; } else { s.from = 'library'; s.shelf = x.id; }
          s.book = null; refetch();
        }, `Your books and notes: ${x.name}`))
        : [pill(s.from === 'library', `${SOURCE_NAME.library} ${fmt(k.found)}`, () => pickKind('library'))]);
      const row = (label, ...pills) => h('div', { class: 'calc-filter' }, h('span', { class: 'calc-filter-k' }, label), h('div', { class: 'calc-pills' }, pills));
      const srcRow = row('From',
        pill(!s.from, 'All', () => { s.from = s.shelf = s.book = null; refetch(); }),
        ...(s.counts ?? []).filter((k) => k.found > 0).flatMap((k) => (k.kind === 'library' ? shelfPills(k)
          : [pill(s.from === k.kind, `${SOURCE_NAME[k.kind] ?? k.name} ${fmt(k.found)}`, () => pickKind(k.kind))])),
        S.added ? null : booksLink('Add your own books and notes'));
      // a folder or the files picked: one of its books, or all of them (a list, since there can be hundreds)
      let bookRow = null;
      if (s.shelf && (s.book || s.books?.length > 1)) {
        const books = [...(s.books ?? [])].sort((a, b) => a.title.localeCompare(b.title));
        if (s.book && !books.some((b) => b.id === s.book)) books.unshift({ id: s.book, title: s.bookTitle ?? s.book, found: 0 });
        const sel = h('select', { class: 'calc-book-sel', 'aria-label': 'Book' },
          h('option', { value: '' }, `All ${fmt(books.length)} book${books.length === 1 ? '' : 's'} with finds`),
          books.map((b) => h('option', { value: b.id }, `${b.title}${b.author ? ` · ${b.author}` : ''} · ${fmt(b.found)}`)));
        sel.value = s.book ?? '';
        sel.addEventListener('change', () => { s.book = sel.value || null; s.bookTitle = books.find((b) => b.id === s.book)?.title ?? null; refetch(); });
        bookRow = h('div', { class: 'calc-filter' }, h('span', { class: 'calc-filter-k' }, 'Book'), sel);
      }
      const letRow = row(s.targets.length ? 'Ending starts' : 'Starts',
        ...LETTERS.map((l) => pill(s.letter === l, l.toUpperCase(), () => { s.letter = s.letter === l ? null : l; refetch(); })));
      const wRow = row(s.targets.length ? 'Ending words' : 'Words',
        ...Array.from({ length: 10 }, (_, i) => i + 1).map((n) => pill(s.words === n, n === 10 ? '10+' : String(n), () => { s.words = s.words === n ? null : n; refetch(); })));
      // parts of speech from Wiktionary: pick one or more, and an entry that can be any of them stays
      const posRow = row(s.targets.length ? 'Ending grammar' : 'Grammar',
        ...POS_PICKS.map(([p, label]) => pill((s.pos ?? '').includes(p), label, () => {
          const on = new Set(s.pos ?? '');
          if (on.has(p)) on.delete(p); else on.add(p);
          s.pos = [...POS_ORDER].filter((x) => on.has(x)).join('');
          refetch();
        }, 'What Wiktionary lists the word as. Pick more than one for either.')));
      // on a phone these three fold: at the size of a fingertip they are taller than the results
      const set = [s.letter, s.words, s.pos].filter(Boolean).length;
      const foldBtn = h('button', { class: 'btn sm calc-fold-btn', 'aria-expanded': String(!!st.filtersOpen), onclick: () => { st.filtersOpen = !st.filtersOpen; drawResults(hitsTop()); } }, set ? `Filters · ${set} on` : 'Filters');
      const fold = h('div', { class: 'calc-fold' + (st.filtersOpen ? ' open' : '') }, letRow, wRow, posRow);
      // Closest to: a theme sorts the results by how near their meaning is (it stays for the next search)
      const themeIn = h('input', { type: 'search', class: 'calc-theme-in', value: s.wrong?.theme ?? s.theme ?? '', placeholder: 'A theme, like tropical drinks', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Closest to a theme' });
      const setTheme = () => {
        const v = themeIn.value.trim().replace(/\s+/g, ' ').slice(0, 80);
        if (v === (s.theme ?? '') && !s.wrong) return;
        s.theme = v;
        refetch();
      };
      themeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); setTheme(); } });
      themeIn.addEventListener('search', setTheme);   // the field's own clear button
      const themeRow = h('div', { class: 'calc-filter' }, h('span', { class: 'calc-filter-k' }, 'Closest to'),
        h('div', { class: 'calc-theme' }, themeIn, h('button', { class: 'btn sm', onclick: setTheme, title: 'Nearest in meaning first (Wiktionary’s definitions)' }, 'Sort')));
      const list = h('div', { class: 'calc-hits' }, s.hits.length ? s.hits.map((hit) => hitRow(hit)) : h('p', { class: 'md-note' }, s.from || set ? 'Nothing found with these filters.' : 'Nothing found.'));
      fill(results,
        h('div', { class: 'card-toolbar' },
          h('h3', { style: 'margin:0' }, s.total ? `${s.title} · ${fmt(s.hits.length)} of ${fmt(s.total)}` : s.title),
          h('button', { class: 'btn sm', onclick: () => { st.search = null; drawResults(); } }, 'Close')),
        h('p', { class: 'calc-plan' }, s.theme ? `${String(s.description ?? '').replace(/[.\s]+$/, '')}. Closest to “${s.theme}” first.` : s.description),
        themeRow, s.wrong ? h('p', { class: 'warnnote', role: 'status' }, s.wrong.said) : null, srcRow, bookRow, foldBtn, fold, list,
        s.hasMore ? h('button', { class: 'btn sm calc-more', onclick: () => { s.page += 1; fetchResults({ append: true }); } }, 'Show 50 more') : null);
      planLine.hidden = true;
      list.scrollTop = top;
    }
    function hitRow(hit) {
      const head = hit.ending ? hit.text.slice(0, hit.text.length - hit.ending.length) : '';
      const word = hit.ending ?? hit.text;   // what the grammar and the meaning are about
      const box = hit.pos ? h('div', { class: 'calc-meaning', hidden: '' }) : null;
      const where = hit.kind === 'names' ? h('a', { href: `#/p/${hit.ref}/vedic`, class: 'calc-link' }, SOURCE_NAME.names)
        : hit.kind === 'library' && hit.book ? h('span', { title: [hit.book.title, hit.book.author].filter(Boolean).join(', ') },
          hit.ref, hit.books > 1 ? ` · and ${fmt(hit.books - 1)} more book${hit.books > 2 ? 's' : ''}` : '')
          : (SOURCE_NAME[hit.kind] ?? hit.source);
      // where it came from, for the star and Save
      const source = hit.kind === 'library' && hit.book
        ? { kind: hit.book.kind === 'notes' ? 'notes' : 'book', title: [hit.book.title, hit.book.author].filter(Boolean).join(' · '), where: hit.book.chapter ?? '' } : null;
      const star = starBtn(hit.text, source ?? { kind: 'own' });
      const save = hit.kind === 'saved' ? null : h('button', { class: 'btn sm', onclick: () => {
        const p = savedOf(hit.text);
        phraseModal(p ? { existing: p } : { text: hit.text, preset: source ? { source } : {} });
      } });
      const row = h('div', { class: 'calc-hit' }, star,
        h('div', { class: 'calc-hit-text' }, head ? [h('span', { class: 'calc-hit-start' }, head), h('strong', {}, hit.ending)] : hit.text),
        h('div', { class: 'calc-hit-meta' },
          Object.entries(hit.values).map(([k, v]) => h('span', { class: 'calc-vchip' + (lit(v) ? ' lit' : '') }, `${LABEL[k]} ${fmt(v)}`)),
          h('span', { class: 'calc-src' }, where),
          hit.pos ? h('span', { class: 'calc-pos', title: 'What Wiktionary lists it as' }, [...hit.pos].map((x) => POS_NAME[x] ?? x).join(' · ')) : null),
        h('div', { class: 'calc-hit-acts' },
          h('button', { class: 'btn sm', title: 'Put it in the calculator', onclick: () => swapTo(hit.text) }, 'Use'),
          box ? h('button', { class: 'btn sm', 'aria-expanded': 'false', title: `What “${word}” means`, onclick: (e) => toggleMeaning(e.currentTarget, box, word) }, 'Meaning') : null,
          save),
        box);
      row.sync = () => { star.sync(); if (save) save.textContent = savedOf(hit.text) ? 'Edit' : 'Save'; };
      row.sync();
      return row;
    }
    // a word's meanings under its row: Wiktionary's first few senses, fetched on the first click
    async function toggleMeaning(btn, box, word) {
      const open = box.hidden;
      box.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      btn.classList.toggle('on', open);
      if (!open || box.dataset.loaded) return;
      fill(box, h('p', { class: 'md-note' }, 'Looking it up…'));
      try {
        const m = await api(`/api/gematria/meaning?word=${encodeURIComponent(word)}`);
        box.dataset.loaded = '1';
        fill(box,
          m.meanings?.length ? m.meanings.map(([x, gloss]) => h('p', {}, h('span', { class: 'calc-meaning-pos' }, POS_NAME[x] ?? x), gloss))
            : h('p', { class: 'md-note' }, 'Wiktionary has no definition for this one.'),
          h('p', { class: 'calc-meaning-src' },
            h('a', { href: m.url, target: '_blank', rel: 'noopener noreferrer' }, 'More on Wiktionary'), ' · ',
            h('a', { href: m.licenseUrl ?? WIKT_LICENSE, target: '_blank', rel: 'noopener noreferrer' }, 'CC BY-SA')));
      } catch (e) { fill(box, h('p', { class: 'warnnote' }, e.message)); }
    }
    function showSavedSame(key, v) {
      st.search = {
        q: `${key}=${v}`, targets: [], letter: null, words: null, pos: '', theme: st.theme ?? '', from: 'saved', page: 0,
        title: `Saved phrases with ${LABEL[key]} ${fmt(v)}`,
      };
      fetchResults();
      results.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    // ————— highlight values —————
    function drawHighlights() {
      if (hlBox.hidden) return;
      const add = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'Add a value', class: 'calc-hl-in' });
      const change = async (what) => {
        try { S.highlights = await api('/api/gematria/highlights', { method: 'PATCH', headers: JSON_H, body: JSON.stringify(what) }); }
        catch (e) { toast(e.message, 4000); return; }
        drawHighlights(); refresh();
      };
      add.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (!add.value.trim()) return;
        const n = whole(add.value);
        if (n === null) { toast('A whole number, please'); return; }
        change({ add: [n] });
      });
      fill(hlBox,
        h('div', { class: 'calc-hl-row' },
          S.highlights.map((n) => h('span', { class: 'chip tag calc-hl-chip' }, fmt(n),
            h('button', { class: 'calc-x', 'aria-label': `Remove ${n}`, onclick: () => change({ remove: [n] }) }, '×'))),
          add),
        h('p', { class: 'legend', style: 'margin-top:6px' }, 'Your values light up gold on the tiles, the results and the saved list, beside 111, 222 … 9999, which always do.'));
      add.focus();
    }

    // ————— compare: phrases side by side —————
    function addCompare(text = phrase().trim()) {
      if (!text) return;
      if (st.compare.some((x) => normText(x) === normText(text))) { toast('Already in Compare'); return; }
      if (st.compare.length >= 40) { toast('Compare holds 40 phrases. Take one out to make room.', 3000); return; }
      setCompare([...st.compare, text]);
      toast('Added to Compare');
    }
    let cleared = [];
    function setCompare(list) {
      cleared = list.length ? [] : st.compare;
      st.compare = list;
      store.set('cd-calc-compare', list);
      drawCompare();
    }
    function drawCompare() {
      if (!st.compare.length) {
        fill(compareBox, cleared.length ? h('button', { class: 'btn sm', onclick: () => setCompare(cleared) }, `Bring back ${cleared.length === 1 ? 'the phrase' : `the ${cleared.length} phrases`} in Compare`) : null);
        return;
      }
      const rows = st.compare.map((t) => ({ t, r: calculate(t) }));
      const counts = new Map();
      for (const { r } of rows) for (const c of CIPHERS) counts.set(r.values[c.key], (counts.get(r.values[c.key]) ?? 0) + 1);
      fill(compareBox, h('div', { class: 'card' },
        h('div', { class: 'card-toolbar' },
          h('h3', { style: 'margin:0' }, `Compare · ${rows.length}`),
          h('span', { style: 'display:inline-flex;gap:8px' },
            st.litValue !== null ? h('button', { class: 'btn sm', onclick: () => { st.litValue = null; drawCompare(); } }, `Clear ${fmt(st.litValue)}`) : null,
            h('button', { class: 'btn sm', onclick: () => { st.litValue = null; setCompare([]); } }, 'Clear all'))),
        h('div', { class: 'scroll-x calc-compare' },
          h('table', { class: 'data' },
            h('tr', {}, h('th', {}, 'Phrase'), CIPHERS.map((c) => h('th', { class: 'num', title: c.family }, c.label)), h('th')),
            rows.map(({ t, r }) => h('tr', {},
              h('td', { class: 'calc-cmp-text' }, h('button', { class: 'calc-cmp-load', title: 'Put it in the calculator', onclick: () => swapTo(t) }, t)),
              CIPHERS.map((c) => {
                const v = r.values[c.key];
                const cls = ['num', st.litValue === v ? 'eq' : '', lit(v) ? 'lit' : '', counts.get(v) > 1 ? 'shared' : ''].filter(Boolean).join(' ');
                return h('td', { class: cls, onclick: () => { st.litValue = st.litValue === v ? null : v; drawCompare(); }, title: counts.get(v) > 1 ? `${fmt(v)} appears ${counts.get(v)} times here` : '' }, fmt(v));
              }),
              h('td', {}, h('button', { class: 'calc-x', 'aria-label': 'Remove from Compare', onclick: () => setCompare(st.compare.filter((x) => x !== t)) }, '×')))))),
        h('p', { class: 'legend' }, 'Click a number to light every equal one, across ciphers. Underlined numbers appear more than once.')));
    }

    function saveCurrent() {
      const t = phrase().trim();
      if (!t) { input.focus(); return; }
      const known = S.saved.find((p) => normText(p.text) === normText(t));
      phraseModal(known ? { existing: known } : { text: t, preset: { cards: st.cards ?? [] } });
    }

    // ————— one phrase after another —————
    function startClean() {
      cleanStart(store);
      Object.assign(st, { targets: store.get('cd-calc-targets'), lastTargets: store.get('cd-calc-targets-last', null), focus: 'aq', cards: null, theme: '' });
      targetsOpen = st.keepOpen;
    }
    function swapTo(text) {
      if (phrase().trim() && normText(text) !== normText(phrase())) {
        trail = [...trail, { text: phrase(), targets: st.targets, targetsOpen, focus: st.focus, cards: st.cards, theme: st.theme, search: st.search?.hits ? st.search : null, hits: hitsTop(), top: scroller.scrollTop }].slice(-20);
        startClean();
      }
      input.value = text;
      changed();
      input.focus();
    }
    function goBack() {
      const b = trail.pop();
      if (!b) return;
      Object.assign(st, { targets: b.targets, focus: b.focus, cards: b.cards, theme: b.theme });
      saveTargets(); store.set('cd-calc-focus', st.focus); store.set('cd-calc-card-now', st.cards);
      targetsOpen = b.targetsOpen;
      input.value = b.text;
      changed();
      if (b.search) { st.search = b.search; results.hidden = false; drawResults(b.hits); }   // the list as it was left, filters and all
      scroller.scrollTop = b.top;
      input.focus({ preventScroll: true });
    }
    function drawBack() {
      const b = trail[trail.length - 1];
      fill(backBox, b ? h('button', { class: 'calc-tool', title: `Back to “${b.text.trim()}”${b.search ? ' and the results you had' : ''}`, onclick: goBack }, '← ', h('span', { class: 'calc-back-text' }, b.text.trim())) : null);
    }

    // ————— everything that follows a change —————
    function changed({ keepTargets = false } = {}) {
      store.set('cd-calc-phrase', input.value);
      if (st.search) { st.search = null; drawResults(); }   // results belong to the phrase they were found for
      if (!keepTargets) drawTargets();
      else drawTargetsNeededOnly();
      refresh();
    }
    function drawTargetsNeededOnly() {
      // the needed column and the summary, without rebuilding the input being typed in
      const act = activeTargets();
      fill(tgtToggle, 'Cipher targets ', h('span', { class: 'calc-caret' }, targetsOpen ? '▴' : '▾'),
        act.length ? h('span', { class: 'calc-tool-sum' }, targetSum(act)) : null);
    }
    refresh = () => {
      if (dragging) { late = true; return; }
      drawPlan();
      const r = drawReading();
      drawGrid(r);
      drawCardRow(r.values);
      drawBack();
      if (!results.hidden) results.querySelectorAll('.calc-hit').forEach((row) => row.sync());
      reuseBtn.hidden = !!activeTargets().length || !st.lastTargets?.length;
      if (!reuseBtn.hidden) reuseBtn.textContent = `↺ ${targetSum(st.lastTargets)}`;
      targetsBox.querySelectorAll('.calc-tgt-row').forEach((row, i) => {
        const t = st.targets[i];
        const need = row.querySelector('.calc-need');
        if (!t || !need) return;
        const target = whole(t.value);
        need.textContent = target === null || !phrase().trim() ? '—' : fmt(target - valueOf(phrase(), t.key));
      });
      seg.lastChild.textContent = savedLabel();
    };

    // typing over the whole phrase, or clearing it, starts a new one; adding an ending or fixing a word doesn't
    let replacing = false;
    input.addEventListener('beforeinput', () => { replacing = input.value.trim() !== '' && input.selectionStart === 0 && input.selectionEnd === input.value.length; });
    input.addEventListener('input', () => {
      const fresh = replacing || !input.value.trim();
      replacing = false;
      if (fresh) { trail = []; startClean(); }
      changed({ keepTargets: !fresh });
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || !input.value.trim()) return;
      e.preventDefault();
      // targets set, or a value query (AQ=93, or 93, 57): search; a phrase: add it to Compare
      if (activeTargets().length || readSearch(input.value).mode === 'values') runSearch(); else addCompare();
    });
    onKeys = (e) => {
      if (document.querySelector('#modal-root .overlay')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveCurrent(); }
      else if (e.key === 'Escape' && st.search) { st.search = null; drawResults(); }
    };

    drawTargets();
    drawCompare();
    refresh();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  // ══════════════════════ saved: Discovered · Collections · Books & notes ══════════════════════
  // A collection is a phrase's `folder` field: one each, or none. Tags cut across collections.
  function mountSaved() {
    const pref = {
      tab: 'discovered', q: '', folder: '', tag: '', kind: '', sort: 'new', gold: false, sameKey: 'aq', ...store.get('cd-calc-saved', {}),
    };
    if (!['discovered', 'collections', 'library'].includes(pref.tab)) pref.tab = 'discovered';
    const savePref = () => store.set('cd-calc-saved', pref);
    let cardKeys = cardPicks();
    let shown = PAGE;
    let picking = false;
    const tabsEl = h('div', { class: 'calc-tabs', role: 'tablist', 'aria-label': 'Saved phrases' });
    const body = h('div', { class: 'calc-saved-body' });
    const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: '' });
    const collections = () => [...new Set(S.saved.map((p) => p.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const TABS = [['discovered', 'Discovered', () => S.saved.length], ['collections', 'Collections', () => collections().length], ['library', 'Books & notes', () => S.added]];
    const go = (change) => { Object.assign(pref, change); shown = PAGE; savePref(); draw(); };
    const open = (text) => `#/calc?p=${encodeURIComponent(text)}`;

    // ————— parts every tab shares —————
    const valueRow = (values, keys = autoCards(values)) => h('div', { class: 'calc-card-vals' }, keys.map((k) =>
      h('span', { class: 'calc-card-v' + (lit(values[k]) ? ' lit' : ''), 'data-c': k },
        h('span', { class: 'k' }, LABEL[k], MARK[k] ? ` ${MARK[k]}` : ''), ' ', h('b', {}, fmt(values[k])))));
    function allCiphers(values) {
      const box = h('div', { class: 'calc-card-all', hidden: '' });
      const btn = h('button', {
        class: 'calc-card-link', 'aria-expanded': 'false',
        onclick: () => {
          box.hidden = !box.hidden;
          btn.setAttribute('aria-expanded', String(!box.hidden));
          btn.textContent = box.hidden ? 'All 22 ciphers' : 'Fewer ciphers';
          if (!box.hidden && !box.firstChild) fill(box, CIPHERS.map((c) => h('span', { class: 'calc-mini' + (lit(values[c.key]) ? ' lit' : ''), 'data-c': c.key, title: c.label },
            h('span', { class: 'calc-mini-name' }, c.label), h('span', { class: 'calc-mini-val' }, fmt(values[c.key])))));
        },
      }, 'All 22 ciphers');
      return [btn, box];
    }
    const select = (key, label, opts, onPick = (v) => go({ [key]: v })) => {
      const s = h('select', { class: 'calc-fsel', 'aria-label': label }, opts.map(([v, t]) => h('option', { value: v }, t)));
      s.value = pref[key];
      if (s.value !== String(pref[key])) { pref[key] = opts[0][0]; s.value = pref[key]; savePref(); }
      s.classList.toggle('set', s.value !== opts[0][0]);
      s.addEventListener('change', () => onPick(s.value));
      return s;
    };
    const toggle = (key, label) => h('button', { class: 'pill calc-toggle' + (pref[key] ? ' on' : ''), 'aria-pressed': String(!!pref[key]), onclick: () => go({ [key]: !pref[key] }) }, label);
    const pickBtn = () => h('button', { class: 'pill calc-toggle' + (picking ? ' on' : ''), 'aria-expanded': String(picking), onclick: () => { picking = !picking; draw(); } },
      'Show on cards ', h('span', { class: 'calc-caret' }, picking ? '▴' : '▾'));
    function cardPicker() {
      if (!picking) return null;
      return h('div', { class: 'calc-cardpick' },
        h('div', { class: 'calc-cardpick-row' }, CIPHERS.map((c) => {
          const on = cardKeys.includes(c.key);
          return h('button', {
            class: 'calc-cardpick-c' + (on ? ' on' : ''), 'data-c': c.key, 'aria-pressed': String(on),
            disabled: !on && cardKeys.length >= 3 ? '' : null,
            onclick: () => { cardKeys = on ? cardKeys.filter((k) => k !== c.key) : [...cardKeys, c.key]; store.set('cd-calc-cards', cardKeys); draw(); },
          }, c.label, MARK[c.key] ? ` ${MARK[c.key]}` : '');
        })),
        h('p', { class: 'legend' }, `Each card shows its gold values first, then ${cardKeys.length ? cardKeys.map((k) => LABEL[k]).join(', ') : 'nothing else'}: three at most. Pick up to three. A phrase you gave its own (in Edit) keeps them.`));
    }
    const moreBtn = (total, redraw) => (total > shown ? h('div', { class: 'calc-more' },
      h('button', { class: 'btn', onclick: () => { shown += PAGE; redraw(); } }, `Show ${fmt(Math.min(PAGE, total - shown))} more`)) : null);

    async function patch(p, change, note) {
      try {
        await api(`/api/gematria/phrases/${p.id}`, { method: 'PATCH', headers: JSON_H, body: JSON.stringify(change) });
        await reload(); draw();
        if (note) toast(note);
      } catch (e) { toast(e.message, 4000); await reload().catch(() => {}); draw(); }   // it was deleted in another window, say
    }
    async function remove(p) {
      try { await api(`/api/gematria/phrases/${p.id}?base=${encodeURIComponent(p.edited ?? '')}`, { method: 'DELETE' }); toast('Moved to the trash'); await reload(); draw(); }
      catch (e) { toast(e.message, 4000); await reload().catch(() => {}); draw(); }
    }
    // a small in-page dialog: the Mac app's window has no prompt()
    function askCollection() {
      return new Promise((resolve) => {
        const inp = h('input', { type: 'text', placeholder: 'Name', maxlength: '60', autocomplete: 'off' });
        const done = (v) => { modal.remove(); resolve(v); };
        const ok = () => { const v = inp.value.replace(/\s+/g, ' ').trim(); if (v) done(v); else inp.focus(); };
        const modal = h('div', { class: 'overlay', onclick: (e) => { if (e.target === modal) done(null); } },
          h('div', { class: 'modal calc-modal calc-modal-sm' }, h('h3', {}, 'New collection'), h('div', { class: 'field' }, inp),
            h('div', { class: 'modal-foot' }, h('div', { class: 'right' },
              h('button', { class: 'btn', onclick: () => done(null) }, 'Cancel'), h('button', { class: 'btn primary', onclick: ok }, 'Create')))));
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } });
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.isComposing) { e.stopPropagation(); done(null); } });
        document.querySelector('#modal-root').append(modal);
        inp.focus();
      });
    }
    function collectionPick(p) {
      const sel = h('select', { class: 'calc-coll' + (p.folder ? ' set' : ''), 'aria-label': 'Collection', title: p.folder ? `In ${p.folder}` : 'Put it in a collection' },
        p.folder ? null : h('option', { value: '', hidden: '' }, '+ Collection'),
        collections().map((n) => h('option', { value: n }, n)),
        h('option', { value: ':new' }, 'New collection…'),
        p.folder ? h('option', { value: ':none' }, 'Take it out') : null);
      sel.value = p.folder || '';
      sel.addEventListener('change', async () => {
        let to = sel.value;
        if (to === ':new') to = await askCollection();
        if (to === null) { sel.value = p.folder || ''; return; }
        if (to === ':none') to = '';
        if (to === (p.folder || '')) return;
        patch(p, { folder: to }, to ? `In ${to}` : 'Taken out of the collection');
      });
      return sel;
    }

    // a pin, drawn, so a star only ever means kept (the results' ☆)
    const pinIcon = () => {
      const s = h('span', { class: 'calc-pin-icon', 'aria-hidden': 'true' });
      s.innerHTML = '<svg viewBox="0 0 24 24"><path d="M8 3.5h8M9.5 3.5v6L6 13.5v1.8h12v-1.8L14.5 9.5v-6"/><path d="M12 15.3V21"/></svg>';
      return s;
    };

    // ————— Discovered: the saved phrases, as cards —————
    function savedCard(p) {
      const [allBtn, allBox] = allCiphers(p.values);
      const src = [KIND_LABEL[p.source.kind] ?? p.source.kind, p.source.title].filter(Boolean).join(' · ');
      return h('article', { class: 'calc-card' + (p.pinned ? ' pinned' : '') },
        h('div', { class: 'calc-card-top' },
          h('button', {
            class: 'calc-pinbtn' + (p.pinned ? ' on' : ''), title: p.pinned ? 'Unpin' : 'Pin to the top', 'aria-label': p.pinned ? 'Unpin' : 'Pin',
            onclick: () => patch(p, { pinned: !p.pinned }),
          }, pinIcon()),
          collectionPick(p)),
        h('a', { class: 'calc-card-text', href: open(p.text), title: 'Open in the calculator' }, p.text),
        valueRow(p.values, cardsOf(p)),
        h('div', { class: 'calc-card-links' }, allBtn, h('a', { class: 'calc-card-link', href: open(p.text) }, 'Open in calculator'),
          h('button', { class: 'calc-card-link', onclick: () => phraseCard(p.text, { p }) }, 'Phrase card')),
        copyRow(p.text, p.values, cardsOf(p), p),
        allBox,
        p.tags.length ? h('div', { class: 'calc-card-tags' }, p.tags.map((t) => h('button', { class: 'chip tag calc-tagchip', title: `Only #${t}`, onclick: () => go({ tag: t }) }, `#${t}`))) : null,
        p.note ? h('p', { class: 'calc-card-note' }, p.note) : null,
        h('div', { class: 'calc-card-foot' },
          h('span', { class: 'calc-card-src', title: [src, p.source.where].filter(Boolean).join(' · ') }, [src, String(p.found).slice(0, 10)].filter(Boolean).join(' · ')),
          h('span', { class: 'calc-card-acts' },
            h('button', { class: 'btn sm', onclick: () => phraseModal({ existing: p }) }, 'Edit'),
            h('button', { class: 'btn sm danger', onclick: () => remove(p) }, 'Delete'))));
    }
    function drawDiscovered() {
      const grid = h('div', { class: 'calc-cards' });
      const more = h('div');
      const count = h('span', { class: 'calc-count' }), exportLabel = h('span', { class: 'calc-filter-k' });
      const k0 = cardKeys[0] ?? 'aq';
      let listed = [];   // what the filters leave, in the order shown: this is what Export takes
      const drawCards = () => {
        const q = normText(pref.q);
        const rows = S.saved.filter((p) => {
          if (pref.folder === INBOX ? p.folder : pref.folder && p.folder !== pref.folder) return false;
          if (pref.tag && !p.tags.includes(pref.tag)) return false;
          if (pref.kind && p.source.kind !== pref.kind) return false;
          if (pref.gold && !CIPHERS.some((c) => lit(p.values[c.key]))) return false;
          if (q && ![p.text, p.note, p.folder, p.source.title, p.source.where, p.source.sentence, ...p.tags].some((s) => normText(s).includes(q))) return false;
          return true;
        });
        const by = {
          new: (a, b) => String(b.found).localeCompare(String(a.found)),
          old: (a, b) => String(a.found).localeCompare(String(b.found)),
          az: (a, b) => normText(a.text).localeCompare(normText(b.text)),
          value: (a, b) => a.values[k0] - b.values[k0] || normText(a.text).localeCompare(normText(b.text)),
        };
        rows.sort((a, b) => Number(b.pinned) - Number(a.pinned) || (by[pref.sort] ?? by.new)(a, b));
        listed = rows;
        exportLabel.textContent = rows.length === S.saved.length ? 'Export all' : rows.length > 1 ? `Export these ${fmt(rows.length)}` : rows.length ? 'Export this one' : 'Export';
        count.textContent = rows.length && rows.length !== S.saved.length ? `${fmt(rows.length)} of ${fmt(S.saved.length)}` : '';
        fill(grid, rows.length ? rows.slice(0, shown).map(savedCard)
          : h('p', { class: 'md-note calc-none' }, S.saved.length ? 'No saved phrase matches.' : 'Nothing saved yet. Save a phrase from the calculator, or bring some in with Import.'));
        fill(more, moreBtn(rows.length, drawCards));
      };
      let filters = null;
      if (S.saved.length) {
        const q = h('input', { type: 'search', class: 'calc-saved-q', value: pref.q, placeholder: 'Search phrases, notes, tags', 'aria-label': 'Search saved phrases', autocomplete: 'off' });
        q.addEventListener('input', () => { pref.q = q.value; shown = PAGE; savePref(); drawCards(); });
        const kinds = new Set(S.saved.map((p) => p.source.kind));
        const tags = [...new Set(S.saved.flatMap((p) => p.tags))].sort();
        filters = h('div', { class: 'calc-filters' },
          q,
          collections().length ? select('folder', 'Collection', [['', 'All collections'], ...collections().map((n) => [n, n]), [INBOX, 'Not in a collection']]) : null,
          tags.length ? select('tag', 'Tag', [['', 'All tags'], ...tags.map((t) => [t, `#${t}`])]) : null,
          kinds.size > 1 ? select('kind', 'Source', [['', 'All sources'], ...S.kinds.filter((k) => kinds.has(k)).map((k) => [k, KIND_LABEL[k] ?? k])]) : null,
          select('sort', 'Order', [['new', 'Newest'], ['old', 'Oldest'], ['az', 'A–Z'], ['value', `By ${LABEL[k0]}`]]),
          toggle('gold', 'Gold only'),
          pickBtn(),
          count);
      }
      fill(body, filters, cardPicker(), grid, more,
        h('div', { class: 'calc-saved-foot' },
          S.saved.length ? [exportLabel, ['md', 'csv', 'json'].map((ext) => h('button', { class: 'btn sm', onclick: async () => { await reload().catch(() => {}); drawCards(); exportAs(ext, listed); } }, `.${ext}`))] : null,   // with what was saved elsewhere meanwhile
          h('span', { class: 'calc-tools-gap' }),
          h('button', { class: 'btn sm', title: 'A .json file exported here', onclick: () => fileIn.click() }, 'Import…'), fileIn,
          h('button', { class: 'btn sm', onclick: trashModal }, 'Trash')));
      drawCards();
    }

    // Draw (ui/calc-draw.js, loaded the first time): one of the saved phrases at random, like a card, with its note
    let drawing = false;
    async function drawOne() {
      if (drawing) return;
      drawing = true;
      try {
        const { openDraw } = await import('./calc-draw.js');
        openDraw({ h, store, list: () => S.saved,
          face: (p) => { const { values } = calculate(p.text); return { text: p.text, values, keys: cardsOf({ ...p, values }), lit, label: LABEL, fmt }; },
          openCard: (p) => phraseCard(p.text, { p, note: p.note }),
          closed: () => { drawing = false; body.querySelector('.calc-draw-btn')?.focus({ preventScroll: true }); } });
      } catch (e) { drawing = false; toast(`Draw could not open: ${e.message}`); }
    }

    // ————— Collections: each one as a cluster, and phrases that share a value —————
    function drawCollections() {
      const names = collections();
      const loose = S.saved.filter((p) => !p.folder);
      const cluster = (title, list, filter) => h('button', { class: 'calc-cluster', title: `Open ${title}`, onclick: () => go({ tab: 'discovered', folder: filter, tag: '', kind: '', q: '', gold: false }) },
        h('span', { class: 'calc-cluster-head' }, h('span', { class: 'calc-cluster-name' }, title), h('span', { class: 'calc-cluster-n' }, `${fmt(list.length)} phrase${list.length === 1 ? '' : 's'}`)),
        list.slice(0, 4).map((p) => {
          const k = cardsOf(p)[0] ?? 'aq';
          return h('span', { class: 'calc-cluster-row' }, h('span', { class: 't' }, p.text),
            h('span', { class: 'v' + (lit(p.values[k]) ? ' lit' : ''), 'data-c': k }, h('span', { class: 'k' }, LABEL[k]), ' ', fmt(p.values[k])));
        }),
        list.length > 4 ? h('span', { class: 'calc-cluster-more' }, `and ${fmt(list.length - 4)} more`) : null);
      const key = cipherOf(pref.sameKey)?.key ?? 'aq';
      const groups = new Map();
      for (const p of S.saved) { const v = p.values[key]; if (!groups.has(v)) groups.set(v, []); groups.get(v).push(p); }
      const shared = [...groups].filter(([, l]) => l.length > 1).sort((a, b) => b[1].length - a[1].length || a[0] - b[0]);
      fill(body,
        h('div', { class: 'card' },
          h('div', { class: 'card-toolbar' }, h('h3', { style: 'margin:0' }, 'Your collections'),
            S.saved.length ? h('button', { class: 'btn calc-draw-btn', title: 'One of your saved phrases at random, as a card', onclick: drawOne }, 'Draw') : null),
          names.length ? h('div', { class: 'calc-clusters' }, names.map((n) => cluster(n, S.saved.filter((p) => p.folder === n), n)), loose.length ? cluster('Not in a collection', loose, INBOX) : null)
            : h('p', { class: 'md-note' }, S.saved.length ? 'None yet. On any card in Discovered, pick + Collection to start one.' : 'Nothing saved yet. Saved phrases can be gathered into collections here.')),
        h('div', { class: 'card' },
          h('div', { class: 'card-toolbar' }, h('h3', { style: 'margin:0' }, 'Phrases that share a value'),
            select('sameKey', 'Cipher', CIPHERS.map((c) => [c.key, c.label]))),
          shared.length ? h('div', { class: 'calc-clusters' }, shared.map(([v, l]) => h('div', { class: 'calc-cluster calc-cluster-same' + (lit(v) ? ' lit' : ''), 'data-c': key },
            h('span', { class: 'calc-cluster-head' }, h('span', { class: 'calc-cluster-name' }, h('span', { class: 'k' }, LABEL[key]), ' ', h('b', {}, fmt(v))),
              h('span', { class: 'calc-cluster-n' }, `${fmt(l.length)} phrases`)),
            l.map((p) => h('a', { class: 'calc-cluster-row', href: open(p.text), title: 'Open in the calculator' }, h('span', { class: 't' }, p.text))))))
            : h('p', { class: 'md-note' }, S.saved.length > 1 ? `No two saved phrases share a value in ${LABEL[key]}.` : 'Once two saved phrases share a value, they gather here.')));
    }

    // ————— Books & notes (ui/calc-books.js, loaded the first time) —————
    async function drawBooks() {
      fill(body, h('p', { class: 'md-note' }, 'Opening your books and notes…'));
      try {
        const { openBooks } = await import('./calc-books.js');
        if (pref.tab === 'library' && body.isConnected) openBooks(body, { h, fill, api, toast, fmt, counted: (n) => { S.added = n; drawTabs(); } });
      } catch (e) { fill(body, h('p', { class: 'warnnote' }, `Books & notes could not open: ${e.message}`)); }
    }

    // ————— export, import, trash —————
    const exportAs = async (ext, rows) => {
      if (!rows.length) { toast('No saved phrase matches, so there is nothing to export.', 3000); return; }
      try {
        const r = await fetch(`/api/gematria/phrases.${ext}`, { method: 'POST', headers: JSON_H, body: JSON.stringify({ ids: rows.map((p) => p.id) }) });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `HTTP ${r.status}`);
        downloadText((ext === 'csv' ? '\ufeff' : '') + await r.text(), `saved-phrases-${new Date().toISOString().slice(0, 10)}.${ext}`,
          ext === 'csv' ? 'text/csv' : ext === 'json' ? 'application/json' : 'text/markdown');
        toast('Saved');
      } catch (e) { toast(`Export failed: ${e.message}`); }
    };
    fileIn.addEventListener('change', async () => {
      const f = fileIn.files?.[0];
      fileIn.value = '';
      if (!f) return;
      let parsed;
      try { parsed = JSON.parse(await f.text()); } catch { toast('That file is not JSON'); return; }
      importModal(f.name, parsed);
    });
    const closesOnEscape = (modal) => modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); modal.remove(); } });
    function importModal(name, payload) {
      const post = (dryRun) => api('/api/gematria/import', { method: 'POST', headers: JSON_H, body: JSON.stringify({ data: payload, dryRun }) });
      const box = h('div', {}, h('p', { class: 'md-note' }, 'Reading…'));
      const goBtn = h('button', { class: 'btn primary', disabled: '' }, 'Import');
      const modal = h('div', { class: 'overlay', onclick: (e) => { if (e.target === modal) modal.remove(); } },
        h('div', { class: 'modal calc-modal', role: 'dialog', 'aria-label': 'Import', tabindex: '-1' }, h('h3', {}, `Import ${name}`), box,
          h('div', { class: 'modal-foot' }, h('div', { class: 'right' }, h('button', { class: 'btn', onclick: () => modal.remove() }, 'Cancel'), goBtn))));
      closesOnEscape(modal);
      document.querySelector('#modal-root').append(modal);
      modal.firstElementChild.focus();
      post(true).then((r) => {
        fill(box,
          h('p', {}, [[r.created, 'new'], [r.skipped, 'already saved'], [r.errors, 'unreadable']].filter(([l]) => l.length).map(([l, what]) => `${fmt(l.length)} ${what}`).join(', ') || 'No phrases in this file.'),
          r.created.length ? h('p', { class: 'md-note' }, r.created.slice(0, 8).map((x) => x.text).join(' · ') + (r.created.length > 8 ? ' …' : '')) : null,
          r.errors.length ? h('p', { class: 'warnnote' }, r.errors.slice(0, 3).map((x) => (String(x.text ?? '').trim() ? `${x.text}: ${x.reason}` : 'An entry with no phrase in it')).join(' · ')) : null);
        if (r.created.length) {
          goBtn.disabled = false;
          goBtn.onclick = async () => {
            try {
              const done = await post(false);
              modal.remove();
              toast(`Imported ${done.created.length}`);
              await reload(); draw();
            } catch (e) { toast(e.message); }
          };
        }
      }).catch((e) => fill(box, h('p', { class: 'warnnote' }, e.message)));
    }
    async function trashModal() {
      let list;
      try { list = await api('/api/gematria/trash'); } catch (e) { toast(e.message); return; }
      const modal = h('div', { class: 'overlay', onclick: (e) => { if (e.target === modal) modal.remove(); } });
      const drawTrash = () => { fill(modal, h('div', { class: 'modal calc-modal', role: 'dialog', 'aria-label': 'Trash', tabindex: '-1' },
        h('h3', {}, list.length ? `Trash · ${list.length}` : 'Trash'),
        list.length ? h('table', { class: 'data' }, list.map((p) => h('tr', {},
          h('td', {}, p.text), h('td', { class: 'mono dim' }, String(p.deleted).slice(0, 10)),
          h('td', {}, h('button', { class: 'btn sm', onclick: async () => {
            try {
              await api(`/api/gematria/trash/${p.id}/restore`, { method: 'POST' });
              list = list.filter((x) => x.id !== p.id);
              toast('Restored'); await reload(); draw(); drawTrash();
            } catch (e) { toast(e.message); }
          } }, 'Restore'))))) : h('p', { class: 'md-note' }, 'Nothing in the trash.'),
        h('div', { class: 'modal-foot' }, h('div', { class: 'right' }, h('button', { class: 'btn', onclick: () => modal.remove() }, 'Close'))))); modal.firstElementChild.focus(); };
      closesOnEscape(modal);
      document.querySelector('#modal-root').append(modal);
      drawTrash();
    }

    function drawTabs() {
      fill(tabsEl, TABS.map(([k, label, n]) => h('button', {
        role: 'tab', class: 'calc-tab' + (pref.tab === k ? ' on' : ''), 'aria-selected': String(pref.tab === k),
        onclick: () => { if (pref.tab !== k) { picking = false; go({ tab: k }); } },
      }, label, n() ? h('span', { class: 'calc-tab-n' }, fmt(n())) : null)));
    }
    function draw() {
      drawTabs();
      if (pref.tab === 'collections') drawCollections();
      else if (pref.tab === 'library') drawBooks();
      else drawDiscovered();
      seg.lastChild.textContent = savedLabel();
    }
    fill(main, h('div', { class: 'calc' }, head, tabsEl, body));
    refresh = draw;
    onKeys = null;
    draw();
  }
}
