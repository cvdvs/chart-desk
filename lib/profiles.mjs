// ============================================================
// Profiles — the people layer. One JSON file per person under
// data/profiles/, grouped by category, each with a small
// customizable avatar. Plain files on purpose: any agent (or
// an operator) can read and write them directly; the server reads
// fresh from disk on every request, so out-of-band edits are
// picked up immediately.
// ============================================================
import { readFileSync, writeFileSync, readdirSync, renameSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { castAll } from './cast.mjs';
import { isNoteKey, isDay, noteFrom, sortNotes, periodOf, covers } from './atlas/journal.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DIR = join(ROOT, 'data/profiles');
const CATS = join(ROOT, 'data/categories.json');
const TRASH = join(ROOT, 'data/trash');
const HISTORY = join(ROOT, 'data/history');

// ————— nothing here is ever unrecoverable —————
// These files are the only copy of people's birth data: no git, no
// .bak, and a delete used to be unlinkSync — gone, not even in the Trash. What
// is lost is never the chart (recomputable) but the date, time, coordinates,
// timezone and the provenance note, which for a client or a rectified time
// cannot be reconstructed. So: a delete moves the file aside, and every save
// keeps the version it replaced. Both are plain JSON on disk — recovery is a
// `mv` away, and neither needs anything running.
// Deliberately never pruned. A profile is ~1KB, so even hundreds of edits stay
// under a megabyte — and expiring the history would reintroduce exactly the
// unrecoverable delete this exists to prevent.
let backupSeq = 0;
function keepCopy(dir, slug, body) {
  try {
    mkdirSync(dir, { recursive: true });
    // The timestamp is millisecond-resolution, so a double-click on Save or two
    // agent edits in the same millisecond would collide and the second copy
    // would overwrite the first — losing the exact version this exists to keep.
    // A short monotonic suffix makes every backup filename unique.
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const seq = String((backupSeq = (backupSeq + 1) % 1000)).padStart(3, '0');
    writeFileSync(join(dir, `${slug}--${stamp}-${seq}.json`), body);
  } catch { /* a failed backup must never block the write itself */ }
}

const DEFAULT_CATEGORIES = [
  { key: 'circle', label: 'Personal Circle', order: 1 },
  { key: 'clients', label: 'Clients', order: 2 },
  { key: 'research', label: 'Research', order: 3 },
  { key: 'other', label: 'Other', order: 4 },
];

/** Avatar palette + glyph set — the light customization layer. */
export const AVATAR_COLORS = [
  '#5B8DEF', '#E86A5E', '#E8A33D', '#57A773', '#8B6FC9',
  '#D96CA4', '#3FA7A3', '#A38A5F', '#6B7A8F', '#C25B4E',
];
export const AVATAR_GLYPHS = ['☉', '☽', '☿', '♀', '♂', '♃', '♄', '☊', '☋', '✶', '◇', '❋'];

export function slugify(name) {
  return String(name)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'person';
}

function defaultAvatar(name) {
  let h = 0;
  for (const c of String(name)) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return {
    color: AVATAR_COLORS[h % AVATAR_COLORS.length],
    glyph: null, // null → initials
    shape: ['circle', 'squircle', 'diamond', 'hex'][h % 4],
  };
}

export function initialsOf(name) {
  return String(name)
    .split(/\s+/).filter(Boolean).slice(0, 2)
    .map((w) => w[0].toUpperCase()).join('') || '?';
}

export function categories() {
  if (!existsSync(CATS)) return DEFAULT_CATEGORIES;
  try {
    return JSON.parse(readFileSync(CATS, 'utf8'));
  } catch {
    return DEFAULT_CATEGORIES;
  }
}

export function saveCategories(list) {
  mkdirSync(dirname(CATS), { recursive: true });
  const clean = list.map((c) => (Array.isArray(c?.folders) ? { ...c, folders: normTags(c.folders) } : c));
  writeFileSync(CATS, JSON.stringify(clean, null, 2));
  return clean;
}

export function listProfiles() {
  mkdirSync(DIR, { recursive: true });
  const out = [];
  for (const f of readdirSync(DIR)) {
    if (!f.endsWith('.json')) continue;
    try {
      out.push(readPerson(join(DIR, f)));
    } catch {
      /* a malformed file never takes the list down */
    }
  }
  out.sort((a, b) =>
    (a.order ?? Infinity) - (b.order ?? Infinity)
    || String(a.name ?? '').localeCompare(String(b.name ?? '')));   // a nameless record must not 500 the desk
  return out;
}

// Every slug that reaches a filesystem path goes through here. The route's own
// `[a-z0-9-]+` pattern only ever guarded the URL, so `POST /api/profiles` with a
// body slug of `../../…` resolved outside data/profiles/ and wrote a .json file
// anywhere the user could write. Validate at the write, not at the door.
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
function assertSlug(slug) {
  if (!SLUG_RE.test(slug)) throw new Error(`bad slug '${slug}': want [a-z0-9-], 1-60 chars`);
  return slug;
}

export function getProfile(slug) {
  if (!SLUG_RE.test(String(slug))) return null;   // never build a path from an unchecked slug
  const p = join(DIR, `${slug}.json`);
  if (!existsSync(p)) return null;
  return readPerson(p);
}

/** Someone's file. One written by hand, or long ago, may still say "Family": tidied here, it stays one folder with "family" */
function readPerson(path) {
  const p = JSON.parse(readFileSync(path, 'utf8'));
  return { ...p, tags: Array.isArray(p.tags) ? normTags(p.tags) : [] };
}

/**
 * Create or update. `birth` needs date/lat/lon/tz (time optional →
 * noon-cast). Avatar fields merge over the generated default.
 */
// — gender, for the readings that score by role (Ashtakoota's groom and bride) —
export const GENDERS = ['female', 'male', 'nonbinary'];
const GENDER_WORDS = {
  f: 'female', female: 'female', woman: 'female', w: 'female',
  m: 'male', male: 'male', man: 'male',
  nb: 'nonbinary', nonbinary: 'nonbinary', 'non-binary': 'nonbinary',
};
function genderOf(input, existing) {
  if (input.gender === undefined) return existing?.gender;
  if (input.gender === null || input.gender === '') return undefined;
  const g = GENDER_WORDS[String(input.gender).trim().toLowerCase()];
  if (!g) throw new Error(`bad gender ${JSON.stringify(input.gender)}: want female, male or nonbinary (or empty to clear it)`);
  return g;
}

// — tags: trimmed, single-spaced and lowercase, so "Family" and "family" stay one tag.
//   The first one is the person's folder in the sidebar, and "family/cousins" is a folder in a folder —
export const normTag = (t) => String(t).split('/').map((x) => x.trim().replace(/\s+/g, ' ').toLowerCase()).filter(Boolean).join('/');
export const normTags = (tags) => [...new Set(tags.map(normTag).filter(Boolean))];
/** A tag and the ones it is inside: "family/cousins" is also "family" */
export const tagAndAbove = (tag) => tag.split('/').map((_, i, all) => all.slice(0, i + 1).join('/'));
export const hasTag = (p, tag) => (p.tags ?? []).some((t) => tagAndAbove(t).includes(normTag(tag)));

// — the dasha journal: one note per period (Jupiter, Jupiter/Saturn, Jupiter/Saturn/Mercury) —
//   each { text, at, from, to }: at = when it was saved, from and to = the days its period runs
export const NOTE_MAX = 200_000;   // characters in one note
function checkNote(key, text) {
  if (!isNoteKey(key)) throw new Error(`bad period key ${JSON.stringify(key)}: want one to three dasha lords joined by "/", e.g. Jupiter/Saturn`);
  if (typeof text !== 'string') throw new Error('text is required: the note as a string, "" to clear it');
  if (text.length > NOTE_MAX) throw new Error(`bad text: a note holds ${NOTE_MAX.toLocaleString('en-US')} characters at most, this one has ${text.length.toLocaleString('en-US')}`);
}
const refuse = (status, message) => Object.assign(new Error(message), { status });
/** Always later than the last one: it tells versions apart. */
const nextAt = (was) => new Date(Math.max(Date.now(), (Date.parse(was) || 0) + 1)).toISOString();
/** The notes of an edit laid over the ones there are: a period it doesn't mention keeps its note, null or an empty text clears one. */
function mergeDashaNotes(was, input) {
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('bad dashaNotes: want { "Jupiter/Saturn": { "text": "…" } }');
  const out = { ...was };
  for (const [key, v] of Object.entries(input)) {
    if (key in out && JSON.stringify(v) === JSON.stringify(out[key])) continue;   // sent back as it was
    const { text, at, from, to } = v === null ? { text: '' } : typeof v === 'string' ? { text: v } : v, old = noteFrom(out[key]);
    checkNote(key, text);
    if (text === old?.text) continue;
    // a profile read a while ago and sent back whole must not put its older notes over newer ones
    if (old && at !== undefined && at !== old.at) throw refuse(409, `the note on ${key} was changed after you read it, so nothing was saved. Read the profile again, or leave dashaNotes out`);
    if (!text.trim()) delete out[key];
    else out[key] = { text, at: old ? nextAt(old.at) : at ?? new Date().toISOString(), from: from ?? old?.from, to: to ?? old?.to };
  }
  return Object.keys(out).length ? out : undefined;
}
/** The notes against a chart, and `all` of them as the file holds them: what can't be read as a note stays as it is. */
function sorted(cast, notes) {
  const { on, aside } = sortNotes(cast, notes);
  return { on, aside, all: { ...Object.fromEntries(Object.entries(notes ?? {}).filter(([, v]) => !noteFrom(v))), ...on, ...aside } };
}
const castOf = (birth) => { try { return castAll(birth); } catch { return null; } };   // details broken by hand can still be corrected
/** Notes that don't say which years they are about get those of their period on this birth's chart. */
function dateNotes(birth, notes) {
  const undated = Object.keys(notes ?? {}).filter((k) => isNoteKey(k) && !k.includes('@') && noteFrom(notes[k]) && !notes[k].from);
  const cast = undated.length ? castOf(birth) : null;
  if (!cast) return notes;
  return { ...notes, ...Object.fromEntries(undated.map((k) => [k, { ...noteFrom(notes[k]), ...periodOf(cast, k) }])) };
}
/** Whether `now` still holds every word of `was`: it goes on from it, or whole words were added in one place. */
function onlyAdded(was, now) {
  const more = now.length - was.length;
  if (more < 0) return false;
  let i = 0, k = 0;
  while (i < was.length && was[i] === now[i]) i++;
  if (i === was.length) return true;
  while (k < was.length && was.at(-1 - k) === now.at(-1 - k)) k++;
  const oneWord = (...two) => two.every((c) => /[\p{L}\p{N}]/u.test(c ?? ' '));
  // was = head + tail and now = head + the new part + tail, for one of the places where that is so
  for (let at = was.length - k; at <= i; at++) if (!oneWord(was[at - 1], now[at]) && !oneWord(now[at + more - 1], was[at])) return true;
  return false;
}

export function saveProfile(input, { isNew = false } = {}) {
  if (!input?.name) throw new Error('name is required');
  const slug = assertSlug(input.slug || slugify(input.name));
  const existing = getProfile(slug);
  if (isNew && existing) throw new Error(`profile '${slug}' already exists`);

  const profile = {
    slug,
    name: input.name,
    gender: genderOf(input, existing),
    category: input.category || existing?.category || 'other',
    tags: Array.isArray(input.tags) ? normTags(input.tags) : existing?.tags ?? [],
    order: typeof input.order === 'number' ? input.order : existing?.order ?? null,
    birth: { ...existing?.birth, ...input.birth },
    avatar: { ...defaultAvatar(input.name), ...existing?.avatar, ...input.avatar },
    notes: input.notes ?? existing?.notes ?? '',
    created: existing?.created ?? new Date().toISOString(),
    updated: new Date().toISOString(),
  };
  const b = profile.birth;
  if (!b?.date) throw new Error('birth.date (YYYY-MM-DD) is required');
  if (typeof b.lat !== 'number' || typeof b.lon !== 'number' || !b.tz)
    throw new Error('birth.lat, birth.lon (numbers) and birth.tz (IANA zone) are required');
  b.timeUnknown = !!b.timeUnknown || !b.time;

  // the dasha journal: null clears every note; an edit that doesn't mention them keeps them.
  // Before the birth details change, each note learns the years it is about.
  const details = (x) => JSON.stringify([x.date, x.time || null, !!x.timeUnknown || !x.time, x.lat, x.lon, x.tz]);
  const moved = existing && details(existing.birth ?? {}) !== details(b);
  let notes = moved ? dateNotes(existing.birth, existing.dashaNotes) : existing?.dashaNotes;
  if (input.dashaNotes !== undefined) notes = input.dashaNotes === null ? undefined : dateNotes(b, mergeDashaNotes(notes, input.dashaNotes));
  const cast = moved && notes ? castOf(b) : null;
  if (cast) notes = sorted(cast, notes).all;
  if (notes) profile.dashaNotes = notes;

  mkdirSync(DIR, { recursive: true });
  const path = join(DIR, `${slug}.json`);
  if (existsSync(path)) keepCopy(HISTORY, slug, readFileSync(path));   // the version being replaced
  writeFileSync(path, JSON.stringify(profile, null, 2));
  return profile;
}

/** Where a note written on this page's `key` belongs in the person's file as it is now. */
function placeFor(slug, key, { cast, from, to, created }) {
  const path = join(DIR, `${assertSlug(slug)}.json`);
  if (!existsSync(path)) throw refuse(404, `no profile '${slug}'`);
  const raw = readFileSync(path, 'utf8'), profile = JSON.parse(raw);
  if (created && profile.created && created !== profile.created) throw refuse(404, 'this was written for someone who was deleted; the person here now only has the same name');
  const { on, aside, all } = sorted(cast, profile.dashaNotes);
  const [lords, day] = key.split('@'), years = { from: day ?? from, to };
  let slot = key;
  if (!day && from && !covers(periodOf(cast, lords), years))
    slot = Object.keys(aside).find((k) => k.split('@')[0] === lords && covers(years, aside[k])) ?? `${lords}@${from}`;
  const was = aside[slot] ?? on[slot];
  return { path, raw, profile, all, slot, was, spot: slot.includes('@') ? { from: slot.split('@')[1], to: was?.to ?? to } : periodOf(cast, slot) };
}

// Each version a window of the journal sends has a mark of its own. The last ones are remembered, [[mark, { at, kept }], …],
// so that one that is sent again, because its answer got lost or its window closed too soon, is known for what it is.
// `at` is the note's when this version was written, or false for one that a later version of the same words overtook.
// `kept` is how many letters at the start of that note are another device's, which this version was put after.
const SAVES = join(HISTORY, 'journal-saves.json'), MARKS = 20_000;
const savesMade = () => { try { return new Map(JSON.parse(readFileSync(SAVES, 'utf8'))); } catch { return new Map(); } };
function markSaved(made, mark, was, passed) {
  if (!mark) return;
  for (const m of passed) if (!made.has(m)) made.set(m, { at: false });
  try {
    mkdirSync(HISTORY, { recursive: true });
    writeFileSync(`${SAVES}.new`, JSON.stringify([...made.set(mark, was)].slice(-MARKS)));
    renameSync(`${SAVES}.new`, SAVES);
  } catch { /* then the page asks once more than it had to */ }
}
export const noteWasSaved = (mark) => savesMade().has(mark);
const joined = (...parts) => parts.filter((t) => t.trim()).join('\n\n');

/**
 * Write one journal note into the profile file and leave everything else in it as it is.
 * `base` is the `at` of the note the writer started from (null when there was none). If the
 * note was changed or deleted since, in another window or on another device, nothing is written
 * and the answer is { clash } with what is there now.
 * `from` and `to` are the days the writer's page shows for the period. When this chart has them
 * elsewhere (the birth details changed since), the words go to the note set aside for those
 * years, and the answer's `key` says so. `created` is the person's own: a draft for someone
 * deleted is not written to a new person with the same name. `gaveUp` is a version the writer
 * put aside for this one; it goes into the history.
 * `mark` names this version. With a mark that was written before, nothing is written again, and
 * the answer's `now` is the note as it is by now. `after` lists the marks sent since `base` whose
 * answers never came: the last of them that was written is what these words go on from, and one
 * that arrives later than this is not written any more.
 */
export function saveDashaNote(slug, key, text, { cast, base, from, to, created, gaveUp, mark, after = [] } = {}) {
  checkNote(key, text);
  if (![mark ?? '', ...[after].flat()].every((m) => typeof m === 'string' && m.length <= 64)) throw new Error('bad mark: want a short string, and after = a list of them');
  if (gaveUp !== undefined) checkNote(key, gaveUp);
  for (const d of [from, to]) if (d !== undefined && !isDay(d)) throw new Error(`bad day ${JSON.stringify(d)}: want YYYY-MM-DD`);
  const { path, raw, profile, all, slot, was, spot } = placeFor(slug, key, { cast, from, to, created });
  const now = { text: was?.text ?? '', at: was?.at ?? null }, made = savesMade(), sent = [after].flat().filter((m) => m !== mark);
  if (made.has(mark)) return { key: slot, text, ...made.get(mark), now };
  const before = made.get(sent.filter((m) => made.has(m)).at(-1));
  if (before) base = before.at;
  let kept = base === now.at ? before?.kept : undefined;     // the page has not seen that part: it stays in front of what it sends next
  if (kept) text = joined(now.text.slice(0, kept), text);
  const put = (words, at) => ({ ...profile, dashaNotes: { ...all, [slot]: { text: words, at, ...spot } } });
  if (gaveUp?.trim() && gaveUp !== was?.text) keepCopy(HISTORY, slug, JSON.stringify(put(gaveUp, nextAt(was?.at)), null, 2));
  if (text === now.text) { markSaved(made, mark, { at: now.at, kept }, sent); return { key: slot, ...now, kept }; }
  if (base !== undefined && base !== now.at) {
    if (!slot.includes('@') || !text.trim() || !was) return { key: slot, clash: now };
    kept = was.text.length;                                 // a page that shows an older chart can't settle it: both are kept
    text = joined(was.text, text);
  }
  const loses = !!was && !onlyAdded(was.text, text);
  const next = put(text, nextAt(was?.at));
  if (!text.trim()) delete next.dashaNotes[slot];
  if (!Object.keys(next.dashaNotes).length) delete next.dashaNotes;
  next.updated = new Date().toISOString();
  // a note saves itself while it is typed: a copy is kept when words go, not for every few added
  if (loses) keepCopy(HISTORY, slug, raw);
  const half = `${path}.new`;   // written whole, then put in place
  writeFileSync(half, JSON.stringify(next, null, 2), { mode: statSync(path).mode });
  renameSync(half, path);
  const written = next.dashaNotes?.[slot], at = written?.at ?? null;
  markSaved(made, mark, { at, kept }, sent);
  return { key: slot, text: written?.text ?? '', at, kept };
}

/** Someone's file goes to the trash. The answer is its name there, which restoreProfile takes, or null when there is no such person. */
export function deleteProfile(slug) {
  assertSlug(String(slug));
  const p = join(DIR, `${slug}.json`);
  if (!existsSync(p)) return null;
  mkdirSync(TRASH, { recursive: true });
  const file = `${slug}--${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  renameSync(p, join(TRASH, file));
  return file;
}

/** Back from the trash, as they were. */
export function restoreProfile(file) {
  const slug = /^([a-z0-9-]+)--[\dTZ-]+\.json$/.exec(String(file))?.[1];   // a file of the trash and nothing else
  if (!slug || !existsSync(join(TRASH, file))) throw refuse(404, 'That file is not in the trash.');
  const p = join(DIR, `${slug}.json`);
  if (existsSync(p)) throw refuse(409, 'There is someone else under that name by now.');
  renameSync(join(TRASH, file), p);
  return getProfile(slug);
}
