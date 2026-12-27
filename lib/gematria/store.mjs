// ============================================================
// The Calculator's saved phrases: one readable file on this computer.
//
//   data/gematria/phrases.json   { version, phrases: [...], highlights: [...] }
//   data/gematria/trash.json     deleted phrases, each restorable
//   data/gematria/history/       a copy of phrases.json before changes
//                                (at most one per ten minutes, and always
//                                before an import)
//
// A phrase: { id, text, note, tags, source: { kind, title, where, sentence },
// folder ('' = none; the page says Collection), pinned, cards (up to three
// cipher keys its card shows, [] = automatic), found, edited }. Values are never
// stored: they are computed fresh from ui/gematria.js. Writes go to a temp file
// first and are renamed into place, so a crash never leaves half a file. The
// folder is made on the first save. CHARTDESK_GEMATRIA_DIR points elsewhere (the
// tests save into a throwaway folder).
// ============================================================
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, readdirSync, copyFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { CIPHERS } from '../../ui/gematria.js';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
export const GEMATRIA_DIR = process.env.CHARTDESK_GEMATRIA_DIR || join(ROOT, 'data/gematria');
const FILE = join(GEMATRIA_DIR, 'phrases.json');
const TRASH = join(GEMATRIA_DIR, 'trash.json');
const HISTORY = join(GEMATRIA_DIR, 'history');

export const SOURCE_KINDS = ['own', 'book', 'notes', 'web', 'dream', 'conversation'];
const LIMITS = { text: 500, note: 4000, tag: 40, tags: 30, title: 200, where: 300, sentence: 2000, folder: 60, highlights: 200, cards: 3 };
const HISTORY_EVERY_MS = 10 * 60e3;
const ID_RE = /^ph-[a-z0-9]{6,40}$/;
export const isPhraseId = (id) => ID_RE.test(String(id ?? ''));

const oneLine = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const normTag = (t) => oneLine(t, LIMITS.tag).toLowerCase();
const normText = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

export function readJson(file, fallback) {
  if (!existsSync(file)) return fallback;
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file} is not valid JSON (${e.message}): fix it, or put back a copy from data/gematria/history`); }
}
export function writeJson(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, file);
}
function load() {
  const d = readJson(FILE, {});
  return { version: 1, phrases: Array.isArray(d.phrases) ? d.phrases : [], highlights: Array.isArray(d.highlights) ? d.highlights : [] };
}
function keepHistory(force = false) {
  if (!existsSync(FILE)) return;
  mkdirSync(HISTORY, { recursive: true });
  const last = readdirSync(HISTORY).filter((f) => f.startsWith('phrases-')).sort().pop();
  const lastAt = last ? statSync(join(HISTORY, last)).mtimeMs : 0;
  if (!force && Date.now() - lastAt < HISTORY_EVERY_MS) return;
  const stamp = new Date().toISOString().replace(/:/g, '-').replace('.', '-');
  copyFileSync(FILE, join(HISTORY, `phrases-${stamp}.json`));
}
function save(d, { forceHistory = false } = {}) {
  keepHistory(forceHistory);
  writeJson(FILE, d);
}

function cleanSource(s, fallback = {}) {
  const src = s && typeof s === 'object' ? s : {};
  const kind = src.kind === undefined ? fallback.kind ?? 'own' : String(src.kind);
  if (!SOURCE_KINDS.includes(kind)) throw new Error(`bad source kind '${kind}': want one of ${SOURCE_KINDS.join(', ')}`);
  return {
    kind,
    title: oneLine(src.title ?? fallback.title, LIMITS.title),
    where: oneLine(src.where ?? fallback.where, LIMITS.where),
    sentence: String(src.sentence ?? fallback.sentence ?? '').trim().slice(0, LIMITS.sentence),
  };
}
function cleanTags(tags) {
  if (!Array.isArray(tags)) throw new Error('bad tags: want an array of words');
  return [...new Set(tags.map(normTag).filter(Boolean))].slice(0, LIMITS.tags);
}
const CARD_KEYS = new Set(CIPHERS.map((c) => c.key));
/** The ciphers a phrase's card shows, in order: three at most, unknown keys dropped, [] = automatic */
function cleanCards(cards) {
  if (!Array.isArray(cards)) throw new Error('bad cards: want a list of up to three cipher keys');
  return [...new Set(cards.map(String).filter((k) => CARD_KEYS.has(k)))].slice(0, LIMITS.cards);
}
function cleanText(text) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) throw new Error('text is required');
  if (t.length > LIMITS.text) throw new Error(`bad text: too long, ${LIMITS.text} characters at most`);
  return t;
}
/** A whole new phrase from what was sent; throws when something in it can't be kept */
function newPhrase(input) {
  const text = cleanText(input.text), now = new Date().toISOString();
  return {
    id: `ph-${Date.now().toString(36)}${randomBytes(3).toString('hex')}`, text,
    note: String(input.note ?? '').trim().slice(0, LIMITS.note),
    tags: cleanTags(input.tags ?? []),
    source: cleanSource(input.source),
    folder: oneLine(input.folder, LIMITS.folder),
    pinned: !!input.pinned,
    cards: cleanCards(input.cards ?? []),
    found: input.found && !Number.isNaN(Date.parse(input.found)) ? new Date(input.found).toISOString() : now,
    edited: now,
  };
}

export class DuplicateError extends Error {
  constructor(existing) { super(`already saved: “${existing.text}”`); this.existing = existing; }
}

/** Everything saved, newest first (pinned ones lead in the UI, not here) */
export function readPhrases() {
  const d = load();
  return { phrases: [...d.phrases].sort((a, b) => String(b.found).localeCompare(String(a.found))), highlights: d.highlights };
}
export const getPhrase = (id) => load().phrases.find((p) => p.id === id) ?? null;

/** Save one phrase. A phrase already saved (same letters, any case or spacing) is not saved twice. */
export function createPhrase(input) {
  const d = load(), phrase = newPhrase(input);
  const dup = d.phrases.find((p) => normText(p.text) === normText(phrase.text));
  if (dup) throw new DuplicateError(dup);
  d.phrases.push(phrase);
  save(d);
  return phrase;
}

/**
 * Change a phrase. `base` (optional) is the `edited` stamp the change started
 * from: if the phrase was changed since (on another device, say), nothing is
 * overwritten and the caller gets the newer version back.
 */
export function updatePhrase(id, patch, { base } = {}) {
  const d = load();
  const p = d.phrases.find((x) => x.id === id);
  if (!p) return null;
  if (base && base !== p.edited) {
    const e = new Error('changed elsewhere since you opened it: reload to see the newer version');
    e.current = p; e.conflict = true;
    throw e;
  }
  if (patch.text !== undefined) {
    const text = cleanText(patch.text);
    const dup = d.phrases.find((x) => x.id !== id && normText(x.text) === normText(text));
    if (dup) throw new DuplicateError(dup);
    p.text = text;
  }
  if (patch.note !== undefined) p.note = String(patch.note ?? '').trim().slice(0, LIMITS.note);
  if (patch.tags !== undefined) p.tags = cleanTags(patch.tags);
  if (patch.source !== undefined) p.source = cleanSource(patch.source, p.source);
  if (patch.folder !== undefined) p.folder = oneLine(patch.folder, LIMITS.folder);
  if (patch.pinned !== undefined) p.pinned = !!patch.pinned;
  if (patch.cards !== undefined) p.cards = cleanCards(patch.cards);
  p.edited = new Date().toISOString();
  save(d);
  return p;
}

/** Delete = move to the trash. Restore brings it back. */
export function deletePhrase(id) {
  const d = load();
  const i = d.phrases.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const [p] = d.phrases.splice(i, 1);
  writeJson(TRASH, { phrases: [{ ...p, deleted: new Date().toISOString() }, ...readTrash()] });   // the trash first: a crash between the two keeps a copy, never loses one
  save(d);
  return p;
}
export const readTrash = () => readJson(TRASH, {}).phrases ?? [];
export function restorePhrase(id) {
  const trash = readTrash(), found = trash.find((x) => x.id === id);
  if (!found) return null;
  const d = load();
  const { deleted, ...p } = found;
  const dup = d.phrases.find((x) => normText(x.text) === normText(p.text));
  if (dup) throw new DuplicateError(dup);
  d.phrases.push({ ...p, edited: new Date().toISOString() });
  save(d);
  writeJson(TRASH, { phrases: trash.filter((x) => x !== found) });
  return p;
}

/** Values of one's own to light up, beside the repdigits (111 … 9999) that always light */
export function setHighlights(list) {
  if (!Array.isArray(list)) throw new Error('bad highlights: want an array of whole numbers');
  const nums = [...new Set(list.map(Number).filter((n) => Number.isSafeInteger(n)))].sort((a, b) => a - b).slice(0, LIMITS.highlights);
  const d = load();
  d.highlights = nums;
  save(d);
  return nums;
}

/**
 * Bring phrases in from this app's own .json export: { phrases: [{ text, note, tags, source, folder, pinned, cards, found }] }.
 * Phrases already saved are skipped, never doubled. dryRun reports without writing.
 */
export function importPhrases(body, { dryRun = false } = {}) {
  if (!Array.isArray(body?.phrases)) throw new Error('bad import: want { phrases: [...] }, as Export makes it');
  const d = load();
  const seen = new Set(d.phrases.map((p) => normText(p.text)));
  const out = { dryRun, created: [], skipped: [], errors: [] }, fresh = [];
  for (const item of body.phrases) {
    const named = typeof item?.text === 'string' ? item.text.slice(0, 80) : null;
    try {
      if (!item || typeof item !== 'object') throw new Error('not a phrase');
      const phrase = newPhrase(item), k = normText(phrase.text);
      if (seen.has(k)) { out.skipped.push({ text: phrase.text, reason: 'already saved' }); continue; }
      seen.add(k);
      fresh.push(phrase);
      out.created.push({ text: phrase.text, folder: phrase.folder, tags: phrase.tags });
    } catch (e) { out.errors.push({ text: named, reason: e.message }); }
  }
  if (!dryRun && fresh.length) {
    d.phrases.push(...fresh);
    save(d, { forceHistory: true });
  }
  return out;
}
